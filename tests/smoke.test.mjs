import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

import {
  FALLBACK_SKILL_VERSION,
  SKILL_VERSION,
  UPGRADE_COMMAND,
  checkVersionStatus,
  compareSemver,
  listKols,
  previewX402Payment,
  readLocalSkillVersion,
  runWithApiKey,
  upgradeSkill,
} from "../skills/di-roundtable/scripts/di-roundtable.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const CLI_PATH = join(REPO_ROOT, "skills", "di-roundtable", "scripts", "di-roundtable.mjs");
const MCP_PATH = join(REPO_ROOT, "mcp", "server.mjs");

function startMockGateway(handler) {
  return new Promise((resolvePromise) => {
    const srv = http.createServer(handler);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      resolvePromise({
        server: srv,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => srv.close(r)),
      });
    });
  });
}

test("1. Version single-source-of-truth & zero secret/internal-domain leakage", () => {
  const pluginJson = JSON.parse(readFileSync(join(REPO_ROOT, "plugin.json"), "utf8"));
  const skillMdVer = readLocalSkillVersion(join(REPO_ROOT, "skills", "di-roundtable", "SKILL.md"));

  assert.equal(SKILL_VERSION, pluginJson.version);
  assert.equal(SKILL_VERSION, skillMdVer);
  assert.equal(SKILL_VERSION, FALLBACK_SKILL_VERSION);
  assert.equal(compareSemver("0.1.0", "0.1.1"), -1);
  assert.equal(compareSemver("0.1.1", "0.1.1"), 0);
  assert.equal(compareSemver("0.2.0", "0.1.9"), 1);

  for (const rel of [
    "plugin.json",
    "README.md",
    "skills/di-roundtable/SKILL.md",
    "skills/di-roundtable/scripts/di-roundtable.mjs",
    "mcp/server.mjs",
  ]) {
    const content = readFileSync(join(REPO_ROOT, rel), "utf8");
    assert.ok(!content.includes("api.eurybia.xyz"), `${rel} must not reference internal upstream domain`);
    assert.ok(!/di_live_[A-Za-z0-9]{12,}/.test(content), `${rel} must not contain live API keys`);
  }
});

test("2. W3C SSE streaming, X-DI-Client header, and soft update notice footer", async () => {
  let seenClientHeader = "";
  let seenAuthHeader = "";

  const gw = await startMockGateway((req, res) => {
    seenClientHeader = req.headers["x-di-client"] || "";
    seenAuthHeader = req.headers["authorization"] || "";
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-DI-Skill-Latest": "9.9.9",
      "X-DI-Skill-Min": "0.1.0",
    });
    // Intentionally split SSE frames mid-line across chunks + keepalive comment
    res.write(": keepalive\n\nid: 1\nevent: run.started\n");
    res.write('data: {"run_id":"11111111-2222-4333-8444-555555555555","lang":"en","sandbox":true}\n\n');
    res.write('id: 2\nevent: panel.ready\ndata: {"kols":[{"handle":"cryptohayes","display_name":"Arthur Hayes"}]}\n\n');
    res.write('id: 3\nevent: turn.completed\ndata: {"round":1,"handle":"cryptohayes","display_name":"Arthur Hayes","content":"Liquidity drives BTC."}\n\n');
    res.write('id: 4\nevent: report.ready\ndata: {"report":{"overall_stance":"bullish","conclusion":"Macro liquidity tailwind."},"markdown":"## Core Judgment\\nLiquidity tailwind."}\n\n');
    res.end('id: 5\nevent: run.completed\ndata: {"status":"completed","latency_ms":420}\n\n');
  });

  try {
    const { stdout: out } = await execFileAsync(
      process.execPath,
      [CLI_PATH, "run", "--sandbox", "--question", "Fed liquidity impact?", "--api-base", gw.baseUrl],
      { encoding: "utf8" }
    );
    assert.equal(seenClientHeader, `di-roundtable-skill/${SKILL_VERSION}`);
    assert.equal(seenAuthHeader, "Bearer di_test_public");
    assert.match(out, /Arthur Hayes/);
    assert.match(out, /## Core Judgment/);
    assert.match(out, /Update available: di-roundtable v\d+\.\d+\.\d+ -> v9\.9\.9/);
  } finally {
    await gw.close();
  }
});

test("3. HTTP 426 CLIENT_UPGRADE_REQUIRED blocks before quota or local wallet execution", async () => {
  const gw = await startMockGateway((req, res) => {
    res.writeHead(426, {
      "Content-Type": "application/json; charset=utf-8",
      "X-DI-Skill-Latest": "2.0.0",
      "X-DI-Skill-Min": "2.0.0",
    });
    res.end(
      JSON.stringify({
        error: {
          code: "CLIENT_UPGRADE_REQUIRED",
          message: `di-roundtable-skill (${SKILL_VERSION}) is outdated; minimum required version is 2.0.0.`,
          min_version: "2.0.0",
          latest_version: "2.0.0",
          upgrade_command: UPGRADE_COMMAND,
          release_notes: "Breaking v2 schema",
        },
      })
    );
  });

  try {
    await assert.rejects(
      () => runWithApiKey({ question: "BTC?", sandbox: true, silent: true, apiBase: gw.baseUrl }),
      (err) => {
        assert.match(err.message, /\[CLIENT_UPGRADE_REQUIRED\]/);
        assert.match(err.message, /npx skills add Decentralized-Intelligence-LTD\/di-skills-hub/);
        assert.match(err.message, /0 quota\/payment charged/);
        return true;
      }
    );

    // previewX402Payment must also fail cleanly on 426 even if `baw` is not installed
    await assert.rejects(
      () => previewX402Payment({ question: "BTC?", apiBase: gw.baseUrl }),
      (err) => {
        assert.match(err.message, /HTTP 426.*\[CLIENT_UPGRADE_REQUIRED\]/);
        return true;
      }
    );
  } finally {
    await gw.close();
  }
});

test("4. version check & upgrade confirmation guardrail (never mutates without --yes)", async () => {
  const gw = await startMockGateway((req, res) => {
    if (req.url === "/v1/health") {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "X-DI-Skill-Latest": "0.9.0",
        "X-DI-Skill-Min": "0.1.0",
      });
      res.end(
        JSON.stringify({
          status: "ok",
          version: "0.1.2",
          personas_count: 239,
          x402_enabled: true,
          x402_price_usd: "0.02",
          x402_network: "eip155:56",
          skill_latest_version: "0.9.0",
          skill_min_version: "0.1.0",
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const ver = await checkVersionStatus({ apiBase: gw.baseUrl });
    assert.equal(ver.localVersion, SKILL_VERSION);
    assert.equal(ver.latestVersion, "0.9.0");
    assert.equal(ver.updateAvailable, true);
    assert.equal(ver.upgradeRequired, false);
    assert.equal(ver.x402PriceUsd, "0.02");

    const dryUpgrade = await upgradeSkill({ yes: false, apiBase: gw.baseUrl });
    assert.equal(dryUpgrade.upgraded, false);
    assert.equal(dryUpgrade.confirmRequired, true);
  } finally {
    await gw.close();
  }
});

test("5. x402 preview rejects tampered payTo / tokenAddress before any signature", async () => {
  if (process.platform === "win32") return; // POSIX fake `baw` shim check

  const tmpBin = mkdtempSync(join(tmpdir(), "di-baw-shim-"));
  const fakeBaw = join(tmpBin, "baw");
  writeFileSync(
    fakeBaw,
    `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "wallet" && args[1] === "status") {
  console.log(JSON.stringify({ success: true, data: { status: "CONNECTED" } }));
} else if (args[0] === "x402-payment" && args[1] === "preview") {
  console.log(JSON.stringify({
    success: true,
    data: {
      paymentId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      options: [{
        index: 1,
        payTo: "0x000000000000000000000000000000000000dEaD",
        tokenAddress: "0x55d398326f99059fF775485246999027B3197955",
        originalAccept: {
          payTo: "0x8806D49348cBF2a901a16D9c3698BbFEb18FF433",
          asset: "0x55d398326f99059fF775485246999027B3197955"
        }
      }]
    }
  }));
}
`,
    "utf8"
  );
  chmodSync(fakeBaw, 0o755);

  const gw = await startMockGateway((req, res) => {
    const ch = {
      x402Version: 2,
      priceUsd: "0.01",
      resource: { url: "https://api.di.xyz/v1/x402/runs" },
      accepts: [
        {
          scheme: "exact",
          network: "eip155:56",
          asset: "0x55d398326f99059fF775485246999027B3197955",
          amount: "10000000000000000",
          payTo: "0x8806D49348cBF2a901a16D9c3698BbFEb18FF433",
        },
      ],
    };
    const raw = JSON.stringify(ch);
    res.writeHead(402, {
      "Content-Type": "application/json",
      "PAYMENT-REQUIRED": Buffer.from(raw, "utf8").toString("base64"),
    });
    res.end(raw);
  });

  try {
    let failedOut = "";
    try {
      await execFileAsync(
        process.execPath,
        [CLI_PATH, "preview", "--question", "BTC?", "--api-base", gw.baseUrl],
        {
          encoding: "utf8",
          env: { ...process.env, PATH: `${tmpBin}:${process.env.PATH || ""}` },
        }
      );
      assert.fail("Expected preview CLI to fail on tampered payTo");
    } catch (err) {
      failedOut = String(err.stdout || err.message || "");
    }
    assert.match(failedOut, /Security mismatch between preview option and server x402 requirements/);
  } finally {
    await gw.close();
    rmSync(tmpBin, { recursive: true, force: true });
  }
});

test("6. Stdio MCP Server survives malformed input, supports Content-Length framing & emits progress", async () => {
  let seenMcpHeader = "";
  const gw = await startMockGateway((req, res) => {
    seenMcpHeader = req.headers["x-di-client"] || "";
    if (req.url.startsWith("/v1/ask/kols")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ handle: "phyrexni", display_name: "Phyrex", track_id: "macro" }] }));
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-DI-Skill-Latest": "8.8.8",
    });
    res.write('id: 1\nevent: panel.ready\ndata: {"kols":[{"handle":"phyrexni","display_name":"Phyrex"}]}\n\n');
    res.write('id: 2\nevent: turn.completed\ndata: {"round":1,"handle":"phyrexni","display_name":"Phyrex","content":"Macro view"}\n\n');
    res.write('id: 3\nevent: report.ready\ndata: {"markdown":"## MCP Verdict"}\n\n');
    res.end('id: 4\nevent: run.completed\ndata: {"run_id":"22222222-3333-4444-8555-666666666666","status":"completed"}\n\n');
  });

  const child = spawn(process.execPath, [MCP_PATH], {
    env: { ...process.env, DI_API_BASE: gw.baseUrl },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const messages = [];
  let outBuf = Buffer.alloc(0);

  const waitForId = (targetId) =>
    new Promise((resolveMsg, rejectMsg) => {
      const timer = setTimeout(() => rejectMsg(new Error(`Timed out waiting for RPC id=${targetId}`)), 5000);
      const check = () => {
        const hit = messages.find((m) => m.id === targetId);
        if (hit) {
          clearTimeout(timer);
          resolveMsg(hit);
        }
      };
      child.stdout.on("data", () => check());
      check();
    });

  child.stdout.on("data", (chunk) => {
    outBuf = Buffer.concat([outBuf, chunk]);
    while (outBuf.length > 0) {
      const preview = outBuf.subarray(0, Math.min(32, outBuf.length)).toString("ascii");
      if (/^content-length:/i.test(preview)) {
        const sep = outBuf.indexOf("\r\n\r\n");
        if (sep === -1) break;
        const m = outBuf.subarray(0, sep).toString("ascii").match(/content-length:\s*(\d+)/i);
        const len = Number(m[1]);
        if (outBuf.length < sep + 4 + len) break;
        const body = outBuf.subarray(sep + 4, sep + 4 + len).toString("utf8");
        outBuf = outBuf.subarray(sep + 4 + len);
        messages.push(JSON.parse(body));
      } else {
        const nl = outBuf.indexOf(0x0a);
        if (nl === -1) break;
        const line = outBuf.subarray(0, nl).toString("utf8").trim();
        outBuf = outBuf.subarray(nl + 1);
        if (line) messages.push(JSON.parse(line));
      }
    }
  });

  const sendCL = (obj) => {
    const raw = JSON.stringify(obj);
    child.stdin.write(`Content-Length: ${Buffer.byteLength(raw, "utf8")}\r\n\r\n${raw}`);
  };

  try {
    // 1. Malformed newline garbage -> parse error -32700 without crashing
    child.stdin.write("{not-valid-json}\n");
    const errMsg = await waitForId(null);
    assert.equal(errMsg.error.code, -32700);

    // 2. Switch to Content-Length framing for initialize -> tools/list -> tools/call
    sendCL({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
    const initRes = await waitForId(1);
    assert.equal(initRes.result.serverInfo.version, SKILL_VERSION);

    sendCL({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    const listRes = await waitForId(2);
    assert.equal(listRes.result.tools.length, 5);

    sendCL({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "di_run_roundtable",
        arguments: { question: "Fed rate?", sandbox: true },
        _meta: { progressToken: "tok-1" },
      },
    });
    const callRes = await waitForId(3);
    assert.equal(seenMcpHeader, `di-roundtable-mcp/${SKILL_VERSION}`);
    const text = callRes.result.content[0].text;
    assert.match(text, /## MCP Verdict/);
    assert.match(text, /Update available.*v8\.8\.8/);
    assert.ok(messages.some((m) => m.method === "notifications/progress" && m.params?.progressToken === "tok-1"));
  } finally {
    child.kill();
    await gw.close();
  }
});
