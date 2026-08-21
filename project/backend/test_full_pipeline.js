#!/usr/bin/env node

/**
 * Test: Full penpot_generator pipeline simulation
 * 
 * This test simulates what happens when the penpot_generator role is executed:
 * 1. Generates a design specification with an embedded MCP call
 * 2. Backend detects the MCP call
 * 3. Backend calls mcpRouter to export the design spec
 * 4. Design spec is saved to penpot_exports/ directory
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mcpRouter from "./mcpRouter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log("[FULL PIPELINE TEST] Starting...\n");

// Simulate generator output
const generatorOutput = `Based on the complete UX architecture and design system, here's the Penpot design specification:

\`\`\`json
{
  "projectName": "E-Commerce Wireframes",
  "pages": [{"name": "Home", "artboards": []}],
  "designTokens": {"colors": {"primary": "#2563eb"}}
}
\`\`\`

Now exporting via MCP:

\`\`\`json
{
  "tool": "penpot.design_spec",
  "key": "test_export_v1",
  "args": {
    "action": "export_spec",
    "format": "penpot_json",
    "data": {
      "projectName": "E-Commerce Wireframes v1",
      "pages": [
        {
          "name": "Product Listing",
          "artboards": [
            {
              "name": "Desktop",
              "width": 1440,
              "height": 900,
              "components": [
                {"type": "header", "height": 80},
                {"type": "search", "y": 100},
                {"type": "product_grid", "y": 200}
              ]
            }
          ]
        }
      ],
      "designTokens": {
        "colors": {"primary": "#2563eb", "secondary": "#64748b"},
        "typography": {"heading": "32px Inter 700"}
      }
    }
  }
}
\`\`\``;

// Extract MCP call
const allBraces = [];
for (let i = 0; i < generatorOutput.length; i++) {
  if (generatorOutput[i] === '{') allBraces.push(i);
}

let mcpObject = null;
for (let startIdx = allBraces.length - 1; startIdx >= 0; startIdx--) {
  const openIdx = allBraces[startIdx];
  let braceDepth = 1;
  let closeIdx = -1;
  
  for (let i = openIdx + 1; i < generatorOutput.length; i++) {
    if (generatorOutput[i] === '{') braceDepth++;
    if (generatorOutput[i] === '}') {
      braceDepth--;
      if (braceDepth === 0) {
        closeIdx = i;
        break;
      }
    }
  }
  
  if (closeIdx !== -1) {
    const candidate = generatorOutput.slice(openIdx, closeIdx + 1);
    try {
      const obj = JSON.parse(candidate);
      if (obj.tool && obj.args) {
        mcpObject = obj;
        break;
      }
    } catch (e) {
      // continue
    }
  }
}

if (!mcpObject) {
  console.log("✗ Failed to extract MCP object from generator output");
  process.exit(1);
}

console.log("✓ Extracted MCP call object");
console.log("  - tool:", mcpObject.tool);
console.log("  - key:", mcpObject.key);

// Now simulate the backend calling mcpRouter
const [serverKey, method] = mcpObject.tool.split('.');
const payloadObj = mcpObject.args || {};

console.log("\n[MCPROUTER] Simulating mcpRouter.call()...");
console.log("  - serverKey:", serverKey);
console.log("  - method:", method);
console.log("  - action:", payloadObj.action);

try {
  const result = await mcpRouter.call(serverKey, { method, ...payloadObj }, { attempts: 1 });
  
  console.log("\n✓ MCP call succeeded!");
  console.log("  - server:", result.server);
  console.log("  - result.ok:", result.result.ok);
  console.log("  - message:", result.result.message);
  console.log("  - filepath:", result.result.filepath);
  
  // Verify file was created
  if (fs.existsSync(result.result.filepath)) {
    const fileSize = fs.statSync(result.result.filepath).size;
    const content = JSON.parse(fs.readFileSync(result.result.filepath, 'utf-8'));
    
    console.log("\n✓ Design spec file created successfully!");
    console.log("  - file size:", fileSize, "bytes");
    console.log("  - projectName:", content.projectName);
    console.log("  - pages:", content.pages?.length || 0);
    console.log("  - filepath:", result.result.filepath);
    
    console.log("\n✅ FULL PIPELINE TEST PASSED!");
    console.log("\nDesign wireframes are now available at:");
    console.log("  " + result.result.filepath);
  } else {
    console.log("✗ File was not created at expected location");
    process.exit(1);
  }
} catch (e) {
  console.log("✗ MCP call failed:", e.message);
  process.exit(1);
}
