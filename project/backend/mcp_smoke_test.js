import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

async function run() {
  try {
    if (!process.env.PENPOT_MCP_URL) {
      throw new Error("Set PENPOT_MCP_URL in project/backend/.env before running this smoke test.");
    }
    const { default: mcpRouter } = await import("./mcpRouter.js");
    console.log("MCP state:", mcpRouter.getState());
    const result = await mcpRouter.call("penpot", { method: "ping" }, { attempts: 3 });
    console.log("MCP call result:", result);
  } catch (e) {
    console.error("MCP smoke test failed:", e?.message || e);
    process.exit(1);
  }
}

run();
