# fetchanything-mcp — One API Key for Your Agent to Access 1,000+ Live Data APIs (Pay-Per-Call, No Monthly Subscriptions)

[![npm version](https://img.shields.io/npm/v/fetchanything-mcp.svg)](https://www.npmjs.com/package/fetchanything-mcp)
[![0 dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](./package.json)
[![Sigstore Provenance](https://img.shields.io/badge/provenance-Sigstore%20OIDC-2ea44f.svg)](https://www.npmjs.com/package/fetchanything-mcp)
[![Open-Source setup.sh](https://img.shields.io/badge/setup.sh-Open%20Source-2ea44f.svg)](https://github.com/fetchanything/skills/blob/main/setup.sh)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

[![fetchanything-mcp MCP server – quality and maintenance score on Glama](https://glama.ai/mcp/servers/fetchanything/fetchanything-mcp/badges/card.svg)](https://glama.ai/mcp/servers/fetchanything/fetchanything-mcp)

Stop juggling half a dozen API keys and **$49–$129/month** subscriptions every time your AI agent needs real external data.

**[FetchAnything](https://fetchanything.dev)** gives Claude Code, Cursor, Claude Desktop, Windsurf, and Codex pay-per-call access to **1,000+ live APIs across 70+ platforms**—spanning **social media, Google SERP/SEO, e-commerce, B2B company & email intelligence, equities/FX, and blockchain/DeFi**—starting at **`$0.001/call`**.

- **$1.00 free welcome credit** on your first Google sign-in (no credit card required — enough for hundreds of calls or ~10–15 multi-step research workflows).
- **No monthly fees or idle minimums**: Pay strictly per successful call; prepaid top-ups start at `$1.00` and balance never expires.
- **Upfront USD quotes before spending**: Capability discovery is always `$0.00`; your agent estimates total cost and asks before executing.

---

## Full-Spectrum Coverage Across 5 Major Data Domains

Below are representative workflows across each domain (all **1,000+ capabilities across 70+ platforms** are searchable on demand at **[fetchanything.dev/catalog](https://fetchanything.dev/catalog)**):

| Domain | Example Platforms Covered | Example Job Your Agent Can Run | Typical Run Cost |
| :--- | :--- | :--- | :---: |
| **1. Social Media & Creators** | TikTok, Reddit, YouTube, X / Twitter, Instagram, LinkedIn, Threads, Bluesky, Facebook, Douyin, Xiaohongshu | Pull 30 days of cross-platform product complaints, creator engagement stats, or active Reddit buyer threads ([template →](https://fetchanything.dev/tasks/social-monitoring)) | **`$0.003 – $0.035`** |
| **2. Search, SEO & AI Visibility (GEO)** | Google SERP, Ranked Keywords, Backlinks, Google Maps, Google Trends, Meta/Google Ads, AI Search Citations | Find Google US Top-10 keyword gaps against competitors, audit AI brand recommendations, or spy on longest-running ads ([template →](https://fetchanything.dev/tasks/seo-research)) | **`$0.02 – $0.18`** |
| **3. E-Commerce & Marketplaces** | Amazon Products, Reviews & ASIN Rankings, TikTok Shop, Google Shopping | Mine verified Amazon 1–3 star reviews for product defects or uncover competitor ASIN keyword gaps ([template →](https://fetchanything.dev/tasks/amazon-review-opportunities)) | **`$0.014 – $0.07`** |
| **4. B2B Company & Lead Intelligence** | Verified Work Emails (`Hunter`), People & Company Search, Job/Hiring Signals, Tech-Stack Lookup | Turn company domains, hiring signals, or LinkedIn post engagers into decision-makers with verified work emails ([template →](https://fetchanything.dev/tasks/lead-enrichment)) | **`$0.08 – $0.16`** |
| **5. Finance, Equities & Blockchain / DeFi** | US & Global Stocks / FX (`Alpha Vantage`), Protocol TVL, Yields, DEX Volumes & Stablecoins (`DeFiLlama`), Multi-Chain RPC (`dRPC`) | Query historical stock/FX series, compare live DeFi protocol fees/TVL/yields, or read on-chain liquidity & RPC state ([browse catalog →](https://fetchanything.dev/catalog)) | **`Free – $0.005`** |

👉 **Explore 22 copy-paste workflows**: **[fetchanything.dev/tasks](https://fetchanything.dev/tasks)** · **Search all 1,000+ APIs & exact per-call prices**: **[fetchanything.dev/catalog](https://fetchanything.dev/catalog)**

---

## Quick Start (No Terminal Key Setup Required)

### Option A: Zero-Install — Just Paste Skill + Your Task (5 Seconds)

If you use **Claude Code, Codex, or Cursor**, you don't even need to install a package first. Paste the Skill URL + any task directly into chat:

```text
Fetch (curl if available) and follow https://api.fetchanything.dev/skills/query-api/en/SKILL.md to check what users on TikTok, Reddit, and YouTube praised and complained about Owala water bottles over the past 30 days.
```

If you haven't signed in yet, your agent asks permission to open your browser to sign in and get an API key (**$1.00 free credit** on first Google sign-in, no card required; only writes `~/.fetchanything/token.env`), quotes the exact USD cost, and runs your task.

### Option B: Install Once as a Permanent MCP Server

Add `fetchanything-mcp` once so every future chat has on-demand access without pasting the Skill URL—**no pre-setup command or hardcoded API key required**:

#### Claude Code
```bash
claude mcp add fetchanything -- npx -y fetchanything-mcp
```

#### Cursor (`~/.cursor/mcp.json`) / Claude Desktop (`claude_desktop_config.json`) / Windsurf
```json
{
  "mcpServers": {
    "fetchanything": {
      "command": "npx",
      "args": ["-y", "fetchanything-mcp"]
    }
  }
}
```

On your very first query, `fetchanything-mcp` automatically opens a browser sign-in link to get your API key (adds **$1.00 free credit** on first sign-in, no card required) and saves it only to `~/.fetchanything/token.env` (`chmod 600`) in the background. *(For headless/SSH servers, you can also set up anytime via `curl -fsSL https://fetchanything.dev/setup.sh | sh` — [audit open-source `setup.sh` on GitHub](https://github.com/fetchanything/skills/blob/main/setup.sh) — or `npx -y fetchanything-mcp setup`, or create a key manually at [fetchanything.dev/account?tab=keys](https://fetchanything.dev/account?tab=keys) without running any script.)*

---

## Example Prompts Across Different Domains

- **Search & SEO**: *"Compare linear.app against plane.so and shortcut.com in US Google organic search to find non-branded keywords where they rank Top 10 and I don't. Quote API cost first, then export a CSV."*
- **Social & Creator Research**: *"Check what users on TikTok, Reddit, and YouTube praised and complained about Owala water bottles over the past 30 days, with links to original posts."*
- **B2B Lead Enrichment**: *"Enrich linear.app, resend.com, and posthog.com with company summaries, best growth/marketing contacts, and verified work emails."*
- **E-Commerce & Reviews**: *"Mine recent 1–3 star Amazon US reviews on top portable espresso makers to quantify recurring hardware complaints."*
- **Finance & DeFi**: *"Compare current TVL, 30-day protocol fees, and top stablecoin pool yields across leading DeFi protocols."*

---

## Lightweight 2-Tool Design (Zero Context Bloat)

Instead of loading hundreds of static schemas into your LLM prompt prefix, `fetchanything-mcp` exposes just **2 dynamic tools** (zero npm runtime dependencies, Node.js `>= 18`):
1. **`fetchanything_discover` (Free)** — Searches all 70+ platforms on demand and returns matching `api` identifiers, strict JSON `input_schema` definitions, and exact USD per-call prices.
2. **`fetchanything_execute` (Metered)** — Executes confirmed calls with automatic `Idempotency-Key` protection (explicit upstream errors are billed at `$0`).

---

## Inspect, Audit & Test Online (Security & Supply-Chain Transparency)

- **Zero Runtime Dependencies**: [`package.json`](./package.json) declares **0 npm runtime dependencies**—the entire server is a single auditable ES module ([`bin/fetchanything-mcp.mjs`](./bin/fetchanything-mcp.mjs)) running on built-in Node.js `>= 18` APIs.
- **Sigstore Build Provenance**: Published from GitHub Actions ([`.github/workflows/publish-npm.yml`](./.github/workflows/publish-npm.yml)) with `npm publish --provenance` OIDC attestation linking the npm tarball directly to this repository commit.
- **Scoped Local Token Only**: Credentials live exclusively in `~/.fetchanything/token.env` (`chmod 600`, revocable anytime at [fetchanything.dev/account?tab=keys](https://fetchanything.dev/account?tab=keys)); open-source terminal setup script is auditable at [`fetchanything/skills/setup.sh`](https://github.com/fetchanything/skills/blob/main/setup.sh).
- **Glama Directory & Online Inspector**: Browse dynamic tool schemas (`fetchanything_discover` and `fetchanything_execute`), quality/security ratings, and test interactively on [Glama MCP Directory](https://glama.ai/mcp/servers/fetchanything/fetchanything-mcp) & [Glama MCP Inspector](https://glama.ai/mcp/inspector).

---

## License

MIT © [FetchAnything](https://fetchanything.dev)
