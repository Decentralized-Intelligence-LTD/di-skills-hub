# DI Skills Hub — Ask DI Multi-KOL Roundtable (`v0.2.0`)

Official AI Agent Skill & lightweight stdio MCP Server for **[Decentralized Intelligence (api.di.xyz)](https://docs.di.xyz)**.

Run a **3-KOL, 2-round roundtable simulation** directly inside your AI coding or chat client and receive a structured Markdown intelligence brief (Core Judgment, KOL Positions, Consensus, Divergences, Stage Impacts, and Sources).

- **Zero npm dependencies** (pure Node.js ≥ 18)
- **3 flexible access modes**:
  1. **Instant Sandbox (`--sandbox`)** — Try immediately with zero API key and zero wallet (`di_test_public`)
  2. **DI API Key (`DI_API_KEY`)** — Live deduction via `POST https://api.di.xyz/v1/ask/runs` ([API Docs](https://docs.di.xyz))
  3. **Keyless x402 Pay-Per-Run (BSC `eip155:56` & Base `eip155:8453`)** — Dual-wallet micropayments via **[Binance Agentic Wallet (`baw`)](https://github.com/binance/binance-skills-hub)** or **[Purr-Fect Claw (`purr`)](https://purr.pieverse.io/agent-onboard.md)** with mandatory two-step `preview → confirm → execute` guardrails (live price quoted dynamically by `api.di.xyz`, default `0.01 USD`)
- **Zero-RTT Version Negotiation & Zero-Charge `HTTP 426` Protection**:
  - Automatically sends `X-DI-Client` and inspects `X-DI-Skill-Latest` / `X-DI-Skill-Min` response headers
  - Non-intrusive footer tip on minor updates; zero-charge pre-billing `HTTP 426` gate + user-confirmed `upgrade --yes` on breaking protocol upgrades

---

## 1. Install or Upgrade as an Agent Skill (Recommended)

Works with **Claude Code, Codex, Antigravity, Cursor, VS Code, Windsurf, OpenClaw**, and other Agent Skill hosts (macOS / Windows / Linux):

```bash
# First-time install
npx skills add Decentralized-Intelligence-LTD/di-skills-hub --skill di-roundtable -g

# Upgrade to latest release anytime
npx skills add Decentralized-Intelligence-LTD/di-skills-hub --skill di-roundtable -g -y
```

> **Optional wallets (only if using x402 pay-per-run without an API key)**:
> - **Binance Agentic Wallet (`baw`)**:
>   ```bash
>   npx skills add binance/binance-skills-hub --skill binance-agentic-wallet -g
>   npm install -g @binance/agentic-wallet
>   ```
>   Sign in via Binance App QR (supports BSC `USDT`/`USDC`/`U`, gas sponsored).
> - **Purr-Fect Claw (`purr`)**:
>   Already onboarded via [`https://purr.pieverse.io/agent-onboard.md`](https://purr.pieverse.io/agent-onboard.md)? `di-roundtable` automatically detects `~/.purrfectclaw` and signs **Base `USDC` / BSC `U` (EIP-3009, 0 gas, 0 approval)** or **BSC `USDT`/`USDC` (Permit2)** via `--wallet auto` or `--wallet purr`.

### Example Prompts

- `Run a free DI sandbox roundtable on what the Fed rate path means for BTC liquidity`
- `帮我做一次圆桌推演：美联储利率路径对下季度加密流动性的影响`
- `Browse available macro or ai_tech KOLs on DI Roundtable`（免费检索 239 位 KOL，支持中英文赛道关键词）

---

## 2. Mount as a Stdio MCP Server (Claude Desktop / Cursor / VS Code / Doubao / WorkBuddy)

If your client prefers MCP tools instead of CLI skills, clone this repo (no `npm install` needed):

```bash
git clone https://github.com/Decentralized-Intelligence-LTD/di-skills-hub.git
```

Add `di-roundtable` to your client's `mcpServers` config:

```json
{
  "mcpServers": {
    "di-roundtable": {
      "command": "node",
      "args": ["/path/to/di-skills-hub/mcp/server.mjs"],
      "env": {
        "DI_API_KEY": "optional_di_live_key"
      }
    }
  }
}
```

> Omit `env.DI_API_KEY` to use `sandbox: true` or keyless `x402` (`di_preview_x402_payment` → `di_execute_x402_roundtable`).
> **Antigravity Plugin note**: Either install the Skill via `npx skills add` OR clone into `~/.gemini/config/plugins/di-roundtable` (do not install both simultaneously to avoid duplicate skill entries).

### Exposed MCP Tools

| Tool | Cost | Description |
|---|---|---|
| `di_list_kols` | Free | Search 239 KOLs by English `track_id` (`macro`, `ai_tech`, `defi_rwa`, `trading`, …), Chinese track, handle, or profile |
| `di_run_roundtable` | API Key / Free Sandbox | Run a roundtable via `DI_API_KEY` or `sandbox: true` with real-time `notifications/progress` |
| `di_preview_x402_payment` | Free | Step 1 of x402: fetch `api.di.xyz` live 402 quote & verify `payTo` / token contract via `baw` or `purr` |
| `di_execute_x402_roundtable` | Live x402 (BSC / Base) | Step 2 of x402 (after explicit user confirmation): settle via `baw` or `purr`, stream progress, return full Markdown report |
| `di_get_run` | Free | Fetch an existing completed run by `runId` |

---

## 3. Repository Layout & Verification

- [`skills/di-roundtable/SKILL.md`](skills/di-roundtable/SKILL.md) — Agent Skill instructions, x402 confirmation guardrails, and version upgrade policy
- [`skills/di-roundtable/scripts/di-roundtable.mjs`](skills/di-roundtable/scripts/di-roundtable.mjs) — Zero-dependency CLI & shared `api.di.xyz` client (`kols` / `run` / `preview` / `execute` / `status` / `version` / `upgrade`)
- [`mcp/server.mjs`](mcp/server.mjs) — Lightweight stdio MCP server (newline & `Content-Length` JSON-RPC framing)
- [`tests/smoke.test.mjs`](tests/smoke.test.mjs) — Zero-dependency contract test suite (`node --test tests/smoke.test.mjs`)
- [`plugin.json`](plugin.json) & [`mcp_config.json`](mcp_config.json) — Plugin manifest & MCP entry
- [`LICENSE`](LICENSE) — MIT License
