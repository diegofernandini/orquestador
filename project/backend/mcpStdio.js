#!/usr/bin/env node
/**
 * stdio MCP entry — for Cursor / Claude Desktop mcp.json
 *
 * Example:
 * {
 *   "mcpServers": {
 *     "orquestador": {
 *       "command": "node",
 *       "args": ["/absolute/path/to/project/backend/mcpStdio.js"]
 *     }
 *   }
 * }
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createOrchestratorMcpServer } from "./mcpServer.js";

// Import handlers after dotenv/config side effects in server.js.
// NODE_ENV=test prevents server.js from listening on port 3001.
process.env.NODE_ENV = process.env.NODE_ENV || "mcp-stdio";

const { getMcpHandlers } = await import("./server.js");
const server = createOrchestratorMcpServer(getMcpHandlers());
const transport = new StdioServerTransport();
await server.connect(transport);
