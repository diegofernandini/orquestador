import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEMORY_DB_PATH = path.join(__dirname, "../knowledge_management/knowledge_db.json");
const POC_KNOWLEDGE_PATH = path.join(__dirname, "../../", "PoC Knowledge System");
const POC_KB_IGNORE = new Set(["node_modules", ".git", ".obsidian", ".DS_Store"]);
export const MEMORY_TYPES = ["organizational", "project", "session", "personal"];

function ensureDirectory() {
  fs.mkdirSync(path.dirname(MEMORY_DB_PATH), { recursive: true });
}

function isKnowledgeFile(fileName) {
  return fileName.toLowerCase().endsWith(".md") || fileName.toLowerCase().endsWith(".txt");
}

function loadKnowledgeFolderEntries() {
  const entries = [];
  if (!fs.existsSync(POC_KNOWLEDGE_PATH)) return entries;

  function walk(dir) {
    for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
      if (POC_KB_IGNORE.has(name.name)) continue;
      const fullPath = path.join(dir, name.name);
      if (name.isDirectory()) {
        walk(fullPath);
      } else if (name.isFile() && isKnowledgeFile(name.name)) {
        try {
          const raw = fs.readFileSync(fullPath, "utf-8");
          const content = raw.trim();
          if (!content) continue;
          const title = path.relative(POC_KNOWLEDGE_PATH, fullPath).replace(/\\/g, "/");
          entries.push(normalizeEntry({
            type: "organizational",
            title,
            content,
            tags: ["poc-knowledge-system"],
            source: "PoC Knowledge System",
            projectName: null,
            createdAt: fs.statSync(fullPath).mtime.toISOString(),
          }));
        } catch {
          // ignore unreadable files
        }
      }
    }
  }

  walk(POC_KNOWLEDGE_PATH);
  return entries;
}

function normalizeEntry(entry) {
  return {
    type: MEMORY_TYPES.includes(entry.type) ? entry.type : "session",
    title: entry.title || entry.content?.slice(0, 120) || entry.message?.slice(0, 120) || "Memory item",
    content: (entry.content || entry.message || "").trim(),
    tags: Array.isArray(entry.tags) ? entry.tags.map((t) => String(t).toLowerCase()) : [],
    projectName: entry.projectName || null,
    source: entry.source || entry.agent || "system",
    createdAt: entry.createdAt || entry.ts || new Date().toISOString(),
  };
}

export function loadMemoryDBEntries() {
  try {
    const raw = fs.readFileSync(MEMORY_DB_PATH, "utf-8");
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data.map(normalizeEntry) : [];
  } catch {
    return [];
  }
}

export function loadMemoryEntries() {
  return [...loadMemoryDBEntries(), ...loadKnowledgeFolderEntries()];
}

export function saveMemoryEntries(entries) {
  ensureDirectory();
  fs.writeFileSync(MEMORY_DB_PATH, JSON.stringify(entries, null, 2), "utf-8");
}

export function addMemoryEntry({ type = "session", title = "", content, tags = [], projectName = null, source = "system" }) {
  if (!content) throw new Error("content is required");
  const entry = normalizeEntry({ type, title, content, tags, projectName, source });
  const entries = loadMemoryDBEntries();
  entries.push(entry);
  saveMemoryEntries(entries);
  return entry;
}

function normalizeText(text = "") {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function countMatches(text, tokens) {
  if (!text) return 0;
  const lower = normalizeText(text);
  return tokens.reduce((count, token) => count + (lower.includes(token) ? 1 : 0), 0);
}

export function searchMemory({ query = "", type, projectName, limit = 10 }) {
  const entries = loadMemoryEntries();
  const tokens = normalizeText(query).split(/[\s,.;:!?()\[\]"'\/]+/).filter(Boolean);
  const scored = entries.map((entry) => {
    if (projectName && entry.projectName !== projectName) {
      return { score: 0, entry };
    }

    let score = 0;
    if (type) {
      if (entry.type === type) score += 30;
      else return { score: 0, entry };
    } else if (entry.type === "organizational") {
      score += 5;
    }

    if (projectName && entry.projectName === projectName) score += 20;
    score += countMatches(entry.title, tokens) * 5;
    score += countMatches(entry.content, tokens) * 2;
    score += countMatches(entry.tags.join(" "), tokens) * 3;
    if (!query) score += 1;
    return { score, entry };
  });

  return scored
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

export function retrieveRelevantMemory({ goal = "", role = "", projectName = null, previousText = "" }) {
  const query = [role, goal, previousText].filter(Boolean).join(" \n");
  const organizational = searchMemory({ query, type: "organizational", limit: 2 });
  const project = searchMemory({ query, type: "project", projectName, limit: 3 });
  const session = searchMemory({ query, type: "session", projectName, limit: 3 });
  const personal = searchMemory({ query, type: "personal", projectName, limit: 2 });

  const sections = [
    { heading: "Organizational memory", items: organizational },
    { heading: "Project memory", items: project },
    { heading: "Session memory", items: session },
    { heading: "Personal memory", items: personal },
  ];

  return sections
    .filter((section) => section.items.length)
    .map((section) => {
      const lines = section.items.map((entry) => {
        const excerpt = entry.content.replace(/\n+/g, " ").trim().slice(0, 220);
        return `- ${entry.title}${entry.projectName ? ` (${entry.projectName})` : ""}\n  ${excerpt}`;
      });
      return `### ${section.heading}\n${lines.join("\n")}`;
    })
    .join("\n\n");
}

// Save MCP outputs as memory entries so downstream agents can query them
export function saveMcpOutput({ server = "", key = null, content = "", meta = {} }) {
  const title = `${server}${key ? `:${key}` : ""} MCP output`;
  const tags = ["mcp-output", server];
  return addMemoryEntry({ type: "session", title, content: typeof content === "string" ? content : JSON.stringify(content), tags, projectName: null, source: `mcp:${server}` });
}

export function getMcpOutputs({ server = null, limit = 50 } = {}) {
  const entries = loadMemoryDBEntries();
  const filtered = entries.filter((e) => e.tags && e.tags.includes("mcp-output") && (server ? e.tags.includes(server) : true));
  return filtered.slice(-limit).reverse();
}

export function buildMcpGraph({ server = null, limit = 50 } = {}) {
  const outputs = getMcpOutputs({ server, limit });
  const nodes = [];
  const edges = [];
  const nodeMap = new Map();

  function addNode(id, label, type) {
    if (nodeMap.has(id)) return nodeMap.get(id);
    const node = { id, label, type };
    nodes.push(node);
    nodeMap.set(id, node);
    return node;
  }

  function addEdge(source, target, relation) {
    if (!source || !target) return;
    edges.push({ source, target, relation });
  }

  outputs.forEach((output, index) => {
    const outputId = `output:${index}`;
    addNode(outputId, output.title || `MCP output ${index + 1}`, "output");
    let parsed;
    try { parsed = JSON.parse(output.content); } catch { parsed = null; }

    if (parsed && typeof parsed === "object") {
      const knownGroups = ["tokens", "styles", "components", "pages", "layers", "artboards", "frames"];
      knownGroups.forEach((group) => {
        if (Array.isArray(parsed[group])) {
          parsed[group].forEach((item) => {
            const label = typeof item === "string" ? item : item?.name || item?.id || JSON.stringify(item).slice(0, 40);
            const nodeId = `${group}:${label}`;
            addNode(nodeId, label, group);
            addEdge(outputId, nodeId, `contains:${group}`);
            if (group === "components" && item && typeof item === "object" && Array.isArray(item.tokens)) {
              item.tokens.forEach((token) => {
                const tokenLabel = typeof token === "string" ? token : token?.name || JSON.stringify(token).slice(0, 40);
                const tokenId = `tokens:${tokenLabel}`;
                addNode(tokenId, tokenLabel, "token");
                addEdge(nodeId, tokenId, "uses-token");
              });
            }
          });
        }
      });
      if (parsed.tokens && Array.isArray(parsed.tokens)) {
        parsed.tokens.forEach((token) => {
          const label = typeof token === "string" ? token : token?.name || token?.id || JSON.stringify(token).slice(0, 40);
          const tokenId = `tokens:${label}`;
          addNode(tokenId, label, "token");
          addEdge(outputId, tokenId, "contains:token");
        });
      }
    }
  });

  return { nodes, edges };
}
