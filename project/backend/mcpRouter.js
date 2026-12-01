import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadConfig() {
  const cfgPath = path.join(__dirname, "mcp_servers.json");
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
    const interpolate = (value) => {
      if (typeof value === "string") {
        return value.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => process.env[name] || "");
      }
      if (Array.isArray(value)) return value.map(interpolate);
      if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, interpolate(item)]));
      }
      return value;
    };
    const config = interpolate(parsed);
    // parse args strings into arrays if needed
    for (const k of Object.keys(config.mcpServers || {})) {
      const s = config.mcpServers[k];
      if (s && typeof s.args === "string") {
        try { s.args = JSON.parse(s.args); } catch { s.args = []; }
      }
    }
    return config;
  } catch (e) {
    console.error("mcpRouter: failed to load config", e.message);
    return { mcpServers: {} };
  }
}

function buildMcpRequestBody(url, body) {
  if (url.includes("/mcp/stream") && body && !body.jsonrpc) {
    return {
      jsonrpc: "2.0",
      id: 1,
      method: body.method || "invoke",
      params: body.params || body,
    };
  }
  return body;
}

async function httpPost(url, body, timeout = 30000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const requestBody = buildMcpRequestBody(url, body);
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
    clearTimeout(id);
    const text = await res.text();
    return { ok: res.ok, status: res.status, body: text };
  } catch (e) {
    clearTimeout(id);
    throw e;
  }
}

function spawnCli(command, args = [], timeout = 60000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    proc.stdout.on("data", (d) => (out += d.toString()));
    proc.stderr.on("data", (d) => (err += d.toString()));
    const to = setTimeout(() => {
      proc.kill();
      reject(new Error("MCP CLI timeout"));
    }, timeout);
    proc.on("close", (code) => {
      clearTimeout(to);
      if (code === 0) resolve({ ok: true, body: out });
      else reject(new Error(`MCP CLI failed code=${code} stderr=${err}`));
    });
    proc.on("error", (e) => {
      clearTimeout(to);
      reject(e);
    });
  });
}

export class McpRouter {
  constructor() {
    this.config = loadConfig();
  }

  getState() {
    return this.config.mcpServers || {};
  }

  async health(serverKey, opts = {}) {
    const server = this.config.mcpServers[serverKey];
    if (!server) throw new Error(`Unknown MCP server: ${serverKey}`);
    if (server.type !== "http") {
      return { reachable: true, initialized: false, message: "Health check only supports HTTP MCP servers" };
    }
    const url = server.url;
    try {
      const result = await httpPost(url, { jsonrpc: "2.0", id: 1, method: "_status", params: {} }, opts.timeout || 5000);
      let data;
      try { data = JSON.parse(result.body); } catch { data = null; }
      if (result.ok) {
        return { reachable: true, initialized: !data?.error, body: data };
      }
      const message = data?.error?.message || result.body;
      const initialized = !(message?.toString().includes("Server not initialized") || message?.toString().includes("Not initialized"));
      return { reachable: true, initialized, status: result.status, body: data || result.body, message };
    } catch (e) {
      return { reachable: false, initialized: false, error: e.message || String(e) };
    }
  }

  async call(serverKey, payload, opts = {}) {
    // retry policy: 2 retries (attempts = 3)
    const attempts = (opts.attempts || 3);
    let lastErr = null;
    const server = this.config.mcpServers[serverKey];
    if (!server) throw new Error(`Unknown MCP server: ${serverKey}`);
    
    // Special handling for penpot design_spec export (local operation)
    if (serverKey === "penpot" && payload.method === "design_spec") {
      try {
        if (payload.action === "export_spec") {
          const persist = opts.persist !== false;
          const specData = payload.data || payload;
          const timestamp = new Date().toISOString().replace(/[:.]/g, "-").split("Z")[0];
          const filename = `design_spec_${timestamp}.json`;

          // Ephemeral/MCP mode: return the spec to the caller without writing penpot_exports/
          if (!persist) {
            return {
              server: serverKey,
              result: {
                ok: true,
                message: "Design specification returned (not written to disk)",
                body: JSON.stringify({ success: true, file: filename, persist: false, data: specData }),
              },
            };
          }

          const filepath = path.join(__dirname, "../penpot_exports", filename);
          const dir = path.dirname(filepath);
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
          }
          fs.writeFileSync(filepath, JSON.stringify(specData, null, 2));

          return {
            server: serverKey,
            result: {
              ok: true,
              message: `Design specification exported to ${filename}`,
              filepath,
              body: JSON.stringify({ success: true, file: filename, path: filepath }),
            },
          };
        }
      } catch (e) {
        console.error("[mcpRouter] Failed to export design spec:", e.message);
        throw e;
      }
    }
    
    // Normal HTTP/CLI MCP calls
    for (let i = 0; i < attempts; i++) {
      try {
        if (server.type === "http") {
          const url = server.url;
          const result = await httpPost(url, payload, opts.timeout || 30000);
          if (!result.ok) throw new Error(`HTTP status ${result.status}: ${result.body}`);
          return { server: serverKey, result };
        }
        if (server.type === "cli") {
          // server.command may include the binary; server.args expected as array
          const cmd = server.command;
          const args = server.args || [];
          // if payload is provided, append as JSON arg
          const framedArgs = args.concat([JSON.stringify(payload)]);
          const result = await spawnCli(cmd, framedArgs, opts.timeout || 60000);
          return { server: serverKey, result };
        }
        throw new Error("Unsupported server type");
      } catch (e) {
        lastErr = e;
        // small backoff
        await new Promise((r) => setTimeout(r, 500 * (i + 1)));
      }
    }
    // escalate after retries
    const escalation = { server: serverKey, error: lastErr?.message || String(lastErr), payload };
    // Attempt to record escalation to a simple file for now
    try {
      const logPath = path.join(__dirname, "mcp_escalations.log");
      fs.appendFileSync(logPath, JSON.stringify({ time: new Date().toISOString(), escalation }) + "\n");
    } catch (e) {
      console.error("Failed to write escalation", e.message);
    }
    throw lastErr;
  }
}

export default new McpRouter();
