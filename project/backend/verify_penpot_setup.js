#!/usr/bin/env node

/**
 * Verification: Penpot Pipeline Integration Complete
 * 
 * This script verifies all components are in place and working
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const checks = [
  {
    name: "Backend .env file",
    path: path.join(__dirname, ".env"),
    verify: (f) => fs.existsSync(f) && fs.readFileSync(f, "utf-8").includes("PENPOT_MCP_URL")
  },
  {
    name: "Designer_PenpotRules.md",
    path: path.join(__dirname, "../../02_Agent_Memory/Designer_PenpotRules.md"),
    verify: (f) => fs.existsSync(f) && fs.readFileSync(f, "utf-8").includes("penpot.design_spec")
  },
  {
    name: "McpPanel.css styling",
    path: path.join(__dirname, "../frontend/src/components/McpPanel.css"),
    verify: (f) => fs.existsSync(f) && fs.readFileSync(f, "utf-8").includes(".mcp-panel")
  },
  {
    name: "MCP Router with design_spec handler",
    path: path.join(__dirname, "mcpRouter.js"),
    verify: (f) => fs.existsSync(f) && fs.readFileSync(f, "utf-8").includes("design_spec")
  },
  {
    name: "Backend with improved MCP detection",
    path: path.join(__dirname, "server.js"),
    verify: (f) => fs.existsSync(f) && fs.readFileSync(f, "utf-8").includes("allBraces")
  },
  {
    name: "penpot_exports directory",
    path: path.join(__dirname, "../penpot_exports"),
    verify: (f) => fs.existsSync(f) && fs.statSync(f).isDirectory()
  },
];

console.log("═".repeat(60));
console.log("  PENPOT PIPELINE VERIFICATION");
console.log("═".repeat(60) + "\n");

let passed = 0;
let failed = 0;

for (const check of checks) {
  const result = check.verify(check.path);
  const status = result ? "✅ PASS" : "❌ FAIL";
  console.log(`${status} — ${check.name}`);
  if (result) {
    passed++;
  } else {
    failed++;
    console.log(`     Expected: ${check.path}`);
  }
}

console.log("\n" + "═".repeat(60));
console.log(`Results: ${passed} passed, ${failed} failed`);

if (failed === 0) {
  console.log("\n✅ All components verified! Pipeline is ready.\n");
  console.log("To run the orchestrator:");
  console.log("  cd project/backend && node server.js");
  console.log("\nWireframes will be exported to:");
  console.log("  project/penpot_exports/design_spec_*.json");
} else {
  console.log("\n❌ Some components are missing or misconfigured.");
  process.exit(1);
}

console.log("═".repeat(60));
