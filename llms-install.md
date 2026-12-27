# Installing `fetchanything-mcp` in Cline

`fetchanything-mcp` is a zero-dependency Node.js (`>= 18`) stdio MCP server that requires **no build step, no local clone, and no upfront API key configuration**.

## Recommended Configuration (`cline_mcp_settings.json`)

Add the following entry under `"mcpServers"` in Cline's `cline_mcp_settings.json`:

```json
{
  "mcpServers": {
    "fetchanything": {
      "command": "npx",
      "args": ["-y", "fetchanything-mcp"],
      "disabled": false,
      "autoApprove": ["fetchanything_discover"]
    }
  }
}
```

## Authentication (Zero-Config On First Use)

- **No environment variable is required at install time.** Do **not** prompt the user for an API key during installation unless they already have one (`fa_...`).
- On the first tool call (or by running `npx -y fetchanything-mcp@latest setup`), `fetchanything-mcp` automatically issues a 1-click browser Google sign-in link (`https://fetchanything.dev/connect?code=...`, includes `$1.00` free welcome credit with no credit card required) and writes `FETCHANYTHING_TOKEN` to `~/.fetchanything/token.env` (`chmod 600`).
- Optional environment variables (only if requested by the user):
  - `FETCHANYTHING_TOKEN`: Explicit `fa_...` API key (overrides `~/.fetchanything/token.env`).
  - `FETCHANYTHING_AUTO_APPROVE_USD`: Optional per-call USD threshold for unattended execution.

## Verification

After adding the configuration to `cline_mcp_settings.json`:
1. Confirm the server connects and exposes two tools: `fetchanything_discover` and `fetchanything_execute`.
2. Call `fetchanything_discover` with `{"query": "search recent Reddit posts"}` (`$0.00`, free discovery) to verify live connectivity.
