Update the pipeline so the Product Designer role becomes a Penpot Generator, and make the role emit Penpot MCP-style output.

Steps
1. Change the backend role metadata in `project/backend/server.js`
   - update `AGENT_RULES` to point from `Designer_FigmaRules.md` to `Designer_PenpotRules.md`
   - change `DESIGNER_PIPELINE.labels`, `sectionTitles`, and `stepColors` display text from Figma to Penpot
2. Rename/update the prompt file in `02_Agent_Memory`
   - rename `Designer_FigmaRules.md` to `Designer_PenpotRules.md`
   - change the system prompt title and role description to `Penpot Generator`
   - add explicit instructions for `Penpot MCP` output and tool-compatible command syntax
3. Update frontend pipeline UI
   - `project/frontend/src/components/Chat.jsx`: change pipeline step label/description from Figma to Penpot
   - `project/frontend/src/components/ProductDesignerPipeline.jsx`: rename the node label, description, and any Figma icon/text to Penpot
4. Ensure shared memory connection remains unchanged
   - keep the agent consuming UX architecture, design system, accessibility, and shared knowledge
   - focus only on the tool target change from Figma to Penpot
5. Validate the transition
   - search for remaining `Figma` strings in `server.js`, frontend sources, and prompt files
   - run backend tests and frontend build after the rename

Further Consideration
- Option A: keep internal role ID `figma_generator` and only rename labels/text
- Option B: fully rename the role to `penpot_generator` for consistency

If you want, I can apply the exact file-level refactor now.