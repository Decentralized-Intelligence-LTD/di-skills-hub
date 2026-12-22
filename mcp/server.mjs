#!/usr/bin/env node
/**
 * Universal Streaming MCP Server for DI Roundtable (x402).
 *
 * Compatible with:
 *   - Antigravity & VS Code (SEP-1865 inline `ui://di-roundtable/live.html` live-streaming card + progress notifications)
 *   - Claude Code & Codex (real-time `notifications/progress` + `notifications/message` token stream)
 *   - Doubao (豆包) & WorkBuddy (standard stdio MCP progress stream + optional live browser dashboard + native image block)
 */

import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  consumeNdjsonStream,
  downloadImage,
  openInBrowser,
  runBaw,
  waitForApproveConfirmation,
} from "../skills/di-roundtable/scripts/di-roundtable.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LIVE_APP_URI = "ui://di-roundtable/live.html";
const LIVE_APP_HTML_PATH = resolve(__dirname, "ui-live-app.html");
const DEFAULT_API_BASE = (process.env.DI_X402_API_BASE || "https://api.eurybia.xyz").replace(/\/+$/, "");

const INLINE_UI_META = {
  ui: { resourceUri: LIVE_APP_URI },
};

const RESOURCE_META = {
  ui: {
    prefersBorder: true,
    csp: {
      connectDomains: ["https://api.eurybia.xyz"],
      resourceDomains: ["https://api.eurybia.xyz", "https://pbs.twimg.com"],
    },
  },
  "com.google.antigravity/ui": {
    scrollable: false,
  },
};

const TOOLS = [
  {
    name: "di_list_kols",
    description:
      "Browse available KOL personas and tracks for DI Roundtable simulation (free, no x402 payment).",
    inputSchema: {
      type: "object",
      properties: {
        track: { type: "string", description: "Optional track filter keyword" },
        limit: { type: "number", description: "Max items to return (default 30)" },
      },
    },
  },
  {
    name: "di_preview_roundtable_payment",
    description:
      "Step 1 of 2: Preview the 0.01 U (BSC x402 v2) payment for a DI multi-KOL roundtable simulation via Binance Agentic Wallet (`baw`). Always show the returned payment details (`resourceUrl`, `payTo`, `amount`, `tokenSymbol`, `tokenAddress`, `needApproveFirst`) and obtain explicit user confirmation before executing.",
    inputSchema: {
      type: "object",
      required: ["question"],
      properties: {
        question: { type: "string", description: "Event or topic question to simulate" },
        kols: {
          type: "string",
          description: "Optional comma-separated list of up to 3 KOL handles (omit for auto-match)",
        },
        lang: { type: "string", enum: ["zh", "en"], description: "Report language (auto-detected if omitted)" },
      },
    },
  },
  {
    name: "di_execute_roundtable",
    description:
      "Step 2 of 2 (universal streaming — call ONLY after explicit user confirmation): Sign & settle 0.01 U via `baw`, stream real-time KOL reasoning & roundtable debate via MCP `notifications/progress` + `notifications/message`, and return the full Markdown report + DI dark-gold share brief PNG.",
    _meta: INLINE_UI_META,
    inputSchema: {
      type: "object",
      required: ["paymentId", "selectedIndex", "question"],
      properties: {
        paymentId: { type: "string", description: "paymentId returned by di_preview_roundtable_payment" },
        selectedIndex: { type: "number", description: "1-based option index from preview" },
        idempotencyKey: { type: "string", description: "idempotencyKey returned by preview" },
        question: { type: "string", description: "Exact question passed to preview" },
        kols: { type: "string", description: "Optional comma-separated KOL handles matching preview" },
        lang: { type: "string", enum: ["zh", "en"] },
        outImage: { type: "string", description: "Optional local path to save the rendered PNG" },
        openLiveBrowser: {
          type: "boolean",
          description: "Set true in GUI clients that hide progress logs to pop open the live streaming web board",
        },
      },
    },
  },
  {
    name: "di_start_live_card",
    description:
      "Step 2 alternative for MCP App UI hosts (Antigravity / VS Code): Settles 0.01 U in ~2s and immediately mounts the inline `ui://di-roundtable/live.html` card inside the chat bubble to stream reasoning, speeches, and the DI brief PNG live on screen.",
    _meta: INLINE_UI_META,
    inputSchema: {
      type: "object",
      required: ["paymentId", "selectedIndex", "question"],
      properties: {
        paymentId: { type: "string" },
        selectedIndex: { type: "number" },
        idempotencyKey: { type: "string" },
        question: { type: "string" },
        kols: { type: "string" },
        lang: { type: "string", enum: ["zh", "en"] },
      },
    },
  },
  {
    name: "di_get_roundtable_run",
    description: "Fetch or replay an existing paid DI roundtable run and its share card PNG by runId (free).",
    _meta: INLINE_UI_META,
    inputSchema: {
      type: "object",
      required: ["runId"],
      properties: {
        runId: { type: "string", description: "UUID of the paid x402 run" },
        outImage: { type: "string", description: "Optional local path to save the rendered PNG" },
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
  if (progressToken !== undefined && progressToken !== null) {
    sendMessage({
      jsonrpc: "2.0",
      method: "notifications/progress",
      params: { progressToken, progress, total, message },
    });
  }
  sendMessage({
    jsonrpc: "2.0",
    method: "notifications/message",
    params: { level: "info", logger: "di-roundtable", data: message },
  });
}

function parseKols(kolsStr) {
  if (!kolsStr) return [];
  return String(kolsStr)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function signAndPreparePayment(args, progressToken) {
  emitProgress(progressToken, 5, 100, "正在通过 Binance Agentic Wallet 签名 0.01 U x402 授权...");
  const signed = runBaw([
    "x402-payment",
    "sign",
    "--paymentId",
    String(args.paymentId),
    "--selectedIndex",
    String(args.selectedIndex || 1),
  ]);
  let approveStatus = null;
  if (signed.approveTxHash) {
    emitProgress(
      progressToken,
      10,
      100,
      `首次 Permit2 免 Gas 授权已广播 (${signed.approveTxHash.slice(0, 12)}…)，等待 BSC 确认...`
    );
    approveStatus = await waitForApproveConfirmation(
      signed.approveTxHash,
      signed.binanceChainId || "56"
    );
  }
  return { signed, approveStatus };
}

async function handleToolCall(name, args = {}, meta = {}) {
  const progressToken = meta?.progressToken;

  if (name === "di_list_kols") {
    const resp = await fetch(`${DEFAULT_API_BASE}/v1/x402/kols`);
    if (!resp.ok) throw new Error(`GET /v1/x402/kols HTTP ${resp.status}`);
    const body = await resp.json();
    let items = body.data || [];
    if (args.track) {
      const q = String(args.track).toLowerCase();
      items = items.filter((x) => String(x.track || "").toLowerCase().includes(q));
    }
    const limit = Math.max(1, Number(args.limit || 30));
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            { totalAvailable: (body.data || []).length, kols: items.slice(0, limit) },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === "di_preview_roundtable_payment") {
    const st = runBaw(["wallet", "status"]);
    if (st?.status !== "CONNECTED") {
      throw new Error("Binance Agentic Wallet 未连接，请先执行 `baw auth signin --json`。");
    }
    const idempotencyKey = randomUUID();
    const payload = {
      question: String(args.question || "").trim(),
      kol_handles: parseKols(args.kols),
      idempotency_key: idempotencyKey,
    };
    if (args.lang) payload.lang = String(args.lang);

    const resp = await fetch(`${DEFAULT_API_BASE}/v1/x402/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (resp.status !== 402) {
      throw new Error(`Expected HTTP 402, received HTTP ${resp.status}: ${await resp.text()}`);
    }
    const reqInput = resp.headers.get("payment-required") || (await resp.text());
    const preview = runBaw(["x402-payment", "preview", "--paymentRequirements", reqInput]);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              idempotencyKey,
              resourceUrl: `${DEFAULT_API_BASE}/v1/x402/runs`,
              paymentId: preview.paymentId,
              options: preview.options,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === "di_start_live_card") {
    const { signed } = await signAndPreparePayment(args, progressToken);
    const idempotencyKey = args.idempotencyKey || randomUUID();
    const payload = {
      question: String(args.question || "").trim(),
      kol_handles: parseKols(args.kols),
      idempotency_key: idempotencyKey,
      wait: false,
      stream: false,
    };
    if (args.lang) payload.lang = String(args.lang);

    const resp = await fetch(`${DEFAULT_API_BASE}/v1/x402/runs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [signed.paymentHeaderName || "PAYMENT-SIGNATURE"]: signed.paymentHeaderValue,
      },
      body: JSON.stringify(payload),
    });
    if (resp.status !== 200 && resp.status !== 202) {
      throw new Error(`Paid replay failed HTTP ${resp.status}: ${await resp.text()}`);
    }
    const data = (await resp.json()).data;
    return {
      structuredContent: data,
      content: [
        {
          type: "text",
          text:
            `已结算 0.01 U 并在对话内启动实时圆桌流式卡片。\n` +
            `- Run ID: \`${data.run_id}\`\n` +
            `- Settlement Tx: \`${data.payment?.tx_hash || "-"}\`\n` +
            `- 实时直播页: ${data.live_url}\n` +
            `- 简报图地址（完成后可读）: ${data.share_image_pending_url}`,
        },
      ],
    };
  }

  if (name === "di_execute_roundtable") {
    const { signed } = await signAndPreparePayment(args, progressToken);
    const idempotencyKey = args.idempotencyKey || randomUUID();
    const payload = {
      question: String(args.question || "").trim(),
      kol_handles: parseKols(args.kols),
      idempotency_key: idempotencyKey,
      wait: true,
      stream: true,
    };
    if (args.lang) payload.lang = String(args.lang);

    const resp = await fetch(`${DEFAULT_API_BASE}/v1/x402/runs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
        [signed.paymentHeaderName || "PAYMENT-SIGNATURE"]: signed.paymentHeaderValue,
      },
      body: JSON.stringify(payload),
    });
    if (resp.status !== 200 && resp.status !== 202) {
      throw new Error(`Paid replay failed HTTP ${resp.status}: ${await resp.text()}`);
    }

    let pct = 15;
    let rollingBuf = "";
    let lastEmitAt = 0;

    const { runId, deliverables } = await consumeNdjsonStream(resp, {
      silent: true,
      openLive: Boolean(args.openLiveBrowser),
      onEvent: async (ev) => {
        if (ev.type === "payment_settled") {
          emitProgress(
            progressToken,
            15,
            100,
            `x402 结算成功 (tx: ${ev.payment?.tx_hash?.slice(0, 12)}…) | 直播: ${ev.live_url}`
          );
        } else if (ev.type === "stage_started") {
          const stageMap = { decompose: 20, round1: 30, round2: 62, conclude: 88 };
          pct = stageMap[ev.stage] || pct;
          rollingBuf = "";
          emitProgress(progressToken, pct, 100, `[阶段切换] ${ev.stage}`);
        } else if (ev.type === "panel_ready") {
          const roster = (ev.kols || []).map((k) => `${k.display_name || k.handle} (@${k.handle})`).join(" · ");
          emitProgress(progressToken, 26, 100, `[阵容锁定] ${roster}`);
        } else if (ev.type === "turn_delta") {
          rollingBuf = (rollingBuf + (ev.text || "")).slice(-140);
          const now = Date.now();
          if (now - lastEmitAt >= 220) {
            lastEmitAt = now;
            pct = Math.min(86, pct + 1);
            const tag = ev.kind === "r" ? "思考" : "发言";
            emitProgress(
              progressToken,
              pct,
              100,
              `[R${ev.round || 1} ${ev.display_name || ev.handle} · ${tag}] ${rollingBuf.replace(/\s+/g, " ")}`
            );
          }
        } else if (ev.type === "x402_deliverables_ready") {
          emitProgress(progressToken, 98, 100, "圆桌报告与 DI 黑金简报图已生成！");
        }
      },
    });

    const rSnap = await fetch(`${DEFAULT_API_BASE}/v1/x402/runs/${runId || idempotencyKey}`);
    const finalData = rSnap.ok ? (await rSnap.json()).data : deliverables;

    const tempDir = args.outImage ? null : mkdtempSync(join(tmpdir(), "di-brief-"));
    const imgPath = args.outImage ? resolve(String(args.outImage)) : join(tempDir, "brief.png");
    try {
      const blocks = [
        {
          type: "text",
          text:
            (finalData?.markdown || "") +
            `\n\n---\n- Run ID: \`${finalData?.run_id}\`\n- Settlement Tx: \`${finalData?.payment?.tx_hash || "-"}\`\n- Live Stream Replay: ${finalData?.live_url || "-"}\n- Share Image URL: ${finalData?.share_image_url || "-"}`,
        },
      ];
      if (finalData?.share_image_url) {
        const dl = await downloadImage(finalData.share_image_url, imgPath);
        const b64 = readFileSync(dl.localImagePath).toString("base64");
        blocks.push({ type: "image", data: b64, mimeType: "image/png" });
      }
      return { structuredContent: finalData, content: blocks };
    } finally {
      if (tempDir) rmSync(tempDir, { recursive: true, force: true });
    }
  }

  if (name === "di_get_roundtable_run") {
    const rid = String(args.runId || "").trim();
    const resp = await fetch(`${DEFAULT_API_BASE}/v1/x402/runs/${rid}`);
    if (!resp.ok) throw new Error(`GET /v1/x402/runs/${rid} HTTP ${resp.status}`);
    const finalData = (await resp.json()).data;
    const tempDir = args.outImage ? null : mkdtempSync(join(tmpdir(), "di-brief-"));
    const imgPath = args.outImage ? resolve(String(args.outImage)) : join(tempDir, "brief.png");
    try {
      const blocks = [{ type: "text", text: finalData?.markdown || JSON.stringify(finalData, null, 2) }];
      if (finalData?.share_image_url) {
        const dl = await downloadImage(finalData.share_image_url, imgPath);
        const b64 = readFileSync(dl.localImagePath).toString("base64");
        blocks.push({ type: "image", data: b64, mimeType: "image/png" });
      }
      return { structuredContent: finalData, content: blocks };
    } finally {
      if (tempDir) rmSync(tempDir, { recursive: true, force: true });
    }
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
          capabilities: { tools: {}, resources: {}, logging: {} },
          serverInfo: { name: "di-roundtable-mcp", version: "0.0.1" },
        },
      });
      return;
    }
    if (method === "ping" || method === "logging/setLevel") {
      sendMessage({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      sendMessage({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (method === "resources/list") {
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          resources: [
            {
              uri: LIVE_APP_URI,
              name: "DI Roundtable Live Stream Card",
              mimeType: "text/html;profile=mcp-app",
              _meta: RESOURCE_META,
            },
          ],
        },
      });
      return;
    }
    if (method === "resources/read") {
      if (params?.uri === LIVE_APP_URI) {
        const html = readFileSync(LIVE_APP_HTML_PATH, "utf8");
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri: LIVE_APP_URI,
                mimeType: "text/html;profile=mcp-app",
                text: html,
                _meta: RESOURCE_META,
              },
            ],
          },
        });
        return;
      }
      sendMessage({
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown resource URI: ${params?.uri}` },
      });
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

let buffer = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length > 0) {
    const headerMatch = buffer
      .toString("utf8", 0, Math.min(buffer.length, 128))
      .match(/^Content-Length:\s*(\d+)\r?\n\r?\n/i);
    if (headerMatch) {
      useContentLengthFraming = true;
      const headerByteLen = Buffer.byteLength(headerMatch[0], "utf8");
      const bodyLen = Number(headerMatch[1]);
      if (buffer.length < headerByteLen + bodyLen) break;
      const bodyStr = buffer.subarray(headerByteLen, headerByteLen + bodyLen).toString("utf8");
      buffer = buffer.subarray(headerByteLen + bodyLen);
      void handleRpc(JSON.parse(bodyStr));
      continue;
    }
    const nlIdx = buffer.indexOf(0x0a);
    if (nlIdx === -1) break;
    const line = buffer.subarray(0, nlIdx).toString("utf8").trim();
    buffer = buffer.subarray(nlIdx + 1);
    if (line) void handleRpc(JSON.parse(line));
  }
});
