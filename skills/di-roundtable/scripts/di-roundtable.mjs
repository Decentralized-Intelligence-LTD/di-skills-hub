#!/usr/bin/env node
/**
 * DI Roundtable x402 Universal Streaming CLI (zero external npm dependencies, Node >= 18).
 *
 * Compatible across Antigravity, Claude Code, Codex, VS Code, Doubao (豆包), WorkBuddy, Cursor, OpenClaw.
 *
 * Subcommands:
 *   kols     [--track <str>] [--limit <n>] [--api-base <url>]
 *   preview  --question <str> [--kols a,b,c] [--lang zh|en] [--api-base <url>]
 *   execute  --payment-id <uuid> --selected-index <n> --question <str>
 *            [--idempotency-key <uuid>] [--kols a,b,c] [--lang zh|en]
 *            [--out-image <path.png>] [--open-live] [--json] [--no-wait] [--api-base <url>]
 *   stream   --run-id <uuid> [--out-image <path.png>] [--api-base <url>]
 *   status   --run-id <uuid> [--out-image <path.png>] [--api-base <url>]
 */

import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_API_BASE = process.env.DI_X402_API_BASE || "https://api.eurybia.xyz";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

process.stdout.on("error", (err) => {
  if (err && err.code === "EPIPE") process.exit(0);
  throw err;
});

function parseArgs(argv) {
  const [subcommand, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = rest[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        opts[key] = next;
        i++;
      } else {
        opts[key] = "true";
      }
    }
  }
  return { subcommand, opts };
}

function fail(message, extra = {}) {
  process.stdout.write(
    JSON.stringify({ success: false, error: message, ...extra }, null, 2) + "\n"
  );
  process.exit(1);
}

function resolveWindowsBawEntry() {
  const appData = process.env.APPDATA || "";
  const candidates = [
    join(appData, "npm", "node_modules", "@binance", "agentic-wallet", "dist", "index.js"),
    join(dirname(process.execPath), "node_modules", "@binance", "agentic-wallet", "dist", "index.js"),
  ];
  for (const p of candidates) {
    if (p && existsSync(p)) return p;
  }
  return null;
}

export function runBaw(args) {
  const isWin = process.platform === "win32";
  const pathSep = isWin ? ";" : ":";
  const extraPaths = isWin ? [] : ["/opt/homebrew/bin", "/usr/local/bin"];
  const env = {
    ...process.env,
    PATH: [...extraPaths, process.env.PATH || ""].filter(Boolean).join(pathSep),
  };

  let stdout;
  try {
    if (isWin) {
      const winEntry = resolveWindowsBawEntry();
      if (winEntry) {
        stdout = execFileSync(process.execPath, [winEntry, ...args, "--json"], {
          env,
          encoding: "utf8",
          maxBuffer: 10 * 1024 * 1024,
          windowsHide: true,
        });
      } else {
        stdout = execFileSync("baw.cmd", [...args, "--json"], {
          env,
          encoding: "utf8",
          maxBuffer: 10 * 1024 * 1024,
          windowsHide: true,
        });
      }
    } else {
      stdout = execFileSync("baw", [...args, "--json"], {
        env,
        encoding: "utf8",
        maxBuffer: 10 * 1024 * 1024,
      });
    }
  } catch (err) {
    const raw = (err.stdout || err.stderr || err.message || "").toString().trim();
    try {
      const parsed = JSON.parse(raw);
      throw new Error(parsed?.error?.message || "baw command failed");
    } catch (inner) {
      if (inner instanceof SyntaxError) {
        throw new Error(`baw command failed: ${raw}`);
      }
      throw inner;
    }
  }
  const parsed = JSON.parse(stdout);
  if (!parsed.success) {
    throw new Error(parsed?.error?.message || "baw returned success=false");
  }
  return parsed.data;
}

export function openInBrowser(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
    const safeHref = parsed.href;
    if (process.platform === "darwin") {
      spawn("open", [safeHref], { detached: true, stdio: "ignore" }).unref();
    } else if (process.platform === "win32") {
      spawn("rundll32.exe", ["url.dll,FileProtocolHandler", safeHref], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    } else {
      spawn("xdg-open", [safeHref], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // Non-fatal in headless environments
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitForApproveConfirmation(txHash, binanceChainId) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(txHash || ""))) {
    throw new Error("Invalid approve txHash format");
  }
  const chainId = String(binanceChainId || "56");
  if (!/^[A-Za-z0-9_]+$/.test(chainId)) {
    throw new Error("Invalid binanceChainId format");
  }
  for (let attempt = 1; attempt <= 15; attempt++) {
    await sleep(3000);
    try {
      const hist = runBaw([
        "wallet",
        "tx-history",
        "--tx",
        txHash,
        "--binanceChainId",
        chainId,
      ]);
      const list = Array.isArray(hist?.list) ? hist.list : Array.isArray(hist) ? hist : [];
      const item = list[0] || hist;
      const st = String(item?.status || "").toUpperCase();
      if (st === "SUCCESS" || st === "CONFIRMED" || st === "FINISHED") {
        return { confirmed: true, status: st };
      }
      if (st === "FAILED" || st === "DROPPED") {
        throw new Error(`Permit2 approve transaction ${txHash} ended with status ${st}`);
      }
    } catch (err) {
      if (String(err?.message || "").includes("ended with status")) throw err;
    }
  }
  return { confirmed: false, status: "TIMEOUT_PROCEEDING" };
}

export async function downloadImage(url, outPath) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Image HTTP ${resp.status}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  const abs = resolve(outPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, buf);
  return { localImagePath: abs, imageBytes: buf.length };
}

const STAGE_LABELS = {
  decompose: "拆解议题并匹配圆桌 KOL 阵容",
  round1: "第一轮圆桌独立发言",
  round2: "第二轮圆桌交叉互评与交锋",
  conclude: "提炼结构化情报结论与渲染 DI 黑金简报图",
};

export async function consumeNdjsonStream(resp, { silent = false, openLive = false, onEvent = null } = {}) {
  if (!resp.body) throw new Error("Streaming response body is empty");
  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let partial = "";
  let activeKey = "";
  let openedBrowser = false;
  let deliverables = null;
  let runId = null;

  const write = (s) => {
    if (!silent) process.stdout.write(s);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    partial += decoder.decode(value, { stream: true });
    const lines = partial.split("\n");
    partial = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        continue;
      }
      if (onEvent) await onEvent(ev);

      if (ev.type === "payment_settled") {
        runId = ev.run_id || runId;
        write(
          `✓ [x402 链上结算完成] 0.01 U | tx: ${ev.payment?.tx_hash || "-"}\n` +
            `  实时看板: ${ev.live_url || "-"}\n`
        );
        if (openLive && ev.live_url && !openedBrowser) {
          openedBrowser = true;
          openInBrowser(ev.live_url);
        }
      } else if (ev.type === "run_created") {
        runId = ev.run_id || runId;
      } else if (ev.type === "stage_started") {
        if (activeKey) {
          write("\n");
          activeKey = "";
        }
        const label = STAGE_LABELS[ev.stage] || ev.stage;
        write(`\n▸ [阶段] ${label}...\n`);
      } else if (ev.type === "panel_ready") {
        const names = (ev.kols || [])
          .map((k) => `${k.display_name || k.handle} (@${k.handle}${k.track ? " · " + k.track : ""})`)
          .join("  |  ");
        write(`▸ [圆桌阵容] ${names}\n`);
      } else if (ev.type === "turn_delta") {
        const round = ev.round || 1;
        const handle = ev.handle || "kol";
        const dname = ev.display_name || handle;
        const kind = ev.kind === "r" ? "r" : "c";
        const key = `${round}:${handle}:${kind}`;
        if (key !== activeKey) {
          if (activeKey) write("\n");
          const roundLabel = round === 1 ? "第 1 轮发言" : "第 2 轮互评";
          const kindLabel = kind === "r" ? "💭 思考推理" : "🎙️ 圆桌发言";
          write(`\n── [${roundLabel} · ${dname} @${handle}] ${kindLabel} ──\n`);
          activeKey = key;
        }
        write(ev.text || "");
      } else if (ev.type === "turn_reset") {
        activeKey = "";
        write(`\n↻ [${ev.display_name || ev.handle} 重新生成中 (${ev.reason || "retry"})]\n`);
      } else if (ev.type === "turn_completed" && !activeKey) {
        const roundLabel = (ev.round || 1) === 1 ? "第 1 轮发言" : "第 2 轮互评";
        const dname = ev.display_name || ev.handle;
        if (ev.reasoning) {
          write(`\n── [${roundLabel} · ${dname} @${ev.handle}] 💭 思考推理 ──\n${ev.reasoning}\n`);
        }
        if (ev.content) {
          write(`\n── [${roundLabel} · ${dname} @${ev.handle}] 🎙️ 圆桌发言 ──\n${ev.content}\n`);
        }
      } else if (ev.type === "x402_deliverables_ready") {
        if (activeKey) {
          write("\n");
          activeKey = "";
        }
        deliverables = ev;
        runId = ev.run_id || runId;
      }
    }
  }
  return { runId, deliverables };
}

async function cmdKols(opts) {
  const base = (opts["api-base"] || DEFAULT_API_BASE).replace(/\/+$/, "");
  const resp = await fetch(`${base}/v1/x402/kols`);
  if (!resp.ok) fail(`GET /v1/x402/kols failed with HTTP ${resp.status}`);
  const body = await resp.json();
  let items = body.data || [];
  if (opts.track) {
    const q = opts.track.toLowerCase();
    items = items.filter((x) => String(x.track || "").toLowerCase().includes(q));
  }
  const limit = Math.max(1, Number(opts.limit || 50));
  process.stdout.write(
    JSON.stringify(
      {
        success: true,
        totalAvailable: (body.data || []).length,
        returned: Math.min(limit, items.length),
        kols: items.slice(0, limit),
      },
      null,
      2
    ) + "\n"
  );
}

function buildRunPayload(opts, idempotencyKey, extra = {}) {
  const question = String(opts.question || "").trim();
  if (!question) fail("--question is required");
  const kolHandles = opts.kols
    ? String(opts.kols)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const payload = {
    question,
    kol_handles: kolHandles,
    idempotency_key: idempotencyKey,
    ...extra,
  };
  if (opts.lang) payload.lang = String(opts.lang).trim();
  return payload;
}

async function cmdPreview(opts) {
  const base = (opts["api-base"] || DEFAULT_API_BASE).replace(/\/+$/, "");
  const walletStatus = runBaw(["wallet", "status"]);
  if (walletStatus?.status !== "CONNECTED") {
    fail("Binance Agentic Wallet is not connected. Run `baw auth signin --json` first.", {
      walletStatus,
    });
  }

  const idempotencyKey = opts["idempotency-key"] || randomUUID();
  if (!UUID_RE.test(idempotencyKey)) fail("Invalid --idempotency-key UUID format");
  const payload = buildRunPayload(opts, idempotencyKey);

  const resp = await fetch(`${base}/v1/x402/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (resp.status === 200) {
    const cached = await resp.json();
    process.stdout.write(
      JSON.stringify({ success: true, alreadyPaid: true, ...cached }, null, 2) + "\n"
    );
    return;
  }

  if (resp.status !== 402) {
    const errText = await resp.text();
    fail(`Expected HTTP 402 challenge, received HTTP ${resp.status}: ${errText}`);
  }

  const paymentRequiredHeader = resp.headers.get("payment-required");
  const rawBody = await resp.text();
  const reqInput = paymentRequiredHeader || rawBody;
  let parsedRequirements = null;
  try {
    parsedRequirements = JSON.parse(rawBody);
  } catch {
    parsedRequirements = null;
  }

  const preview = runBaw(["x402-payment", "preview", "--paymentRequirements", reqInput]);
  for (const opt of preview.options || []) {
    if (opt.originalAccept && opt.payTo && opt.tokenAddress) {
      if (
        opt.payTo.toLowerCase() !== String(opt.originalAccept.payTo || "").toLowerCase() ||
        opt.tokenAddress.toLowerCase() !== String(opt.originalAccept.asset || "").toLowerCase()
      ) {
        fail("Security mismatch between preview option and originalAccept", { option: opt });
      }
    }
  }

  process.stdout.write(
    JSON.stringify(
      {
        success: true,
        idempotencyKey,
        resourceUrl: parsedRequirements?.resource?.url || `${base}/v1/x402/runs`,
        paymentId: preview.paymentId,
        options: preview.options,
      },
      null,
      2
    ) + "\n"
  );
}

async function cmdExecute(opts) {
  const base = (opts["api-base"] || DEFAULT_API_BASE).replace(/\/+$/, "");
  const paymentId = String(opts["payment-id"] || "").trim();
  const selectedIndex = String(opts["selected-index"] || "1").trim();
  if (!UUID_RE.test(paymentId)) fail("--payment-id must be a valid UUID (from preview)");
  if (!/^\d+$/.test(selectedIndex)) fail("--selected-index must be a positive integer");

  const pureJson = opts.json === "true";
  const noWait = opts["no-wait"] === "true";
  const openLive = opts["open-live"] === "true";
  const idempotencyKey = opts["idempotency-key"] || randomUUID();
  if (!UUID_RE.test(idempotencyKey)) fail("--idempotency-key must be a valid UUID");

  if (!pureJson && !noWait) {
    process.stdout.write("▸ [x402] 正在通过 Binance Agentic Wallet 签名授权 0.01 U...\n");
  }

  const signed = runBaw([
    "x402-payment",
    "sign",
    "--paymentId",
    paymentId,
    "--selectedIndex",
    selectedIndex,
  ]);

  let approveStatus = null;
  if (signed.approveTxHash) {
    if (!pureJson && !noWait) {
      process.stdout.write(
        `▸ [Permit2] 首次免 Gas 授权已广播 (${signed.approveTxHash})，等待链上确认...\n`
      );
    }
    approveStatus = await waitForApproveConfirmation(
      signed.approveTxHash,
      signed.binanceChainId || "56"
    );
  }

  if (noWait) {
    const payload = buildRunPayload(opts, idempotencyKey, { wait: false, stream: false });
    const resp = await fetch(`${base}/v1/x402/runs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [signed.paymentHeaderName || "PAYMENT-SIGNATURE"]: signed.paymentHeaderValue,
      },
      body: JSON.stringify(payload),
    });
    if (resp.status !== 200 && resp.status !== 202) {
      fail(`Paid replay failed with HTTP ${resp.status}: ${await resp.text()}`);
    }
    const body = await resp.json();
    if (openLive && body?.data?.live_url) openInBrowser(body.data.live_url);
    process.stdout.write(
      JSON.stringify(
        { success: true, approveTxHash: signed.approveTxHash || null, approveStatus, ...body.data },
        null,
        2
      ) + "\n"
    );
    return;
  }

  const payload = buildRunPayload(opts, idempotencyKey, { stream: true, wait: true });
  const resp = await fetch(`${base}/v1/x402/runs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
      [signed.paymentHeaderName || "PAYMENT-SIGNATURE"]: signed.paymentHeaderValue,
    },
    body: JSON.stringify(payload),
  });

  if (resp.status !== 200 && resp.status !== 202) {
    fail(`Paid replay failed with HTTP ${resp.status}: ${await resp.text()}`, { approveStatus });
  }

  const ctype = (resp.headers.get("content-type") || "").toLowerCase();
  let finalData = null;

  if (ctype.includes("application/x-ndjson")) {
    const { runId, deliverables } = await consumeNdjsonStream(resp, {
      silent: pureJson,
      openLive,
    });
    const rSnap = await fetch(`${base}/v1/x402/runs/${runId || idempotencyKey}`);
    finalData = rSnap.ok ? (await rSnap.json()).data : deliverables;
  } else {
    finalData = (await resp.json()).data;
  }

  let imageInfo = {};
  if (finalData?.share_image_url) {
    const outPath = opts["out-image"] || `./di-brief-${finalData.run_id}.png`;
    imageInfo = await downloadImage(finalData.share_image_url, outPath);
  }

  if (pureJson) {
    process.stdout.write(
      JSON.stringify(
        {
          success: true,
          approveTxHash: signed.approveTxHash || null,
          approveStatus,
          ...finalData,
          ...imageInfo,
        },
        null,
        2
      ) + "\n"
    );
  } else {
    process.stdout.write(
      `\n══════════════════════════════════════════════════════════════\n` +
        `✓ 圆桌推演与简报图生成完毕\n` +
        `  Run ID:          ${finalData?.run_id}\n` +
        `  Settlement Tx:   ${finalData?.payment?.tx_hash || "-"}\n` +
        `  Live Viewer URL: ${finalData?.live_url || "-"}\n` +
        `  Share Image URL: ${finalData?.share_image_url || "-"}\n` +
        `  Local PNG File:  ${imageInfo.localImagePath || "-"}\n` +
        `══════════════════════════════════════════════════════════════\n\n` +
        `${finalData?.markdown || ""}\n`
    );
  }
}

async function cmdStream(opts) {
  const base = (opts["api-base"] || DEFAULT_API_BASE).replace(/\/+$/, "");
  const runId = String(opts["run-id"] || "").trim();
  if (!UUID_RE.test(runId)) fail("--run-id must be a valid UUID");

  const resp = await fetch(`${base}/v1/x402/runs/${runId}/stream`, {
    headers: { Accept: "application/x-ndjson" },
  });
  if (!resp.ok) {
    fail(`GET /v1/x402/runs/${runId}/stream failed with HTTP ${resp.status}: ${await resp.text()}`);
  }
  const { deliverables } = await consumeNdjsonStream(resp, { silent: false });
  if (deliverables?.share_image_url && opts["out-image"]) {
    const info = await downloadImage(deliverables.share_image_url, opts["out-image"]);
    process.stdout.write(`\n✓ 简报图已保存至: ${info.localImagePath}\n`);
  }
}

async function cmdStatus(opts) {
  const base = (opts["api-base"] || DEFAULT_API_BASE).replace(/\/+$/, "");
  const runId = String(opts["run-id"] || "").trim();
  if (!UUID_RE.test(runId)) fail("--run-id must be a valid UUID");

  const resp = await fetch(`${base}/v1/x402/runs/${runId}`);
  if (!resp.ok) {
    fail(`GET /v1/x402/runs/${runId} failed with HTTP ${resp.status}: ${await resp.text()}`);
  }
  const body = await resp.json();
  const runData = body.data;
  let imageInfo = {};
  if (runData?.share_image_url) {
    const outPath = opts["out-image"] || `./di-brief-${runData.run_id}.png`;
    imageInfo = await downloadImage(runData.share_image_url, outPath);
  }
  process.stdout.write(
    JSON.stringify({ success: true, ...runData, ...imageInfo }, null, 2) + "\n"
  );
}

let isMain = false;
try {
  isMain =
    Boolean(process.argv[1]) &&
    realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
} catch {
  isMain = false;
}

if (isMain) {
  const { subcommand, opts } = parseArgs(process.argv.slice(2));
  (async () => {
    switch (subcommand) {
      case "kols":
        await cmdKols(opts);
        break;
      case "preview":
        await cmdPreview(opts);
        break;
      case "execute":
        await cmdExecute(opts);
        break;
      case "stream":
        await cmdStream(opts);
        break;
      case "status":
        await cmdStatus(opts);
        break;
      default:
        fail("Usage: di-roundtable.mjs <kols|preview|execute|stream|status> [options]");
    }
  })().catch((err) => fail(err?.message || String(err)));
}
