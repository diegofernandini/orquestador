import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

function jsonResult(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(err) {
  return {
    content: [{ type: "text", text: JSON.stringify({ ok: false, error: err?.message || String(err) }, null, 2) }],
    isError: true,
  };
}

/**
 * Register core orchestrator tools on an McpServer.
 * Handlers come from getMcpHandlers() in server.js (dependency injection, no circular import).
 */
export function registerOrchestratorTools(server, handlers) {
  server.registerTool(
    "run_pipeline",
    {
      title: "Run pipeline",
      description:
        "Run an orchestrator pipeline and return step texts + extracted files to the calling agent. Does NOT write into the Orquestador vault (proyectos/, blackboard, penpot_exports/). Apply files[] in the caller's workspace.",
      inputSchema: {
        goal: z.string().describe("Goal / task for the pipeline"),
        projectName: z.string().optional().describe("Logical project name for generated file paths"),
        pipelineType: z
          .enum(["codigo-secuencial", "product-designer-hybrid"])
          .optional()
          .describe("Pipeline to run: 'codigo-secuencial' for software development & coding (default), or 'product-designer-hybrid' for UX/UI design, wireframing & Penpot generation"),
        fromStep: z.number().int().min(0).optional().describe("Resume from step index"),
        arqModel: z.string().optional().describe("Optional override model for architecture step"),
      },
    },
    async (args) => {
      try {
        const result = await handlers.run_pipeline(args);
        return jsonResult(result);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_pipeline_state",
    {
      title: "Get pipeline state",
      description: "Read current pipeline lock and blackboard progress.",
      inputSchema: {},
    },
    async () => {
      try {
        return jsonResult(handlers.get_pipeline_state());
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "reset_pipeline_lock",
    {
      title: "Reset pipeline lock",
      description: "Clear a hung pipeline lock and abort any in-flight run.",
      inputSchema: {},
    },
    async () => {
      try {
        return jsonResult(handlers.reset_pipeline_lock());
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_blackboard",
    {
      title: "Get blackboard",
      description: "Read Current_Task.md from the orchestrator blackboard (read-only).",
      inputSchema: {},
    },
    async () => {
      try {
        return jsonResult(handlers.get_blackboard());
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "chat_agent",
    {
      title: "Chat with agent",
      description:
        "Single-agent chat. Returns text only; does not write the blackboard.",
      inputSchema: {
        userInput: z.string().describe("User message / goal"),
        role: z
          .enum([
            "orquestador",
            "arquitectura",
            "implementacion",
            "review",
            "planner",
            "research",
            "strategy",
            "content",
            "technical",
            "ux_architecture",
            "design_system",
            "accessibility",
            "penpot_generator",
            "critique",
            "react_agent",
          ])
          .optional()
          .describe("Agent role"),
        model: z.string().optional().describe("Ollama model override"),
      },
    },
    async (args) => {
      try {
        return jsonResult(await handlers.chat_agent(args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "search_memory",
    {
      title: "Search memory",
      description: "Search the shared orchestrator knowledge / memory store.",
      inputSchema: {
        query: z.string().describe("Search query"),
        limit: z.number().int().min(1).max(50).optional(),
        type: z.enum(["organizational", "project", "session", "personal"]).optional(),
        projectName: z.string().optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(handlers.search_memory(args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "add_memory",
    {
      title: "Add memory",
      description: "Add an entry to the shared knowledge DB (intentional shared memory, not project files).",
      inputSchema: {
        content: z.string().describe("Memory content"),
        title: z.string().optional(),
        type: z.enum(["organizational", "project", "session", "personal"]).optional(),
        projectName: z.string().optional(),
        source: z.string().optional(),
        tags: z.array(z.string()).optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(handlers.add_memory(args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );
}

export function createOrchestratorMcpServer(handlers) {
  const server = new McpServer({
    name: "orquestador",
    version: "1.0.0",
  });
  registerOrchestratorTools(server, handlers);
  return server;
}
