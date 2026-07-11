import dotenv from "dotenv";

// Quick smoke test — set PENPOT_MCP_URL here if not using .env
process.env.PENPOT_MCP_URL = process.env.PENPOT_MCP_URL || "https://design.penpot.app/mcp/stream?userToken=eyJhbGciOiJBMjU2S1ciLCJlbmMiOiJBMjU2R0NNIn0.900yHueeRQFGJOeN2LR2iwqUDGLZ9dqu3Q0Ot4Hb8TD9PNHaJPZPLQ.kPFs2Xqq3UqeDVWx.Wur8TkscsoNkxUovQ8S1428YHqzAzwVEw7csg_AzllH6t7ZpIa39NFJ-pe-0XOU3YOsHFE0FdyXkfOzUeEYkagf2tpZyydbP6UX7bBkkPUaZFsErfllmXuOO0EbobwAJH3hFE6jlcsJskVtHc4WM77Z3CKKhTYHoCH7qYrAe9skDfBRsG4kNxbEIQ4bCMVRUls1TjHJwqZwu.HPaaXujY-NyaOQG_xU15Fg";

async function run() {
  try {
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
