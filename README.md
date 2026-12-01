# 🤖 Orquestador — Autonomous Multi-Agent AI System

**Orquestador** is an advanced autonomous multi-agent platform designed for end-to-end software engineering, product design, system architecture, and UI prototyping. Powered by local LLMs via **Ollama** and fully integrated with the **Model Context Protocol (MCP)**, Orquestador enables seamless collaboration between specialized AI agents and external environments like Cursor, Claude Desktop, and Penpot.

---

## ✨ Key Features

### 🔄 Multi-Agent Pipelines
* **`codigo-secuencial` (Software Engineering Pipeline)**:
  * **Orquestador** (`llama3.1`): Requirements analysis & task decomposition.
  * **Arquitectura** (`qwen2.5:7b` / custom): System architecture & modular structure.
  * **Implementación** (`qwen2.5:32b`): Code generation & file synthesis.
  * **Review** (`llama3.1`): Code auditing, spec verification & quality assurance.
* **`product-designer-hybrid` (11-Stage Design Pipeline)**:
  * Comprehensive end-to-end product creation covering **Planner**, **Research**, **Product Strategy**, **Content**, **Technical Spec**, **UX Architecture**, **Design System**, **Accessibility**, **Penpot Generator**, **Critique**, and **React Agent**.

### 🔌 Model Context Protocol (MCP) Server
* **Dual Transport**:
  * **Streamable HTTP**: Local agents connect to `http://127.0.0.1:3001/mcp`.
  * **stdio Transport**: Local integration via [`project/backend/mcpStdio.js`](./project/backend/mcpStdio.js) for Cursor or Claude Desktop.
* **Core Tools Exposed**:
  * `run_pipeline`: Run software or design pipelines ephemerally (`persist: false`) returning generated code directly to the calling agent.
  * `get_pipeline_state`: Inspect active pipeline progress and lock states.
  * `reset_pipeline_lock`: Clear hung execution locks.
  * `get_blackboard`: Read shared blackboard task state.
  * `chat_agent`: Query individual specialized agents.
  * `search_memory` & `add_memory`: Access and update the long-term knowledge database.
* **Outbound MCP Router**: Connects to outbound MCP tools such as Penpot design export APIs.

### 🧠 Shared Knowledge & Memory System
* **Long-Term Memory DB**: Categorized memory store supporting `organizational`, `project`, `session`, and `personal` entries.
* **Blackboard Architecture**: Shared state file (`01_Blackboard/Current_Task.md`) updated dynamically as agents complete execution steps.

### 💻 Web UI & Developer Experience
* **React + Vite Dashboard**: Real-time SSE streaming agent output, interactive blackboard viewer, agent prompt controls, and memory manager.
* **App Runner**: Automatic detection and dev-server launcher for generated projects with embedded preview panel.

---

## 📁 Repository Structure

```
Orquestador test/
├── 01_Blackboard/          # Shared blackboard state (Current_Task.md)
├── 02_Agent_Memory/        # Prompt rules & guidelines per specialized agent
├── 03_Knowledge_Base/      # Reference documents and knowledge context
├── PENPOT_ARCHITECTURE.md  # Architecture specification for Penpot integration
├── PENPOT_USAGE_GUIDE.md   # Guide for design spec generation
├── orquestador.py          # Standalone Python CLI runner
└── project/
    ├── backend/            # Express backend (Ollama proxy, MCP server, Memory DB)
    │   ├── server.js       # Main server & route handlers
    │   ├── mcpServer.js    # MCP tool definitions & schema
    │   ├── mcpStdio.js     # stdio transport entry point for MCP
    │   ├── mcpRouter.js    # Outbound MCP router
    │   └── fileExtract.js  # Code block parser & file extraction logic
    └── frontend/           # React + Vite web dashboard UI
```

---

## ⚡ Quick Start

### 1. Prerequisites
* **Node.js**: `v18+`
* **Python**: `v3.10+` (optional, for CLI runner)
* **Ollama**: Installed and running locally on `http://localhost:11434`

#### Required Ollama Models
Pull the recommended models for optimal agent performance:
```bash
ollama pull llama3.1
ollama pull qwen2.5:7b
ollama pull qwen2.5:32b
ollama pull qwen3:14b
ollama pull gemma3:12b
```

---

### 2. Configure and launch backend & web UI

Copy `project/backend/.env.sample` to `project/backend/.env` and set a private
`JWT_SECRET` of at least 32 random characters. The backend defaults to `127.0.0.1:3001` and Ollama at
`http://localhost:11434`; MCP integrations are optional. Local `.env` files
are ignored by Git.
There are no default accounts: create the first administrator from the login
screen on first launch. Administrator passwords must be at least 12 characters.
The API binds only to loopback, allows the local frontend origins, and requires
administrator authentication for command execution, pipeline writes, and app
runner actions.

Install dependencies from the corresponding project folders:
```bash
cd project\backend
npm install
```

```bash
cd project\frontend
npm install
```

Start the backend and frontend in separate terminals:
```bash
cd project\backend
npm run dev
```

```bash
cd project\frontend
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the backend at
`http://127.0.0.1:3001`. To customize frontend settings, copy
`project/frontend/.env.example` to `project/frontend/.env.local`.

---

## 🔌 Connecting via MCP (Cursor / Claude Desktop)

To connect an external agent like Cursor or Claude Desktop to Orquestador, add the following to your `mcp.json` configuration:

```json
{
  "mcpServers": {
    "orquestador": {
      "command": "node",
      "args": [
        "<repository-path>/project/backend/mcpStdio.js"
      ]
    }
  }
}
```

Once connected, external agents can invoke `run_pipeline`, query agent rules via `chat_agent`, or manage memory entries natively.

---

## 🧪 Running Tests

### Backend Unit & Integration Tests
```bash
cd project\backend
npm test
```

### Frontend Tests
```bash
cd project\frontend
npm run test:run
```

---

## 🛠️ Configuration & Rules

Each agent's behavior and personality are defined in markdown rule files located in [`02_Agent_Memory/`](./02_Agent_Memory/):
* `OrquestadorRules.md`: Guidelines for requirement decomposition.
* `ArquitecturaRules.md`: Directives for software design patterns.
* `ImplementacionRules.md`: Instructions for clean code formatting with `### FILE:` headers.
* `ReviewRules.md`: Auditing checklist for safety, performance, and correctness.
* `Designer_*Rules.md`: UX/UI design guidelines and Penpot JSON specs.

---

## 📜 License

This repository currently has no declared license. Do not assume it is MIT-licensed.
