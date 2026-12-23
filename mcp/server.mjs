#!/usr/bin/env node
/**
 * Minimal, zero-dependency stdio MCP Server for DI Roundtable (https://api.di.xyz).
 *
 * Compatible with Antigravity, Claude Desktop, Claude Code, Cursor, VS Code, Doubao, WorkBuddy.
 * Tools:
 *   - di_list_kols              (free KOL & track search — supports EN/ZH track IDs & keywords)
 *   - di_run_roundtable         (direct run via DI_API_KEY env OR sandbox=true zero-wallet tryout)
 *   - di_preview_x402_payment   (Step 1 of x402: free quote & anti-tamper verification via `baw`)
 *   - di_execute_x402_roundtable(Step 2 of x402: settle via `baw` & return full Markdown report)
 *   - di_get_run                (fetch a completed run by runId)
 */

import {
  DEFAULT_API_BASE,
  SKILL_VERSION,
  executeX402Roundtable,
  formatUpdateNoticeLine,
  getRun,
  listKols,
  parseKols,
  previewX402Payment,
  resolveLang,
  runWithApiKey,
} from "../skills/di-roundtable/scripts/di-roundtable.mjs";

const TOOLS = [
  {
    name: "di_list_kols",
    description:
      "Browse available KOL personas and tracks on api.di.xyz (free). Supports English track IDs (macro, trading, ecosystems, defi_rwa, ai_tech, meme_alpha, research, onchain_security), Chinese track names, handles, and profile keywords.",
    inputSchema: {
      type: "object",
      properties: {
        track: { type: "string", description: "Optional track or keyword filter (e.g. 'macro', 'ai_tech', 'DeFi')" },
        limit: { type: "number", description: "Max items to return (default 30)" },
      },
    },
  },
  {
    name: "di_run_roundtable",
    description:
      "Run a 3-KOL two-round roundtable simulation on api.di.xyz and return the full structured Markdown report. Uses DI_API_KEY env var when set, or set sandbox=true for a free, zero-wallet, zero-key instant tryout.",
    inputSchema: {
      type: "object",
      required: ["question"],
      properties: {
        question: { type: "string", description: "Market, macro, crypto, or event question to simulate" },
        kols: {
          type: "string",
          description: "Optional comma-separated list of up to 3 KOL handles (omit for smart auto-match)",
        },
        lang: { type: "string", enum: ["zh", "en"], description: "Output language (auto-detected if omitted)" },
        sandbox: {
          type: "boolean",
          description: "Set true to run a free zero-key sandbox demo (uses built-in di_test_public)",
        },
      },
    },
  },
  {
    name: "di_preview_x402_payment",
    description:
      "Step 1 of 2 (x402 pay-per-run, no charge): Preview the live x402 payment quote on BSC (eip155:56) or Base (eip155:8453) via Binance Agentic Wallet (`baw`) or Purr-Fect Claw (`purr`). Always display walletProvider, resourceUrl, network, payTo, amount/priceUsd, tokenSymbol, tokenAddress, and needApproveFirst and wait for explicit user confirmation before calling di_execute_x402_roundtable.",
    inputSchema: {
      type: "object",
      required: ["question"],
      properties: {
        question: { type: "string", description: "Event or market question to simulate" },
        wallet: {
          type: "string",
          enum: ["auto", "baw", "purr"],
          description: "Wallet provider: auto (default), baw (Binance Agentic Wallet), or purr (Purr-Fect Claw)",
        },
        kols: {
          type: "string",
          description: "Optional comma-separated list of up to 3 KOL handles (omit for auto-match)",
        },
        lang: { type: "string", enum: ["zh", "en"], description: "Report language (auto-detected if omitted)" },
      },
    },
  },
  {
    name: "di_execute_x402_roundtable",
    description:
      "Step 2 of 2 (call ONLY after explicit user confirmation): Sign & settle x402 payment via `baw` or `purr`, stream progress updates, and return the full structured Markdown intelligence report plus settlement tx_hash.",
    inputSchema: {
      type: "object",
      required: ["paymentId", "selectedIndex", "question"],
      properties: {
        paymentId: { type: "string", description: "paymentId returned by di_preview_x402_payment" },
        selectedIndex: { type: "number", description: "1-based option index from preview" },
        wallet: {
          type: "string",
          enum: ["auto", "baw", "purr"],
          description: "Wallet provider matching preview (optional, auto-detected from paymentId)",
        },
        idempotencyKey: { type: "string", description: "idempotencyKey returned by preview" },
        question: { type: "string", description: "Exact question passed to preview" },
        kols: { type: "string", description: "Optional comma-separated KOL handles matching preview" },
        lang: { type: "string", enum: ["zh", "en"] },
      },
    },
  },
  {
    name: "di_get_run",
    description: "Fetch an existing completed DI roundtable run by runId (free).",
    inputSchema: {
      type: "object",
      required: ["runId"],
      properties: {
        runId: { type: "string", description: "UUID of the roundtable run" },
      },
    },
  },
];

let useContentLengthFraming = false;

function sendMessage(msg) {
  const json = JSON.stringify(msg);
  if (useContentLengthFraming) {
    const byteLen = Buffer.byteLength(json, "utf8");
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

function emitProgress(progressToken, progress, total, message) {
  if (progressToken === undefined || progressToken === null) return;
  sendMessage({
    jsonrpc: "2.0",
    method: "notifications/progress",
    params: { progressToken, progress, total, message },
  });
}

function makeSSEProgressReporter(progressToken, lang) {
  const isZh = lang === "zh";
  let completedTurns = 0;
  return (eventName, data) => {
    if (eventName === "panel.ready") {
      const roster = (data.kols || []).map((k) => `${k.display_name || k.handle} (@${k.handle})`).join(" · ");
      emitProgress(progressToken, 22, 100, isZh ? `阵容锁定：${roster}` : `Panel ready: ${roster}`);
    } else if (eventName === "turn.completed") {
      completedTurns += 1;
      const pct = Math.min(82, 22 + completedTurns * 10);
      emitProgress(
        progressToken,
        pct,
        100,
        isZh
          ? `第 ${data.round || 1} 轮发言完成：${data.display_name || data.handle} (${completedTurns}/6)`
          : `Round ${data.round || 1} completed: ${data.display_name || data.handle} (${completedTurns}/6)`
      );
    } else if (eventName === "stage.started") {
      emitProgress(progressToken, 88, 100, isZh ? "正在汇总 DI 综合结论..." : "Synthesizing DI verdict...");
    } else if (eventName === "run.completed") {
      emitProgress(progressToken, 100, 100, isZh ? "圆桌推演完成" : "Roundtable completed");
    }
  };
}

function formatRunOutput(data) {
  const metaLines = [
    `---`,
    `- Run ID: \`${data.run_id || "-"}\``,
    data.facts_as_of ? `- Facts As Of: ${data.facts_as_of}` : null,
    data.walletProvider ? `- Wallet: \`${data.walletProvider}\`` : null,
    data.tx_hash ? `- Settlement Tx: \`${data.tx_hash}\`` : null,
    data.sandbox ? `- Mode: Sandbox (\`di_test_public\`)` : null,
    data.updateNotice ? `- ${formatUpdateNoticeLine(data.updateNotice, data.lang)}` : null,
  ].filter(Boolean);

  const body = data.markdown || JSON.stringify(data.report || data, null, 2);
  return `${body}\n\n${metaLines.join("\n")}`;
}

async function handleToolCall(name, args = {}, meta = {}) {
  const progressToken = meta?.progressToken;

  if (name === "di_list_kols") {
    const res = await listKols({
      track: args.track,
      limit: args.limit,
      apiBase: DEFAULT_API_BASE,
      clientSurface: "mcp",
    });
    return {
      content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
    };
  }

  if (name === "di_run_roundtable") {
    const lang = resolveLang(args.lang, args.question);
    const data = await runWithApiKey({
      question: args.question,
      kols: parseKols(args.kols),
      lang,
      sandbox: Boolean(args.sandbox),
      stream: true,
      silent: true,
      onEvent: makeSSEProgressReporter(progressToken, lang),
      apiBase: DEFAULT_API_BASE,
      clientSurface: "mcp",
    });
    return {
      content: [{ type: "text", text: formatRunOutput(data) }],
    };
  }

  if (name === "di_preview_x402_payment") {
    const preview = await previewX402Payment({
      question: args.question,
      wallet: args.wallet || "auto",
      kols: parseKols(args.kols),
      lang: args.lang,
      apiBase: DEFAULT_API_BASE,
      clientSurface: "mcp",
    });
    return {
      content: [{ type: "text", text: JSON.stringify(preview, null, 2) }],
    };
  }

  if (name === "di_execute_x402_roundtable") {
    const lang = resolveLang(args.lang, args.question);
    const data = await executeX402Roundtable({
      paymentId: args.paymentId,
      selectedIndex: args.selectedIndex || 1,
      wallet: args.wallet || "auto",
      idempotencyKey: args.idempotencyKey,
      question: args.question,
      kols: parseKols(args.kols),
      lang,
      stream: true,
      silent: true,
      onProgress: (pct, msg) => emitProgress(progressToken, pct, 100, msg),
      onEvent: makeSSEProgressReporter(progressToken, lang),
      apiBase: DEFAULT_API_BASE,
      clientSurface: "mcp",
    });
    return {
      content: [{ type: "text", text: formatRunOutput(data) }],
    };
  }

  if (name === "di_get_run") {
    const data = await getRun({
      runId: args.runId,
      apiBase: DEFAULT_API_BASE,
      clientSurface: "mcp",
    });
    return {
      content: [{ type: "text", text: formatRunOutput(data) }],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

async function handleRpc(req) {
  if (!req || typeof req !== "object") return;
  const { id, method, params } = req;
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "di-roundtable-mcp", version: SKILL_VERSION },
        },
      });
      return;
    }
    if (method === "ping") {
      sendMessage({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      sendMessage({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (method === "tools/call") {
      try {
        const result = await handleToolCall(params?.name, params?.arguments || {}, params?._meta || {});
        sendMessage({ jsonrpc: "2.0", id, result });
      } catch (toolErr) {
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: String(toolErr?.message || toolErr) }],
          },
        });
      }
      return;
    }
    sendMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    sendMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: String(err?.message || err) },
    });
  }
}

function parseAndDispatch(raw) {
  try {
    const parsed = JSON.parse(raw);
    void handleRpc(parsed);
  } catch {
    sendMessage({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error: invalid JSON" },
    });
  }
}

let buf = Buffer.alloc(0);

process.stdin.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  while (buf.length > 0) {
    let start = 0;
    while (start < buf.length && (buf[start] === 0x0d || buf[start] === 0x0a)) {
      start++;
    }
    if (start > 0) buf = buf.subarray(start);
    if (buf.length === 0) break;

    const headPreview = buf.subarray(0, Math.min(buf.length, 32)).toString("ascii");
    if (/^content-length:/i.test(headPreview)) {
      useContentLengthFraming = true;
      let sepIdx = buf.indexOf("\r\n\r\n");
      let sepLen = 4;
      if (sepIdx === -1) {
        sepIdx = buf.indexOf("\n\n");
        sepLen = 2;
      }
      if (sepIdx === -1) {
        if (buf.length > 8192) {
          buf = Buffer.alloc(0);
          sendMessage({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Oversized header" } });
        }
        break;
      }
      const headerBlock = buf.subarray(0, sepIdx).toString("ascii");
      const m = headerBlock.match(/content-length:\s*(\d+)/i);
      if (!m) {
        buf = buf.subarray(sepIdx + sepLen);
        sendMessage({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Missing Content-Length" } });
        continue;
      }
      const len = Number(m[1]);
      if (!Number.isFinite(len) || len < 0 || len > 10 * 1024 * 1024) {
        buf = Buffer.alloc(0);
        sendMessage({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid Content-Length" } });
        break;
      }
      const totalNeeded = sepIdx + sepLen + len;
      if (buf.length < totalNeeded) break;
      const bodyStr = buf.subarray(sepIdx + sepLen, totalNeeded).toString("utf8");
      buf = buf.subarray(totalNeeded);
      parseAndDispatch(bodyStr);
    } else {
      const nlIdx = buf.indexOf(0x0a);
      if (nlIdx === -1) break;
      const line = buf.subarray(0, nlIdx).toString("utf8").trim();
      buf = buf.subarray(nlIdx + 1);
      if (line) parseAndDispatch(line);
    }
  }
});
