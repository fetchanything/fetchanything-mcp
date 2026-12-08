# fetchanything-mcp

[![npm version](https://img.shields.io/npm/v/fetchanything-mcp.svg)](https://www.npmjs.com/package/fetchanything-mcp)

[![fetchanything-mcp MCP server – quality and maintenance score on Glama](https://glama.ai/mcp/servers/fetchanything/fetchanything-mcp/badges/card.svg)](https://glama.ai/mcp/servers/fetchanything/fetchanything-mcp)

Official **Model Context Protocol (MCP)** server for [FetchAnything](https://fetchanything.dev) — giving AI agents (Claude Code, Cursor, Claude Desktop, Windsurf, Cline, Codex) unified capability discovery and metered pay-per-call execution across **70+ external data platforms** with a single API key.

- **Zero context bloat**: Exposes just 2 dynamic tools (`fetchanything_discover` and `fetchanything_execute`) instead of dumping hundreds of static schemas into your LLM context window.
- **Zero external dependencies**: Single lightweight Node.js (`>= 18`) script using built-in `fetch`.
- **Free discovery & transparent USD quotes**: Discovering candidate APIs, JSON schemas, and per-call USD prices is always free. Explicit upstream errors are never billed.
- **$1.00 free welcome credit**: First sign-in with Google adds **$1.00 USD** automatically (~hundreds of API calls depending on the endpoint; top-ups start at $1.00 with no monthly subscription).

---

## Supported Platforms & Data Categories

| Category | Representative Platforms & Upstream Providers | Typical Per-Call Rate |
| :--- | :--- | :--- |
| **Social & Creator Data** | TikTok, TikTok Shop, Reddit, YouTube, X / Twitter, Instagram, LinkedIn, Threads, Bluesky, Facebook, Pinterest (`TikHub`, `ScrapeCreators`, `SocialDataX`, `SocialiQ`) | `$0.001` – `$0.02` |
| **Search, SEO & GEO** | Google SERP, Google Maps, Google Trends, Keyword Gaps, Backlinks, AI Search Visibility (`DataForSEO`, `SerpApi`, `ScraperAPI`) | `$0.002` – `$0.05` |
| **E-Commerce & Reviews** | Amazon Products, Reviews, Keyword Search, ASIN Lookup (`Rainforest API`, `Apify`) | `$0.01` – `$0.03` |
| **B2B Lead & Email Enrichment** | Domain Decision-Makers, Email Finder, Email Verifier (`Hunter`) | `$0.01` – `$0.04` |
| **Finance, Blockchain & DeFi** | Equities / FX (`Alpha Vantage`), Protocol TVL & Yields (`DeFiLlama`), Multi-chain JSON-RPC (`dRPC`) | Free – `$0.005` |

Browse the live catalog and exact per-call pricing at **[fetchanything.dev/catalog](https://fetchanything.dev/catalog)** or copy-paste ready workflows at **[fetchanything.dev/tasks](https://fetchanything.dev/tasks)**.

---

## Quick Start (30 Seconds)

### Step 1: Authorize your machine (claims $1.00 free welcome credit)

Run **either** command in your terminal to open a one-time browser authorization link and write your API key to `~/.opentool/token.env`:

```bash
# Option A: Cross-platform via npx (macOS, Linux, Windows)
npx -y fetchanything-mcp setup

# Option B: Shell one-liner (macOS, Linux, WSL)
curl -fsSL https://fetchanything.dev/setup.sh | sh
```

Because `fetchanything-mcp` automatically reads `~/.opentool/token.env`, **you don't even have to paste secrets into your IDE config files**.

### Step 2: Connect your AI coding agent

#### Claude Code
```bash
claude mcp add fetchanything -- npx -y fetchanything-mcp
```
*(Tip: Claude Code and Codex users can alternatively paste the zero-install Skill URL directly: `https://api.fetchanything.dev/skills/query-api/en/SKILL.md`)*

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

If you prefer passing the API key explicitly via environment variables instead of `~/.opentool/token.env`:

```json
{
  "mcpServers": {
    "fetchanything": {
      "command": "npx",
      "args": ["-y", "fetchanything-mcp"],
      "env": {
        "OPENTOOL_TOKEN": "fa_your_api_key_here"
      }
    }
  }
}
```

---

## Exposed MCP Tools

### 1. `fetchanything_discover` (Free)
Searches the live FetchAnything capability catalog for a multi-step data plan and returns matching `api` aliases, JSON `input_schema` definitions, and exact `unit_price` / billing rules in USD.

- **Inputs**:
  - `query` *(string, required)*: Concrete retrieval plan specifying platforms, lookup inputs, and expected output fields.
  - `user_query` *(string, optional)*: Unmodified text of the user request that triggered discovery.

### 2. `fetchanything_execute` (Metered in USD)
Executes a discovered `api` alias with validated parameters matching its `input_schema`. Automatically attaches a UUID `Idempotency-Key` header so network inspection never causes duplicate billing.

- **Inputs**:
  - `api` *(string, required)*: Exact `api` identifier returned by `fetchanything_discover`.
  - `input` *(object, required)*: Parameters matching `input_schema`.
  - `dry_run` *(boolean, optional)*: Validate schema binding without calling upstream or charging balance.
  - `idempotency_key` *(string, optional)*: Custom idempotency token.
- **Returns**: Raw structured `output` from the upstream provider plus `meta.execution_cost` showing exact call count and USD billed.

---

## Example Prompts to Try

1. **Cross-platform brand sentiment (~$0.035 total)**:
   > *"Check what users on TikTok, Reddit, and YouTube praised and complained about CeraVe moisturizing cream over the past 30 days. Quote the estimated FetchAnything API cost before executing, then summarize top complaints with dated links."*
2. **Competitor Google US keyword gaps (~$0.18 total)**:
   > *"Compare linear.app against two direct competitors in US Google organic search to uncover non-branded keywords where competitors rank top 10 and Linear does not. Quote cost first."*
3. **B2B domain decision-maker & verified email enrichment (~$0.12 total)**:
   > *"Enrich resend.com and posthog.com with a company summary, best growth/marketing contact, and verified work email status."*

---

## Inspect & Test Online on Glama

You can inspect `fetchanything-mcp` on [Glama MCP Directory](https://glama.ai/mcp/servers/fetchanything/fetchanything-mcp) before installing it locally:
- Browse the server's dynamic tool schemas (`fetchanything_discover` and `fetchanything_execute`) and quality score.
- Test the server interactively online using [Glama MCP Inspector](https://glama.ai/mcp/inspector).

---

## License

MIT © [FetchAnything](https://fetchanything.dev)
