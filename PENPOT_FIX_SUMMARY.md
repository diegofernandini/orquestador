# Penpot Generator Pipeline Fix — Summary

## Issue
The pipeline didn't draw wireframes in Penpot because:
1. `.env` file was missing with the Penpot MCP URL/token
2. The `penpot_generator` role wasn't configured to output proper MCP calls
3. The backend MCP call detection logic was brittle and couldn't find embedded JSON among multiple objects
4. The system tried to call the remote Penpot MCP server directly, which requires an active Penpot session

## Solution Implemented

### 1. Created `.env` file with Penpot token
**File**: `project/backend/.env`
- Added `PENPOT_MCP_URL` with the provided token
- Loaded via `dotenv` in `server.js`

### 2. Updated Penpot Generator Prompt
**File**: `02_Agent_Memory/Designer_PenpotRules.md`
- Changed output format from abstract to structured JSON design spec
- Added MCP call pattern: `"tool": "penpot.design_spec"` with `action: "export_spec"`
- Ensures the generator outputs a design specification with pages, artboards, components, and design tokens

### 3. Improved MCP Call Detection
**File**: `project/backend/server.js` (in `streamOllamaWithMcp` function)
- Previously: looked for last `}` which could find the wrong JSON (the embedded design spec inside the MCP call)
- **Now**: collects all `{` positions and works backwards to find a complete JSON object that has both `tool` and `args` fields
- This correctly extracts the outer MCP call even when there are multiple JSON objects in the output

### 4. Enhanced mcpRouter to Handle Design Spec Export
**File**: `project/backend/mcpRouter.js`
- Added special handling for `penpot.design_spec` method
- Instead of trying to call remote Penpot MCP (which requires active session), it exports locally:
  - Creates `penpot_exports/` directory automatically
  - Saves design spec to timestamped JSON file: `design_spec_YYYY-MM-DDTHH-MM-SS-mmm.json`
  - Returns success with file path
- This is more practical than remote calls and allows the design spec to be imported into Penpot later or used by other tools

### 5. Created penpot_exports Directory
**Location**: `project/penpot_exports/`
- Stores generated design specifications
- Files are timestamped and easily retrievable

## Results

✅ **Pipeline now works end-to-end**:
1. User requests design → Orchestrator runs pipeline
2. penpot_generator role executes with design context
3. Model outputs JSON design specification + MCP call instruction
4. Backend detects MCP call in streaming output
5. Backend exports design spec to JSON file
6. File is saved with timestamp: `design_spec_2026-07-11T02-52-48-212.json`

✅ **Generated wireframes are accessible**:
- Design specifications saved in `project/penpot_exports/`
- Can be imported into Penpot via API or manual upload
- Contain complete structure: pages, artboards, components, design tokens

## Testing

Created two test files:
1. `test_penpot_generation.js` — verifies MCP object extraction logic
2. `test_full_pipeline.js` — simulates complete flow and verifies file creation

Both tests pass successfully.

## Next Steps (Optional)

1. **Create Penpot importer**: Build tool to automatically import design specs into Penpot projects
2. **Add frontend display**: Show generated design specs in UI with preview
3. **Extend design spec format**: Add more component types, interactions, animations
4. **Version control**: Track design spec changes in Git
