# 🤖 Orquestador — Autonomous Multi-Agent AI System

**Orquestador** is an advanced autonomous multi-agent platform designed for end-to-end software engineering, product design, system architecture, and UI prototyping. Powered by local LLMs via **Ollama** and fully integrated with the **Model Context Protocol (MCP)**, Orquestador enables seamless collaboration between specialized AI agents and external environments like Cursor, Claude Desktop, and Penpot.

---

## ✨ Key Features

### 🔄 Multi-Agent Pipelines
* **`codigo-secuencial` (Software Engineering Pipeline)**:
  * **Orquestador** (`llama3.1`): Requirements analysis & task decomposition.
  * **Arquitectura** (`qwen2.5:7b`): System architecture & modular structure.
  * **Implementación** (`qwen2.5:32b`): Code generation & file synthesis.
  * **Review** (`llama3.1`): Code auditing, spec verification & quality assurance.
* **`product-designer-hybrid` (11-Stage Design Pipeline)**:
  * Product creation through **Planner**, **Research**, **Product Strategy**, **Content**, **Technical Spec**, **UX Architecture**, **Design System**, **Accessibility**, **Penpot Generator**, **Critique**, and **React Agent**.

### 🔌 Model Context Protocol (MCP) Server
* **Dual Transport**:
  * **Streamable HTTP**: Connect local MCP clients to `http://127.0.0.1:3001/mcp`.
  * **stdio Transport**: Local integration via [`project/backend/mcpStdio.js`](./project/backend/mcpStdio.js) for Cursor or Claude Desktop.
* **Core Tools Exposed**:
  * `run_pipeline`: Run a software or design pipeline and return generated files to the calling client without writing them into the Orquestador workspace.
  * `get_pipeline_state`, `reset_pipeline_lock`, and `get_blackboard`: Inspect pipeline progress and blackboard state, or clear a stuck lock.
  * `chat_agent`: Query an individual specialized agent.
  * `search_memory` and `add_memory`: Search and update shared memory.
* **Outbound MCP Router**: Optional connections to external MCP tools, including design export integrations such as Penpot.

### 🧠 Shared Knowledge & Memory System
* **Long-Term Memory DB**: Categorized memory store supporting `organizational`, `project`, `session`, and `personal` entries.
* **Knowledge archive**: Loads Markdown and text files from `PoC Knowledge System/` as shared-memory entries.
* **Blackboard Architecture**: Shared state file (`01_Blackboard/Current_Task.md`) updated dynamically as agents complete execution steps.

### 💻 Web UI & Developer Experience
* **React + Vite Dashboard**: Real-time SSE streaming agent output, interactive blackboard viewer, agent prompt controls, and memory manager.
* **App Runner**: Automatic detection and dev-server launcher for generated projects with embedded preview panel.

---

## 📁 Repository Structure

```
.
├── 01_Blackboard/          # Shared task state
├── 02_Agent_Memory/        # Agent rules and prompts
├── 03_Knowledge_Base/      # Reference material
├── PoC Knowledge System/   # Markdown/text knowledge loaded into memory
├── project/
│   ├── backend/            # Express API, authentication, Ollama and MCP
│   │   ├── auth.js
│   │   ├── config.js
│   │   ├── mcpServer.js
│   │   ├── mcpStdio.js
│   │   ├── mcpRouter.js
│   │   └── server.js
│   └── frontend/           # React + Vite dashboard
├── proyectos/              # Generated applications
├── tests/                  # Python tests
├── orquestador.py          # Standalone Python CLI runner
├── PENPOT_ARCHITECTURE.md  # Penpot integration architecture
└── PENPOT_USAGE_GUIDE.md   # Design generation guide
```

---

## ⚡ Quick Start

### 1. Prerequisites
* **Node.js**: `v18+`
* **Python**: `v3.10+` (optional, for CLI runner)
* **Ollama**: Installed and running locally at `http://localhost:11434`

#### Ollama models
The default agents use these model names. Pull the models for the pipeline you
intend to run; larger models require more memory and disk space.

* **Software pipeline**: `llama3.1`, `qwen2.5:7b`, `qwen2.5:32b`
* **Design pipeline**: `qwen3:14b`, `qwen3:32b`, `qwen3:30b`, `gemma3:12b`, `deepseek`

For example:
```bash
ollama pull llama3.1
ollama pull qwen2.5:7b
ollama pull qwen2.5:32b
```

---

### 2. Configure the backend

Copy `project/backend/.env.sample` to `project/backend/.env` and set a private
`JWT_SECRET` of at least 32 characters. Generate one with:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Paste the generated value into `JWT_SECRET` in `.env`. Never commit or share
this file. The backend defaults to `127.0.0.1:3001` and Ollama at
`http://localhost:11434`; optional MCP integrations can be left unconfigured.
The frontend origins are configured with `FRONTEND_ORIGINS`.

There are no default accounts. On first launch, create the administrator in the
login screen; passwords must be at least 12 characters. The API only binds to
loopback. Administrator authentication is required for command execution,
pipeline writes, and app-runner controls. The executor restricts commands and
project paths.

### 3. Install dependencies

```bash
cd project/backend
npm install
```

```bash
cd project/frontend
npm install
```

### 4. Start both development servers

Run each server in a separate terminal:

```bash
cd project/backend
npm run dev
```

```bash
cd project/frontend
npm run dev
```

Open `http://localhost:5173` and complete the one-time administrator setup.
Vite proxies `/api` requests to `http://127.0.0.1:3001`. To change the Vite
port or backend proxy target, copy `project/frontend/.env.example` to
`project/frontend/.env.local`.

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
The stdio process loads backend configuration from `project/backend/.env`;
create that file and set `JWT_SECRET` before connecting.

---

## 🧪 Running Tests

### Backend Unit & Integration Tests
```bash
cd project/backend
npm test
```

### Frontend Tests
```bash
cd project/frontend
npm run test:run
```

### Frontend production build
```bash
cd project/frontend
npm run build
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
