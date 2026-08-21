# Penpot Pipeline — Technical Architecture

## System Components

### 1. Frontend (React + Vite)
**Location**: `project/frontend/src/`

**Components**:
- `Chat.jsx` — Main chat interface, renders pipeline steps
- `McpPanel.jsx` — Displays MCP server state, health, outputs
  - Imports `McpPanel.css` for styling
  - Fetches state from `/api/mcp/state`, `/api/mcp/health`, `/api/mcp/graph`

**Styling**:
- `McpPanel.css` — Dark theme styling for MCP display
  - `.mcp-panel` — main container
  - `.mcp-health` — health status display
  - `.mcp-outputs` — list of MCP outputs
  - `.mcp-graph` — token/component relationship graph

### 2. Backend (Node.js + Express)
**Location**: `project/backend/`

**Main Server**: `server.js`
- Port: 3001
- Endpoints:
  - `GET /api/mcp/state` — MCP server configuration
  - `GET /api/mcp/health?server=<key>` — Server health check
  - `GET /api/mcp/graph?server=<key>` — Token graph
  - `POST /api/mcp/call` — Execute MCP method

**Key Functions**:
- `executeDesignerRole()` — Executes design roles (including penpot_generator)
- `streamOllamaWithMcp()` — Streams from Ollama, detects and handles MCP calls
  - Improved JSON extraction using brace-matching algorithm
  - Resumes generation after MCP result

**Configuration**:
- `.env` file with `PENPOT_MCP_URL` and `OLLAMA_URL`

### 3. MCP Router
**Location**: `project/backend/mcpRouter.js`

**Responsibilities**:
- Load MCP server configurations from `mcp_servers.json`
- Route MCP calls to appropriate servers (HTTP, CLI, or local)
- Handle retry logic with exponential backoff

**Special Handler**:
- `penpot.design_spec` method
  - Does NOT call remote Penpot MCP
  - Instead: saves design specification to local file
  - Output directory: `project/penpot_exports/`

**HTTP MCP Support**:
- Headers: `Accept: application/json, text/event-stream`
- JSON-RPC wrapping: auto-converts payloads to JSON-RPC format
- Retry logic: 3 attempts with 500ms backoff

### 4. Memory System
**Location**: `project/backend/memory.js`

**Functions**:
- `saveMcpOutput()` — Persists MCP call results
- `getMcpOutputs()` — Retrieves saved outputs
- `buildMcpGraph()` — Creates token/component graph
- `addMemoryEntry()` — Stores agent knowledge
- `searchMemory()` — Queries memory DB

### 5. MCP Servers Configuration
**Location**: `project/backend/mcp_servers.json`

```json
{
  "mcpServers": {
    "penpot": {
      "type": "http",
      "url": "${PENPOT_MCP_URL}"
    },
    "design-inspiration": {
      "type": "cli",
      "command": "${DESIGN_INSPIRATION_CMD}"
    }
  }
}
```

## Data Flow: Design Generation

```
1. User Input
   └─ Goal: "Create e-commerce wireframes"
   └─ Project: "ecommerce_v1"

2. Orchestrator (Python)
   └─ Reads: UX architecture, design system, accessibility rules
   └─ Calls: Backend API with prompt

3. Backend → penpot_generator Role
   └─ Model: qwen3:14b
   └─ System Prompt: Designer_PenpotRules.md
   └─ Context: Previous design outputs

4. LLM Streaming Response
   ├─ Output: Design specifications as JSON
   ├─ Contains: Pages, artboards, components, tokens
   └─ Includes: MCP call instruction block
      {
        "tool": "penpot.design_spec",
        "args": { ... }
      }

5. MCP Detection (streamOllamaWithMcp)
   ├─ Scan full output for "tool" and "penpot."
   ├─ Extract all JSON objects
   ├─ Find last complete object with tool + args
   ├─ Parse and validate
   └─ Cancel stream reader

6. MCP Router Call
   ├─ Method: design_spec
   ├─ Action: export_spec
   ├─ Data: Full design specification
   └─ Return: File path and success status

7. Local Export (mcpRouter.js)
   ├─ Create penpot_exports/ if needed
   ├─ Generate timestamp filename
   ├─ Write JSON to disk
   └─ Save file with design spec + metadata

8. Memory Persistence
   ├─ saveMcpOutput() stores result
   ├─ Tags: [penpot, design_spec]
   ├─ Indexed for future retrieval
   └─ Available for graph building

9. Resume Generation
   ├─ Continue LLM stream
   ├─ Pass MCP result back to model
   ├─ Model can generate final notes
   └─ Return complete response to frontend

10. Frontend Display
    ├─ McpPanel shows: state, health, outputs
    ├─ Displays: File path and design metrics
    ├─ Graph: Shows token relationships
    └─ Chat: Shows final summary
```

## Key Algorithms

### MCP Call Detection and Extraction

**Problem**: Multiple JSON objects in output (design spec + MCP call)

**Solution**: Multi-step extraction
1. Collect all `{` positions in output
2. Work backwards from end
3. For each opening brace:
   - Track brace depth
   - Find matching closing `}`
   - Extract candidate substring
   - Try to parse as JSON
   - Check for both `tool` and `args` fields
4. Return first valid MCP call found

**Complexity**: O(n) where n = output length
**Robustness**: Handles nested structures, multiple JSON objects, incomplete JSON

### JSON-RPC Auto-Wrapping

For URLs containing `/mcp/stream`:
```javascript
input: {
  method: "design_spec",
  action: "export_spec",
  data: {...}
}

output: {
  jsonrpc: "2.0",
  id: 1,
  method: "design_spec",
  params: {
    method: "design_spec",
    action: "export_spec",
    data: {...}
  }
}
```

## File Structure

```
project/
├── backend/
│   ├── server.js              # Main Express server
│   ├── mcpRouter.js           # MCP routing logic
│   ├── memory.js              # Memory persistence
│   ├── mcp_servers.json       # MCP config
│   ├── .env                   # Environment variables
│   ├── test_penpot_generation.js
│   ├── test_full_pipeline.js
│   └── verify_penpot_setup.js
├── frontend/
│   └── src/
│       └── components/
│           ├── Chat.jsx
│           ├── McpPanel.jsx
│           └── McpPanel.css
├── penpot_exports/            # Generated design specs
│   └── design_spec_*.json
└── knowledge_management/
    └── knowledge_db.json

02_Agent_Memory/
└── Designer_PenpotRules.md    # Penpot generator prompt
```

## API Endpoints

### MCP State
```
GET /api/mcp/state
Response: { ok: true, state: {...} }
```

### MCP Health
```
GET /api/mcp/health?server=penpot
Response: { health: { reachable: bool, initialized: bool, ... } }
```

### MCP Graph
```
GET /api/mcp/graph?server=penpot
Response: { graph: { nodes: [...], edges: [...] } }
```

### Design Pipeline
```
POST /api/pipeline/run
Body: { goal: string, projectName: string }
Response: EventStream with step updates
```

## Configuration

### Environment (.env)
```
PENPOT_MCP_URL=https://design.penpot.app/mcp/stream?userToken=<token>
OLLAMA_URL=http://localhost:11434/api/chat
```

### MCP Servers (mcp_servers.json)
- `penpot`: HTTP → exports design specs locally
- `design-inspiration`: CLI → research tool
- `arxiv`: CLI → academic research

### Design Pipeline Roles
- `ux_architect`: Creates UX architecture
- `design_system`: Defines design system
- `accessibility`: Ensures accessibility
- `penpot_generator`: Creates wireframes ← **NEW**
- `critique`: Reviews design
- `react_agent`: Generates frontend code

## Performance Characteristics

| Operation | Time | Notes |
|-----------|------|-------|
| MCP detection | <100ms | Brace-matching on full output |
| Design spec export | ~10ms | File I/O, local operation |
| Memory persistence | <50ms | JSON write to disk |
| Full pipeline | 30-60s | Depends on LLM response time |

## Error Handling

1. **MCP Call Failures**:
   - Logged to console
   - Stream cancelled
   - Response returned without MCP result

2. **Export Failures**:
   - Directory creation attempted
   - File write errors caught
   - Escalation logged

3. **Memory Errors**:
   - Non-blocking (try/catch)
   - Graceful degradation
   - System continues without memory

## Security Considerations

1. **Token Storage**:
   - Stored in `.env` (not committed)
   - Injected at runtime via dotenv
   - Should use environment variable in production

2. **File Permissions**:
   - `penpot_exports/` directory: 755
   - Generated files: 644
   - Readable by app, restricted by OS

3. **Input Validation**:
   - JSON parsing wrapped in try/catch
   - Tool name validated (includes `.`)
   - Method field required

## Future Enhancements

1. **Direct Penpot Integration**:
   - Detect active Penpot session
   - Use `/mcp/create` instead of export
   - Real-time file updates

2. **Advanced Graph Building**:
   - Component dependency trees
   - Token usage mapping
   - Interaction flows

3. **Design Versioning**:
   - Track spec changes over time
   - Diff and merge specs
   - Rollback capabilities

4. **Frontend Renderer**:
   - Display design specs in UI
   - Interactive component preview
   - Export to HTML/CSS
