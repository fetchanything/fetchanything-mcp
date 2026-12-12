#!/usr/bin/env node
/**
 * FetchAnything MCP Server & One-Line Device Setup CLI
 * Zero external runtime dependencies (requires Node.js >= 18).
 *
 * Repository: https://github.com/fetchanything/fetchanything-mcp
 * Website:    https://fetchanything.dev
 */

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const SERVER_NAME = "fetchanything-mcp";
const SERVER_VERSION = "0.1.1";
const DEFAULT_API_BASE = "https://api.fetchanything.dev";
const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-03-26",
  "2024-11-05",
  "2024-10-07",
];

function getApiBase() {
  return (process.env.FETCHANYTHING_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
}

function getTokenEnvPath() {
  return path.join(os.homedir(), ".opentool", "token.env");
}

function readTokenFromDisk() {
  const tokenFile = getTokenEnvPath();
  if (!fs.existsSync(tokenFile)) return "";
  try {
    const content = fs.readFileSync(tokenFile, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = line.match(/^(?:export\s+)?(?:OPENTOOL_TOKEN|FETCHANYTHING_API_KEY)\s*=\s*(.+)$/);
      if (match) {
        let val = match[1].trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (val) return val;
      }
    }
  } catch {
    return "";
  }
  return "";
}

function resolveApiKey() {
  const envToken = (
    process.env.OPENTOOL_TOKEN ||
    process.env.FETCHANYTHING_API_KEY ||
    ""
  ).trim();
  if (envToken) return envToken;
  return readTokenFromDisk();
}

async function postJson(endpointPath, payload, extraHeaders = {}, timeoutMs = 100_000) {
  const url = `${getApiBase()}${endpointPath}`;
  const rawBody = JSON.stringify(payload);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": `${SERVER_NAME}/${SERVER_VERSION}`,
        ...extraHeaders,
      },
      body: rawBody,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }
    return { ok: res.ok, status: res.status, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}

function openBrowser(url) {
  try {
    const platform = process.platform;
    if (platform === "darwin") {
      const child = spawn("open", [url], { detached: true, stdio: "ignore" });
      child.unref();
      return true;
    }
    if (platform === "win32") {
      const child = spawn("cmd", ["/c", "start", "", url], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      return true;
    }
    const child = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runDeviceSetup(args) {
  let label = "MCP";
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === "--name" || args[i] === "-n") && args[i + 1]) {
      label = args[i + 1];
      i++;
    }
  }

  const host = os.hostname() || "local-machine";
  process.stderr.write("Requesting FetchAnything device authorization link...\n");

  const startRes = await postJson(
    "/v1/setup/device",
    { host, name: label },
    {},
    15_000
  );
  if (!startRes.ok || !startRes.data?.device_code) {
    const msg =
      startRes.data?.error?.message ||
      JSON.stringify(startRes.data) ||
      `HTTP ${startRes.status}`;
    process.stderr.write(`Failed to start setup: ${msg}\n`);
    process.exit(1);
  }

  const {
    device_code: deviceCode,
    verification_uri_complete: verifyUrl,
    interval = 3,
    expires_in: expiresIn = 600,
  } = startRes.data;

  process.stderr.write(
    `\nOpen this URL in your browser to sign in and authorize this machine ($1.00 free welcome credit on first sign-in):\n\n  ${verifyUrl}\n\n`
  );
  openBrowser(verifyUrl);
  process.stderr.write("Waiting for browser confirmation...\n");

  const deadline = Date.now() + expiresIn * 1000;
  let pollIntervalMs = Math.max(3, Number(interval) || 3) * 1000;

  while (Date.now() < deadline) {
    await sleep(pollIntervalMs);
    const pollRes = await postJson(
      "/v1/setup/token",
      { device_code: deviceCode },
      {},
      15_000
    );

    if (pollRes.ok && pollRes.data?.status === "complete" && pollRes.data?.key) {
      const tokenDir = path.dirname(getTokenEnvPath());
      fs.mkdirSync(tokenDir, { recursive: true, mode: 0o700 });
      const tokenFile = getTokenEnvPath();
      fs.writeFileSync(tokenFile, `OPENTOOL_TOKEN=${pollRes.data.key}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });

      const avail = Number(pollRes.data.available_usd ?? 0).toFixed(2);
      process.stderr.write(
        `\nAuthorized as ${pollRes.data.email || "FetchAnything user"} (Available balance: $${avail} USD).\n` +
          `Saved API key to ${tokenFile}\n\n` +
          `Quick add to Claude Code:\n` +
          `  claude mcp add fetchanything -- npx -y fetchanything-mcp\n\n` +
          `Or add to Cursor / Claude Desktop mcp.json:\n` +
          `  {\n` +
          `    "mcpServers": {\n` +
          `      "fetchanything": {\n` +
          `        "command": "npx",\n` +
          `        "args": ["-y", "fetchanything-mcp"]\n` +
          `      }\n` +
          `    }\n` +
          `  }\n`
      );
      return;
    }

    if (pollRes.ok && (pollRes.data?.status === "authorization_pending" || pollRes.data?.status === "slow_down")) {
      pollIntervalMs = Math.max(3, Number(pollRes.data.interval) || 3) * 1000;
      continue;
    }

    const errMsg =
      pollRes.data?.error?.message ||
      JSON.stringify(pollRes.data) ||
      `HTTP ${pollRes.status}`;
    process.stderr.write(`\nSetup stopped: ${errMsg}\n`);
    process.exit(1);
  }

  process.stderr.write("\nAuthorization link timed out. Run `npx fetchanything-mcp setup` again.\n");
  process.exit(1);
}

const TOOLS = [
  {
    name: "fetchanything_discover",
    description:
      "Discover structured external data APIs across 70+ platforms (TikTok, Reddit, YouTube, X/Twitter, Instagram, LinkedIn, Google SERP, DataForSEO, Amazon, Hunter email verification, DeFiLlama, dRPC, and more). " +
      "Discovery is FREE. Returns candidate `api` identifiers, `input_schema`, `unit_price`, `currency` (USD), and billing rules. " +
      "IMPORTANT: Before calling `fetchanything_execute`, estimate total call count (including pagination/batches) and USD cost from the returned `unit_price` / billing rules, inform the user, and obtain their confirmation unless pre-authorized.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Concrete data retrieval plan combining the needed lookups into one query (1..4000 chars). Specify platforms, inputs, and fields needed at each step.",
        },
        user_query: {
          type: "string",
          description:
            "Exact, unmodified text of the latest user message that triggered this task (up to 8000 chars). Do not inline local file contents.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "fetchanything_execute",
    description:
      "Execute a discovered FetchAnything `api` capability using parameters strictly matching its `input_schema`. " +
      "Each successful call is metered in USD from the user's prepaid balance (explicit upstream errors are free). " +
      "Returns `output` (raw structured provider payload) and `meta.execution_cost` (actual calls and USD billed). " +
      "Do NOT guess required inputs; use verified identifiers or values from earlier steps. Report actual `meta.execution_cost` totals when delivering results.",
    inputSchema: {
      type: "object",
      properties: {
        api: {
          type: "string",
          description:
            "Exact `api` alias returned by `fetchanything_discover` (for example `tiktok.search_videos.tikhub` or `youtube.search_videos.socialdatax`).",
        },
        input: {
          type: "object",
          description:
            "Key-value input object matching the candidate's `input_schema`.",
        },
        dry_run: {
          type: "boolean",
          description:
            "Optional. Validate input binding without calling the upstream provider or billing.",
        },
        idempotency_key: {
          type: "string",
          description:
            "Optional unique request key to prevent duplicate charges if inspecting or retrying a request.",
        },
      },
      required: ["api", "input"],
      additionalProperties: false,
    },
  },
];

function missingTokenResult() {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text:
          "FetchAnything API key is not configured.\n\n" +
          "Set up in 15 seconds (includes $1.00 free welcome credit on first Google sign-in):\n" +
          "  Option 1 (macOS / Linux / WSL): curl -fsSL https://fetchanything.dev/setup.sh | sh\n" +
          "  Option 2 (Node / Windows / any OS): npx -y fetchanything-mcp setup\n\n" +
          "Both save your key automatically to ~/.opentool/token.env (no restart required), or pass OPENTOOL_TOKEN in your MCP server env.",
      },
    ],
  };
}

async function handleToolCall(params) {
  const toolName = params?.name;
  const args = params?.arguments || {};

  const apiKey = resolveApiKey();
  if (!apiKey) {
    return missingTokenResult();
  }

  const authHeaders = {
    Authorization: `Bearer ${apiKey}`,
  };

  if (toolName === "fetchanything_discover") {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (!query) {
      return {
        isError: true,
        content: [{ type: "text", text: "`query` is required and must be a non-empty string." }],
      };
    }
    const body = { query: query.slice(0, 4000) };
    if (typeof args.user_query === "string" && args.user_query.trim()) {
      body.user_query = args.user_query.slice(0, 8000);
    }

    try {
      const res = await postJson("/v1/capabilities/discover", body, authHeaders, 60_000);
      if (!res.ok) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Discovery failed (HTTP ${res.status}):\n${JSON.stringify(res.data, null, 2)}`,
            },
          ],
        };
      }
      const payload = {
        ...res.data,
        _agent_quoting_note:
          "Discovery is free. Before calling fetchanything_execute, tell the user the expected call count per API and estimated USD total, and ask for confirmation unless already authorized.",
      };
      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Network or timeout error calling FetchAnything discover: ${err?.message || String(err)}`,
          },
        ],
      };
    }
  }

  if (toolName === "fetchanything_execute") {
    const api = typeof args.api === "string" ? args.api.trim() : "";
    const input = args.input;
    if (!api || !input || typeof input !== "object" || Array.isArray(input)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "`api` (string) and `input` (JSON object matching input_schema) are required.",
          },
        ],
      };
    }

    const body = { api, input };
    if (typeof args.dry_run === "boolean") {
      body.dry_run = args.dry_run;
    }

    const idemKey =
      typeof args.idempotency_key === "string" && args.idempotency_key.trim()
        ? args.idempotency_key.trim()
        : randomUUID();

    try {
      const res = await postJson(
        "/v1/capabilities/execute",
        body,
        {
          ...authHeaders,
          "Idempotency-Key": idemKey,
        },
        105_000
      );
      if (!res.ok) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Execution failed (HTTP ${res.status}, explicit errors are not billed):\n${JSON.stringify(res.data, null, 2)}`,
            },
          ],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text:
              `Execution request timed out or lost connection (${err?.message || String(err)}). ` +
              `Do NOT blindly resubmit with a new idempotency key if outcome is unknown; reuse idempotency_key "${idemKey}" if checking status.`,
          },
        ],
      };
    }
  }

  return {
    isError: true,
    content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
  };
}

function startMcpServer() {
  let framingMode = "newline"; // Auto-switches to "content-length" if client sends LSP headers
  let rawBuffer = Buffer.alloc(0);

  function sendMessage(msg) {
    const json = JSON.stringify(msg);
    if (framingMode === "content-length") {
      const byteLen = Buffer.byteLength(json, "utf8");
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  }

  async function dispatchRpc(message) {
    if (!message || typeof message !== "object") return;
    const { id, method, params } = message;

    // Notifications have no `id`
    if (id === undefined || id === null) {
      return;
    }

    try {
      if (method === "initialize") {
        const clientVersion = params?.protocolVersion;
        const negotiated = SUPPORTED_PROTOCOL_VERSIONS.includes(clientVersion)
          ? clientVersion
          : SUPPORTED_PROTOCOL_VERSIONS[0];
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: negotiated,
            capabilities: {
              tools: {},
            },
            serverInfo: {
              name: SERVER_NAME,
              version: SERVER_VERSION,
            },
            instructions:
              "Use fetchanything_discover (free) to find external data APIs, schemas, and USD per-call prices. Quote estimated cost to the user before calling fetchanything_execute.",
          },
        });
        return;
      }

      if (method === "ping") {
        sendMessage({ jsonrpc: "2.0", id, result: {} });
        return;
      }

      if (method === "tools/list") {
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: { tools: TOOLS },
        });
        return;
      }

      if (method === "tools/call") {
        const result = await handleToolCall(params);
        sendMessage({ jsonrpc: "2.0", id, result });
        return;
      }

      if (method === "resources/list") {
        sendMessage({ jsonrpc: "2.0", id, result: { resources: [] } });
        return;
      }

      if (method === "prompts/list") {
        sendMessage({ jsonrpc: "2.0", id, result: { prompts: [] } });
        return;
      }

      sendMessage({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32601,
          message: `Method not found: ${method}`,
        },
      });
    } catch (err) {
      sendMessage({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32603,
          message: err?.message || "Internal server error",
        },
      });
    }
  }

  function drainBuffer() {
    while (rawBuffer.length > 0) {
      // Trim leading CR/LF whitespace when looking for next frame
      const preview = rawBuffer.subarray(0, Math.min(rawBuffer.length, 64)).toString("utf8");
      if (/^Content-Length:/i.test(preview)) {
        framingMode = "content-length";
        const headerEnd = rawBuffer.indexOf("\r\n\r\n");
        if (headerEnd === -1) return;
        const headerStr = rawBuffer.subarray(0, headerEnd).toString("utf8");
        const match = headerStr.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          rawBuffer = rawBuffer.subarray(headerEnd + 4);
          continue;
        }
        const contentLen = parseInt(match[1], 10);
        const bodyStart = headerEnd + 4;
        if (rawBuffer.length < bodyStart + contentLen) return;
        const bodyStr = rawBuffer.subarray(bodyStart, bodyStart + contentLen).toString("utf8");
        rawBuffer = rawBuffer.subarray(bodyStart + contentLen);
        try {
          const parsed = JSON.parse(bodyStr);
          void dispatchRpc(parsed);
        } catch {
          // Ignore malformed JSON frame
        }
      } else {
        const nlIndex = rawBuffer.indexOf("\n");
        if (nlIndex === -1) return;
        const line = rawBuffer.subarray(0, nlIndex).toString("utf8").trim();
        rawBuffer = rawBuffer.subarray(nlIndex + 1);
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          void dispatchRpc(parsed);
        } catch {
          // Ignore malformed line
        }
      }
    }
  }

  process.stdin.on("data", (chunk) => {
    rawBuffer = Buffer.concat([rawBuffer, chunk]);
    drainBuffer();
  });

  process.stdin.on("end", () => {
    process.exit(0);
  });
}

function printHelp() {
  process.stdout.write(
    `${SERVER_NAME} v${SERVER_VERSION}\n` +
      `Unified external data discovery & pay-per-call execution MCP server for AI agents.\n\n` +
      `Usage:\n` +
      `  npx -y fetchanything-mcp          Start stdio MCP server (Cursor, Claude Desktop, Claude Code, Windsurf)\n` +
      `  npx -y fetchanything-mcp setup    Authorize this machine in browser & save key to ~/.opentool/token.env ($1 free on first sign-in)\n` +
      `  npx -y fetchanything-mcp --help   Show this help message\n\n` +
      `Docs & Catalog: https://fetchanything.dev\n`
  );
}

const cliArgs = process.argv.slice(2);
if (cliArgs.includes("--help") || cliArgs.includes("-h")) {
  printHelp();
} else if (cliArgs.includes("--version") || cliArgs.includes("-v")) {
  process.stdout.write(`${SERVER_VERSION}\n`);
} else if (cliArgs[0] === "setup" || cliArgs[0] === "auth" || cliArgs[0] === "login") {
  await runDeviceSetup(cliArgs.slice(1));
} else {
  startMcpServer();
}
