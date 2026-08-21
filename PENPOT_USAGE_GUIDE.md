# Penpot Generator Pipeline — Usage Guide

## Overview
The pipeline now successfully generates wireframe design specifications that can be imported into Penpot. The `penpot_generator` role produces structured JSON design specifications which are automatically exported and saved.

## How It Works

### 1. Pipeline Execution Flow
```
User Input (Goal)
    ↓
Orchestrator (orquestador.py)
    ↓
penpot_generator Role (qwen3:14b)
    ├─ Input: UX architecture, design system, accessibility rules
    ├─ Process: Generates design specification as JSON
    └─ Output: Design spec with embedded MCP call
    ↓
Backend (server.js) - MCP Stream Processor
    ├─ Detects "tool": "penpot.design_spec"
    ├─ Extracts MCP call from streaming output
    └─ Calls mcpRouter.call()
    ↓
MCP Router (mcpRouter.js)
    ├─ Method: design_spec
    ├─ Action: export_spec
    └─ Result: Saves JSON to penpot_exports/
    ↓
Design Specification File
    └─ Location: project/penpot_exports/design_spec_YYYY-MM-DDTHH-MM-SS-mmm.json
```

### 2. Design Specification Format
Generated files contain:

```json
{
  "projectName": "Project Name",
  "pages": [
    {
      "name": "Page Name",
      "artboards": [
        {
          "name": "Artboard Name",
          "width": 1440,
          "height": 900,
          "components": [
            {
              "type": "header|text|button|input|grid|etc",
              "content": "Text content",
              "x": 0,
              "y": 0,
              "width": 100,
              "height": 80,
              "color": "#2563eb",
              "fontSize": 24
            }
          ]
        }
      ]
    }
  ],
  "designTokens": {
    "colors": {
      "primary": "#2563eb",
      "secondary": "#64748b"
    },
    "typography": {
      "headingXL": "32px/40px Inter 700",
      "bodyMD": "14px/20px Inter 400"
    },
    "spacing": {
      "xs": "4px",
      "sm": "8px",
      "md": "16px",
      "lg": "24px"
    }
  }
}
```

## Running the Pipeline

### Option 1: Direct Orchestrator Execution
```bash
cd "/Users/diegofernandiini/Documents/Orquestador test"
python orquestador.py --goal "Create e-commerce product listing wireframes" --project ecommerce_v1
```

### Option 2: Backend Server with API
```bash
cd project/backend
node server.js
```

Then send a request to the design pipeline endpoint:
```bash
curl -X POST http://localhost:3001/api/pipeline/run \
  -H "Content-Type: application/json" \
  -d '{
    "goal": "Design a product search interface with filters",
    "projectName": "search_ui"
  }'
```

### Option 3: Direct Test
```bash
node project/backend/test_full_pipeline.js
```

## Output Files

### Location
```
project/penpot_exports/
  └─ design_spec_2026-07-11T02-52-48-212.json
  └─ design_spec_2026-07-11T03-10-15-456.json
  └─ design_spec_2026-07-11T03-25-30-789.json
```

### File Naming
- Pattern: `design_spec_YYYY-MM-DDTHH-MM-SS-mmm.json`
- Files are automatically timestamped to avoid conflicts
- All exported specs are JSON and can be programmatically processed

## Importing to Penpot

### Method 1: Manual Import (Recommended)
1. Open your Penpot project
2. Use Penpot's import feature to load the JSON design spec
3. Adjust as needed in the visual editor

### Method 2: Programmatic Import (Future)
We can build a tool that automatically:
1. Reads design spec from `penpot_exports/`
2. Calls Penpot API to create pages, artboards, components
3. Applies design tokens and styles
4. Links to existing Penpot files

## Verification

Check that everything is set up correctly:
```bash
cd project/backend
node verify_penpot_setup.js
```

Expected output:
```
✅ PASS — Backend .env file
✅ PASS — Designer_PenpotRules.md
✅ PASS — McpPanel.css styling
✅ PASS — MCP Router with design_spec handler
✅ PASS — Backend with improved MCP detection
✅ PASS — penpot_exports directory
```

## Troubleshooting

### Issue: No MCP call detected
**Solution**: Ensure `penpot_generator` is producing output with the exact pattern:
```json
{
  "tool": "penpot.design_spec",
  "key": "...",
  "args": { ... }
}
```

### Issue: Design spec files not being created
**Solution**: 
1. Check that `penpot_exports/` directory exists and is writable
2. Check backend logs for MCP errors
3. Run `node verify_penpot_setup.js` to confirm setup

### Issue: Specification is incomplete
**Solution**: Update `Designer_PenpotRules.md` to prompt for more detail in the design specification

## Configuration Files

### Key Files
- **Prompt**: `02_Agent_Memory/Designer_PenpotRules.md`
- **Backend**: `project/backend/server.js`
- **Router**: `project/backend/mcpRouter.js`
- **Frontend Panel**: `project/frontend/src/components/McpPanel.jsx`
- **Styling**: `project/frontend/src/components/McpPanel.css`
- **Environment**: `project/backend/.env`

### Environment Variables
```
PENPOT_MCP_URL=https://design.penpot.app/mcp/stream?userToken=<token>
OLLAMA_URL=http://localhost:11434/api/chat
```

## Next Steps

1. **Test with real project**: Run the orchestrator with an actual design goal
2. **Monitor exports**: Check `project/penpot_exports/` for generated files
3. **Verify quality**: Open specs in Penpot or import programmatically
4. **Iterate**: Adjust prompts and rules based on generated output

## Support

For issues or questions:
1. Check the logs in `project/backend/server.js` output
2. Review `PENPOT_FIX_SUMMARY.md` for implementation details
3. Run verification scripts to diagnose problems
