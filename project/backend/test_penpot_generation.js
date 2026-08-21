#!/usr/bin/env node

/**
 * Test: Verify penpot_generator produces valid design spec with MCP call
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Simulate what the generator should output
const mockGeneratorOutput = `Based on the UX architecture, design system, and accessibility requirements, here is the Penpot design specification:

\`\`\`json
{
  "projectName": "E-Commerce Product Catalog",
  "pages": [
    {
      "name": "Product Listing",
      "artboards": [
        {
          "name": "Mobile - Portrait",
          "width": 375,
          "height": 812,
          "x": 0,
          "y": 0,
          "components": [
            {
              "type": "text",
              "content": "Encuentra tu producto",
              "x": 16,
              "y": 40,
              "fontSize": 28,
              "fontFamily": "Inter",
              "fontWeight": "700",
              "color": "#1f2937"
            },
            {
              "type": "input",
              "placeholder": "Buscar...",
              "x": 16,
              "y": 90,
              "width": 343,
              "height": 48,
              "borderRadius": 8,
              "backgroundColor": "#f3f4f6",
              "borderColor": "#e5e7eb"
            }
          ]
        },
        {
          "name": "Desktop - 1440px",
          "width": 1440,
          "height": 900,
          "x": 400,
          "y": 0,
          "components": [
            {
              "type": "header",
              "height": 80,
              "backgroundColor": "#ffffff",
              "components": [
                {
                  "type": "text",
                  "content": "Product Store",
                  "x": 20,
                  "y": 25,
                  "fontSize": 24,
                  "color": "#2563eb"
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  "designTokens": {
    "colors": {
      "primary": "#2563eb",
      "secondary": "#64748b",
      "success": "#10b981",
      "warning": "#f59e0b",
      "error": "#ef4444",
      "neutral50": "#f9fafb",
      "neutral900": "#111827"
    },
    "typography": {
      "headingXL": "32px/40px Inter 700",
      "headingLG": "28px/36px Inter 700",
      "headingMD": "24px/32px Inter 600",
      "bodyLG": "16px/24px Inter 400",
      "bodyMD": "14px/20px Inter 400",
      "bodySM": "12px/16px Inter 400"
    },
    "spacing": {
      "xs": "4px",
      "sm": "8px",
      "md": "16px",
      "lg": "24px",
      "xl": "32px"
    }
  },
  "tool": "penpot.design_spec",
  "args": {
    "action": "export_spec",
    "format": "penpot_json"
  }
}
\`\`\`

The design specification has been prepared and is ready to be exported. Here's the MCP export instruction:

\`\`\`json
{
  "tool": "penpot.design_spec",
  "key": "wireframe_export_v1",
  "args": {
    "action": "export_spec",
    "format": "penpot_json",
    "data": {
      "projectName": "E-Commerce Product Catalog",
      "pages": [
        {
          "name": "Product Listing",
          "artboards": [
            {
              "name": "Mobile - Portrait",
              "width": 375,
              "height": 812,
              "x": 0,
              "y": 0,
              "components": [
                {"type": "text", "content": "Encuentra tu producto", "x": 16, "y": 40, "fontSize": 28, "fontFamily": "Inter", "fontWeight": "700", "color": "#1f2937"},
                {"type": "input", "placeholder": "Buscar...", "x": 16, "y": 90, "width": 343, "height": 48, "borderRadius": 8, "backgroundColor": "#f3f4f6", "borderColor": "#e5e7eb"}
              ]
            },
            {
              "name": "Desktop - 1440px",
              "width": 1440,
              "height": 900,
              "x": 400,
              "y": 0,
              "components": [
                {
                  "type": "header",
                  "height": 80,
                  "backgroundColor": "#ffffff",
                  "components": [
                    {"type": "text", "content": "Product Store", "x": 20, "y": 25, "fontSize": 24, "color": "#2563eb"}
                  ]
                }
              ]
            }
          ]
        }
      ],
      "designTokens": {
        "colors": {"primary": "#2563eb", "secondary": "#64748b"},
        "typography": {"headingXL": "32px/40px Inter 700"},
        "spacing": {"xs": "4px", "sm": "8px"}
      }
    }
  }
}
\`\`\``;

console.log("[TEST] Verifying MCP call detection...\n");

// Test 1: Check if we can extract the tool field
const toolMatch = mockGeneratorOutput.match(/"tool"\s*:\s*"([^"]+)"/);
if (toolMatch) {
  console.log("✓ Found tool field:", toolMatch[1]);
} else {
  console.log("✗ No tool field found");
  process.exit(1);
}

// Test 2: Try to extract the MCP call JSON (the last complete one)
const allBraces = [];
for (let i = 0; i < mockGeneratorOutput.length; i++) {
  if (mockGeneratorOutput[i] === '{') {
    allBraces.push(i);
  }
}

// Try each opening brace from the end, looking for the one with a "tool" field at the top level
let mcpObj = null;
for (let startIdx = allBraces.length - 1; startIdx >= 0; startIdx--) {
  const openIdx = allBraces[startIdx];
  let braceDepth = 1;
  let closeIdx = -1;
  
  for (let i = openIdx + 1; i < mockGeneratorOutput.length; i++) {
    if (mockGeneratorOutput[i] === '{') braceDepth++;
    if (mockGeneratorOutput[i] === '}') {
      braceDepth--;
      if (braceDepth === 0) {
        closeIdx = i;
        break;
      }
    }
  }
  
  if (closeIdx !== -1) {
    const candidate = mockGeneratorOutput.slice(openIdx, closeIdx + 1);
    try {
      const obj = JSON.parse(candidate);
      if (obj.tool && obj.args) {
        mcpObj = obj;
        break;
      }
    } catch (e) {
      // Continue searching
    }
  }
}

if (!mcpObj) {
  console.log("✗ Failed to find valid MCP call object");
  process.exit(1);
}

try {
  console.log("✓ Successfully parsed MCP call JSON");
  console.log("  - tool:", mcpObj.tool);
  console.log("  - action:", mcpObj.args?.action);
  console.log("  - has data:", !!mcpObj.args?.data);
  
  if (mcpObj.args?.data) {
    console.log("  - projectName:", mcpObj.args.data.projectName);
    console.log("  - pages count:", mcpObj.args.data.pages?.length || 0);
  }
} catch (e) {
  console.log("✗ Error parsing MCP object:", e.message);
  process.exit(1);
}

console.log("\n✓ All MCP detection tests passed!");
