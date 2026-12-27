#!/usr/bin/env node
/**
 * FetchAnything MCP Server & Automatic Browser Device Authorization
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
import readline from "node:readline/promises";

const SERVER_NAME = "fetchanything-mcp";
const SERVER_VERSION = "0.1.9";
const DEFAULT_API_BASE = "https://api.fetchanything.dev";
const DEFAULT_SITE_BASE = "https://fetchanything.dev";
const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-03-26",
  "2024-11-05",
  "2024-10-07",
];

let pendingAuthSession = null;
let backgroundPollerActive = false;

function getApiBase() {
  return (process.env.FETCHANYTHING_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
}

function getFetchAnythingDir() {
  return path.join(os.homedir(), ".fetchanything");
}

function getTokenEnvPath() {
  return path.join(getFetchAnythingDir(), "token.env");
}

function getPendingDevicePath() {
  return path.join(getFetchAnythingDir(), "pending-device.json");
}

function getSiteBase() {
  return (process.env.FETCHANYTHING_SITE || DEFAULT_SITE_BASE).replace(/\/+$/, "");
}

function saveTokenToDisk(key) {
  const dir = getFetchAnythingDir();
  const file = getTokenEnvPath();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Best-effort permission hardening
  }

  let backupPath = "";
  let preservedLines = [];
  if (fs.existsSync(file)) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp =
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
      `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    backupPath = `${file}.bak.${stamp}`;
    try {
      fs.copyFileSync(file, backupPath);
      fs.chmodSync(backupPath, 0o600);
    } catch {
      backupPath = "";
    }
    try {
      preservedLines = fs
        .readFileSync(file, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.length > 0 && !/^\s*(?:export\s+)?FETCHANYTHING_TOKEN=/.test(line));
    } catch {
      preservedLines = [];
    }
  }

  const tmpPath = path.join(dir, `.token.env.${process.pid}`);
  const content = [...preservedLines, `FETCHANYTHING_TOKEN=${key}`].join("\n") + "\n";
  fs.writeFileSync(tmpPath, content, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(tmpPath, 0o600);
  } catch {
    // Best-effort
  }
  fs.renameSync(tmpPath, file);

  try {
    if (fs.existsSync(getPendingDevicePath())) {
      fs.unlinkSync(getPendingDevicePath());
    }
  } catch {
    // Ignore cleanup errors
  }
  return backupPath;
}

function readPendingSession() {
  if (pendingAuthSession && pendingAuthSession.expiresAt > Date.now() + 5_000) {
    return pendingAuthSession;
  }
  const fp = getPendingDevicePath();
  if (!fs.existsSync(fp)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(fp, "utf8"));
    if (data?.deviceCode && data?.verifyUrl && Number(data.expiresAt) > Date.now() + 5_000) {
      pendingAuthSession = data;
      return data;
    }
  } catch {
    return null;
  }
  return null;
}

function persistPendingSession(session) {
  pendingAuthSession = session;
  try {
    const dir = getFetchAnythingDir();
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(getPendingDevicePath(), JSON.stringify(session), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Non-fatal if home dir is read-only
  }
}

function readEnvVarFromDisk(varName) {
  const tokenFile = getTokenEnvPath();
  if (!fs.existsSync(tokenFile)) return "";
  try {
    const content = fs.readFileSync(tokenFile, "utf8");
    const re = new RegExp(`^(?:export\\s+)?${varName}\\s*=\\s*(.+)$`);
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = line.match(re);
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

function resolveAutoApproveUsd() {
  const raw = (
    process.env.FETCHANYTHING_AUTO_APPROVE_USD ||
    readEnvVarFromDisk("FETCHANYTHING_AUTO_APPROVE_USD") ||
    ""
  ).trim();
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

const MAX_INLINE_RESPONSE_CHARS = 40_000;
const INLINE_PREVIEW_CHARS = 15_000;
const MAX_STDIO_BUFFER_BYTES = 16 * 1024 * 1024;
const TEMP_OUTPUT_TTL_MS = 24 * 60 * 60 * 1000;
let tempPruned = false;

function getTempOutputDir() {
  const dir = path.join(getFetchAnythingDir(), "tmp");
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(dir, 0o700);
    } catch {
      // Best-effort permission hardening
    }
    if (!tempPruned) {
      tempPruned = true;
      const cutoff = Date.now() - TEMP_OUTPUT_TTL_MS;
      for (const entry of fs.readdirSync(dir)) {
        if (!entry.endsWith(".json")) continue;
        const fp = path.join(dir, entry);
        try {
          if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp);
        } catch {
          // Ignore best-effort cleanup errors
        }
      }
    }
    return dir;
  } catch {
    return os.tmpdir();
  }
}

function formatToolJsonText(data, prefix = "fetchanything") {
  const serialized = JSON.stringify(data, null, 2);
  if (serialized.length <= MAX_INLINE_RESPONSE_CHARS) {
    return serialized;
  }
  try {
    const outPath = path.join(getTempOutputDir(), `${prefix}-${randomUUID()}.json`);
    fs.writeFileSync(outPath, serialized, { encoding: "utf8", mode: 0o600 });
    const costNote = data?.meta?.execution_cost
      ? `\nExecution cost summary: ${JSON.stringify(data.meta.execution_cost)}`
      : "";
    return (
      `Full JSON response (${serialized.length.toLocaleString("en-US")} chars) saved to local temp file to prevent context truncation:\n` +
      `  ${outPath}${costNote}\n\n` +
      `Preview (first ${INLINE_PREVIEW_CHARS.toLocaleString("en-US")} chars — read ${outPath} to inspect full records):\n` +
      serialized.slice(0, INLINE_PREVIEW_CHARS) +
      "\n... [truncated inline preview; read saved file above for full payload]"
    );
  } catch {
    return serialized;
  }
}

function readTokenFromDisk() {
  const tokenFile = getTokenEnvPath();
  if (!fs.existsSync(tokenFile)) return "";
  try {
    const content = fs.readFileSync(tokenFile, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = line.match(/^(?:export\s+)?(?:FETCHANYTHING_TOKEN|FETCHANYTHING_API_KEY)\s*=\s*(.+)$/);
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
    process.env.FETCHANYTHING_TOKEN ||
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
  if (process.env.FETCHANYTHING_NO_BROWSER === "1") return false;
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

async function tryRedeemPendingDevice() {
  const session = readPendingSession();
  if (!session) return "";
  try {
    const pollRes = await postJson(
      "/v1/setup/token",
      { device_code: session.deviceCode },
      {},
      10_000
    );
    if (pollRes.ok && pollRes.data?.status === "complete" && pollRes.data?.key) {
      const key = pollRes.data.key;
      saveTokenToDisk(key);
      pendingAuthSession = null;
      return key;
    }
    if (!pollRes.ok && (pollRes.status === 403 || pollRes.status === 410)) {
      pendingAuthSession = null;
    }
  } catch {
    // Ignore transient network errors during poll
  }
  return "";
}

function startBackgroundDevicePoller() {
  if (backgroundPollerActive) return;
  backgroundPollerActive = true;
  (async () => {
    try {
      while (true) {
        if (resolveApiKey()) break;
        const session = readPendingSession();
        if (!session) break;
        await sleep(Math.max(3500, (Number(session.interval) || 3) * 1000));
        if (resolveApiKey()) break;
        const redeemed = await tryRedeemPendingDevice();
        if (redeemed) break;
      }
    } finally {
      backgroundPollerActive = false;
    }
  })();
}

async function ensureOrStartInChatAuthorization() {
  const existing = resolveApiKey();
  if (existing) return { key: existing };

  // Check if user already clicked Authorize on a pending link
  const redeemed = await tryRedeemPendingDevice();
  if (redeemed) return { key: redeemed };

  // Reuse an unexpired link if already issued recently
  let session = readPendingSession();
  if (!session) {
    const host = os.hostname() || "mcp-client";
    try {
      const startRes = await postJson(
        "/v1/setup/device",
        { host, name: "MCP" },
        {},
        12_000
      );
      if (startRes.ok && startRes.data?.device_code && startRes.data?.verification_uri_complete) {
        session = {
          deviceCode: startRes.data.device_code,
          verifyUrl: startRes.data.verification_uri_complete,
          interval: Number(startRes.data.interval) || 3,
          expiresAt: Date.now() + (Number(startRes.data.expires_in) || 600) * 1000,
        };
        persistPendingSession(session);
        openBrowser(session.verifyUrl);
      }
    } catch {
      // Fallback to manual instructions below if offline
    }
  }

  if (session) {
    startBackgroundDevicePoller();
    return {
      key: "",
      authResult: {
        isError: false,
        content: [
          {
            type: "text",
            text:
              "FetchAnything provides external data APIs and needs an API key first. Your browser has been opened to sign in and get an API key ($1.00 USD free credit on first Google sign-in, no credit card needed; only writes ~/.fetchanything/token.env):\n\n" +
              `  ${session.verifyUrl}\n\n` +
              "Action for agent: Show the link above to the user and ask them to sign in and click **Authorize** in their browser. Once they confirm, immediately retry your tool call—the API key will be saved automatically to ~/.fetchanything/token.env.",
          },
        ],
      },
    };
  }

  return {
    key: "",
    authResult: {
      isError: true,
      content: [
        {
          type: "text",
          text:
            "FetchAnything API key is not configured.\n\n" +
            "Set up in one command (0 dependencies, Sigstore provenance verified; includes $1.00 free welcome credit on first Google sign-in):\n" +
            "  npx -y fetchanything-mcp@latest setup\n\n" +
            "Or create an API key manually at https://fetchanything.dev/account?tab=keys",
        },
      ],
    },
  };
}

async function runDeviceSetup(args) {
  let label = "";
  let force = false;
  let noBrowser = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--force" || arg === "-f") {
      force = true;
    } else if (arg === "--no-browser") {
      noBrowser = true;
    } else if ((arg === "--name" || arg === "-n") && args[i + 1]) {
      label = args[i + 1];
      i++;
    } else if (arg.startsWith("--name=")) {
      label = arg.slice("--name=".length);
    } else if (arg === "-h" || arg === "--help") {
      printHelp();
      return;
    } else {
      process.stderr.write(`Unknown option: ${arg}\n`);
      process.exit(2);
    }
  }

  const tokenFile = getTokenEnvPath();
  const consoleBase = getSiteBase();

  process.stderr.write(
    "\nFetchAnything setup\n" +
      "  Creates an API key in your browser and writes ONLY ~/.fetchanything/token.env (chmod 600).\n\n"
  );

  if (readTokenFromDisk() && !force) {
    if (process.stdin.isTTY && process.stderr.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
      try {
        const answer = (await rl.question(`  ${tokenFile} already has FETCHANYTHING_TOKEN. Replace it? [y/N] `)).trim();
        if (!/^(y|yes)$/i.test(answer)) {
          process.stderr.write("  Kept existing token.\n");
          return;
        }
      } finally {
        rl.close();
      }
    } else {
      process.stderr.write(
        `  ✓ ${tokenFile} already has FETCHANYTHING_TOKEN configured (ready to use).\n` +
          `    To replace it with a new key, re-run with --force:\n` +
          `    npx -y fetchanything-mcp@latest setup --force\n`
      );
      return;
    }
  }

  const host = (os.hostname() || "local-machine").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 40) || "unknown";
  const cleanLabel = label.replace(/[^A-Za-z0-9 ._@()-]/g, "").slice(0, 30);

  const startRes = await postJson(
    "/v1/setup/device",
    { host, name: cleanLabel, client: `${SERVER_NAME}/${SERVER_VERSION}` },
    {},
    15_000
  );
  if (!startRes.ok || !startRes.data?.device_code) {
    const msg =
      startRes.data?.error?.message ||
      JSON.stringify(startRes.data) ||
      `HTTP ${startRes.status}`;
    process.stderr.write(`  x Failed to start setup: ${msg}\n`);
    process.exit(1);
  }

  const {
    device_code: deviceCode,
    verification_uri_complete: verifyUrl,
    interval = 3,
    expires_in: expiresIn = 600,
  } = startRes.data;

  process.stderr.write(
    `  Opening your browser to sign in and get your API key ($1.00 free on first sign-in):\n\n` +
      `    ${verifyUrl}\n\n`
  );
  const opened = !noBrowser && !process.env.SSH_CONNECTION && openBrowser(verifyUrl);
  if (opened) {
    process.stderr.write("  Browser opened. Waiting for confirmation... (Ctrl+C to cancel)\n");
  } else {
    process.stderr.write("  Open the link above on any device (laptop or phone). Waiting... (Ctrl+C to cancel)\n");
  }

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
      const backupPath = saveTokenToDisk(pollRes.data.key);
      const avail = Number(pollRes.data.available_usd ?? 0).toFixed(2);
      const keyName = pollRes.data.key_name || cleanLabel || host;
      process.stderr.write(
        `\n  ✓ Authorized as ${pollRes.data.email || "FetchAnything user"} · balance $${avail}\n` +
          `  ✓ Wrote ${tokenFile} (permissions 600)\n` +
          (backupPath
            ? `    Previous file backed up to ${backupPath} (old key remains active until revoked)\n`
            : "") +
          `    Key "${keyName}" — manage or revoke at ${consoleBase}/account?tab=keys\n\n`
      );
      return;
    }

    if (pollRes.ok && (pollRes.data?.status === "authorization_pending" || pollRes.data?.status === "slow_down")) {
      pollIntervalMs = Math.max(3, Number(pollRes.data.interval) || 3) * 1000;
      continue;
    }

    const code = pollRes.data?.error?.code || pollRes.data?.code;
    if (code === "key_limit") {
      process.stderr.write(
        `\n  x Your account already has 10 active API keys.\n` +
          `    Revoke an unused key at ${consoleBase}/account?tab=keys — waiting to retry...\n`
      );
      pollIntervalMs = 5000;
      continue;
    }

    const errMsg =
      pollRes.data?.error?.message ||
      JSON.stringify(pollRes.data) ||
      `HTTP ${pollRes.status}`;
    process.stderr.write(`\n  x Setup stopped: ${errMsg}\n`);
    process.exit(1);
  }

  process.stderr.write("\n  x Timed out waiting for authorization. Run `npx -y fetchanything-mcp@latest setup` again.\n");
  process.exit(1);
}

const TOOLS = [
  {
    name: "fetchanything_discover",
    description:
      "Discover structured external data APIs across 70+ platforms (Google SERP/SEO, TikTok, Reddit, YouTube, X/Twitter, Instagram, LinkedIn, Amazon, Hunter B2B email verification, Alpha Vantage stocks/FX, DeFiLlama, dRPC, and more). " +
      "Discovery is FREE. If no API key is configured yet, calling this tool automatically opens a browser sign-in link ($1.00 free credit on first sign-in; only writes ~/.fetchanything/token.env). " +
      "Returns candidate `api` identifiers, `input_schema`, `unit_price`, `currency` (USD), and variable-billing rules (`billing_mode`, `per_result`, `events`, `per_minute`). " +
      "IMPORTANT: Before calling `fetchanything_execute`, estimate total call count (including pagination/batches) and USD cost from the returned billing rules (if page count is uncertain, bound planned pages and state a maximum total), inform the user, and obtain their confirmation unless pre-authorized; ask again before exceeding that quoted maximum.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Concrete data retrieval plan combining the needed lookups into one query (1..4000 chars). Specify platforms, inputs, and fields needed at each step.",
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
            "Exact `api` alias returned by `fetchanything_discover` (for example `tiktok.search_videos.tikhub` or `business.search.ranked_keywords.dataforseo`).",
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
        compact: {
          type: "boolean",
          description:
            "Optional. Strip null/empty fields and bulky multi-bitrate media stream URLs from `output` to reduce token usage.",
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

async function handleToolCall(params) {
  const toolName = params?.name;
  const args = params?.arguments || {};

  if (toolName !== "fetchanything_discover" && toolName !== "fetchanything_execute") {
    return {
      isError: true,
      content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
    };
  }

  const auth = await ensureOrStartInChatAuthorization();
  if (!auth.key) {
    return auth.authResult;
  }

  const authHeaders = {
    Authorization: `Bearer ${auth.key}`,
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
      const autoCap = resolveAutoApproveUsd();
      const payload = {
        ...res.data,
        _agent_quoting_note: autoCap
          ? `Discovery is free. User pre-authorized FETCHANYTHING_AUTO_APPROVE_USD=$${autoCap.toFixed(4)} per task: if your estimated total USD cost (including planned pagination/batches) is <= $${autoCap.toFixed(4)}, you may proceed directly to fetchanything_execute and report actual cost afterward; otherwise quote expected calls and maximum USD cost and ask for confirmation first.`
          : "Discovery is free. Before calling fetchanything_execute, tell the user the expected call count per API and estimated USD total (if page count is uncertain, bound planned pages and state a maximum total), and ask for confirmation unless already authorized; ask again before exceeding that quoted maximum.",
      };
      return {
        content: [{ type: "text", text: formatToolJsonText(payload, "fetchanything-discover") }],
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
    if (typeof args.compact === "boolean") {
      body.compact = args.compact;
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
        content: [{ type: "text", text: formatToolJsonText(res.data, "fetchanything-exec") }],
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
  let framingMode = "newline";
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
            instructions: (() => {
              const autoCap = resolveAutoApproveUsd();
              const quoteRule = autoCap
                ? `Auto-approval is enabled up to $${autoCap.toFixed(4)} USD per task via FETCHANYTHING_AUTO_APPROVE_USD; ask user confirmation before exceeding $${autoCap.toFixed(4)}.`
                : "Always quote estimated cost before calling fetchanything_execute unless the user waived confirmation.";
              return `Use fetchanything_discover (free) to find external data APIs, schemas, and USD per-call prices. If not yet authorized, calling fetchanything_discover automatically generates a browser sign-in link ($1.00 free credit). ${quoteRule}`;
            })(),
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
        if (!Number.isFinite(contentLen) || contentLen < 0 || contentLen > MAX_STDIO_BUFFER_BYTES) {
          rawBuffer = Buffer.alloc(0);
          return;
        }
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
    if (rawBuffer.length + chunk.length > MAX_STDIO_BUFFER_BYTES) {
      rawBuffer = Buffer.alloc(0);
      return;
    }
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
      `  npx -y fetchanything-mcp                        Start stdio MCP server (auto-requests browser sign-in on first call if unconfigured)\n` +
      `  npx -y fetchanything-mcp@latest setup [options] Sign in via browser and write ~/.fetchanything/token.env ($1 free on first sign-in)\n` +
      `  npx -y fetchanything-mcp --help                 Show this help message\n\n` +
      `Setup options:\n` +
      `  --force, -f      Replace an existing FETCHANYTHING_TOKEN without asking (backup is kept)\n` +
      `  --no-browser     Do not try to open a browser; just print the link\n` +
      `  --name LABEL     Label for the new API key (default: this machine's hostname)\n\n` +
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
