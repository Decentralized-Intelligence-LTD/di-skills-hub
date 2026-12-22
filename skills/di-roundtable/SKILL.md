---
name: di-roundtable
description: |
  Run a multi-KOL AI roundtable simulation on api.di.xyz (3 KOLs, 2 rounds, structured intelligence verdict in Markdown). Supports instant zero-wallet sandbox tryout (`--sandbox`), DI API keys (`DI_API_KEY`), and keyless x402 micropayments on BSC via Binance Agentic Wallet (`baw`).
  Use when the user asks to simulate / deduce / roundtable a Web3, crypto, macro, DeFi, or market event ("推演", "圆桌推演", "DI 推演", "多 KOL 推演", "roundtable simulation", "Ask DI").
metadata:
  author: decentralized-intelligence
  version: '0.1.1'
  requires:
    bins:
      - node
---

# DI Roundtable Simulation Skill (`di-roundtable`)

Runs a 3-KOL two-round roundtable simulation (`panel.ready → Round 1 → Round 2 → StructuredReportV2`) against **`https://api.di.xyz`** and streams the full KOL debate plus structured Markdown intelligence report (Core Judgment, KOL Positions, Consensus, Divergences, Stage Impacts, and Sources).

Locate `scripts/di-roundtable.mjs` relative to this `SKILL.md` directory (`<SKILL_DIR>/scripts/di-roundtable.mjs`). Requires only **Node.js ≥ 18** (zero npm dependencies).

---

## Choose the Right Access Mode

Check what the user has available and pick the simplest path:

1. **Instant Tryout (Zero Key, Zero Wallet)** — Use `--sandbox` (powered by built-in public key `di_test_public`, deterministic fast demo, zero cost).
2. **DI API Key (`DI_API_KEY` env var set)** — Run directly with `run` (live multi-KOL reasoning via `POST https://api.di.xyz/v1/ask/runs`).
3. **Pay-Per-Run via x402 (BSC `eip155:56`, no API key needed)** — Uses Binance Agentic Wallet CLI (`baw`) in a mandatory two-step `preview → user confirm → execute` workflow against `POST https://api.di.xyz/v1/x402/runs` (live price quoted dynamically by the gateway, default `0.01 U`).

> If the `di-roundtable` MCP server is connected, you may call the matching MCP tools (`di_list_kols`, `di_run_roundtable`, `di_preview_x402_payment`, `di_execute_x402_roundtable`, `di_get_run`) directly with the exact same confirmation and upgrade rules below.

---

## Path A: Direct Run (API Key or Free Sandbox)

```bash
# Live run using DI_API_KEY environment variable
node "<SKILL_DIR>/scripts/di-roundtable.mjs" run \
  --question "<user question>" \
  [--kols "handle1,handle2,handle3"] \
  [--lang zh|en]

# Free instant sandbox tryout (no API key or wallet needed)
node "<SKILL_DIR>/scripts/di-roundtable.mjs" run --sandbox \
  --question "<user question>" \
  [--lang zh|en]
```

---

## Path B: Keyless x402 Pay-Per-Run (BSC via `baw`)

Requires `baw` installed (`npm install -g @binance/agentic-wallet`) and signed in (`baw wallet status --json` → `CONNECTED`) holding the quoted `USDT`, `USDC`, or `U` amount on BNB Smart Chain (`eip155:56`, gas sponsored).

### Step 1: Preview x402 Payment (Free, no signature)

```bash
node "<SKILL_DIR>/scripts/di-roundtable.mjs" preview \
  --question "<user question>" \
  [--kols "handle1,handle2,handle3"] \
  [--lang zh|en]
```

### Step 2: Show Payment Details & Wait for Explicit User Confirmation

Before signing or paying, **always show the user** and wait for a clear affirmative confirmation (`"yes"`, `"confirm"`, `"确认"`), unless the user explicitly instructed to skip confirmation in their own message:

- **Resource URL**: `resourceUrl` returned by preview (`https://api.di.xyz/v1/x402/runs`)
- **Network**: BNB Smart Chain (`eip155:56`)
- **Amount & Token**: live `amount` / `priceUsd` + token symbol + **full token contract address**
- **Recipient (`payTo`)**: full `0x...` address from the selected option
- **Permit2 Approval**: whether a one-time gas-sponsored Permit2 approval transaction will be sent (`needApproveFirst`)

### Step 3: Execute & Stream Roundtable

```bash
node "<SKILL_DIR>/scripts/di-roundtable.mjs" execute \
  --payment-id "<paymentId>" \
  --selected-index <index> \
  --idempotency-key "<idempotencyKey>" \
  --question "<exact same question>" \
  [--kols "handle1,handle2,handle3"] \
  [--lang zh|en]
```

---

## Version Checks & Skill Upgrade Policy

Every request automatically sends `X-DI-Client` and checks `X-DI-Skill-Latest` / `X-DI-Skill-Min` from `api.di.xyz` with zero extra round-trip:

- **Hard Upgrade Required (`HTTP 426` / `CLIENT_UPGRADE_REQUIRED`)**: No quota or payment was charged. Show the user the required version and **ask for confirmation** before upgrading. Never silently modify local files without asking. Once the user confirms, run:
  ```bash
  node "<SKILL_DIR>/scripts/di-roundtable.mjs" upgrade --yes
  ```
  Then **re-read this `SKILL.md`** and continue the user's original request.
- **Soft Update Notice (`updateNotice` / footer banner)**: The current run already succeeded. Mention the available update briefly at the end; upgrade only if the user asks.

---

## Additional Free Commands

```bash
# Browse 239 KOL personas & tracks (supports EN/ZH tracks: macro, ai_tech, defi_rwa, trading, etc.)
node "<SKILL_DIR>/scripts/di-roundtable.mjs" kols [--track "<keyword>"] [--limit 30]

# Fetch an existing completed run by UUID
node "<SKILL_DIR>/scripts/di-roundtable.mjs" status --run-id "<run_id>"

# Check local skill version against live api.di.xyz release & x402 pricing
node "<SKILL_DIR>/scripts/di-roundtable.mjs" version

# Upgrade skill to the latest GitHub release (requires --yes after user confirmation)
node "<SKILL_DIR>/scripts/di-roundtable.mjs" upgrade --yes
```
