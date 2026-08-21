import fs from "fs";
import path from "path";

/**
 * Parse ### FILE: blocks from an agent response without writing to disk.
 * @returns {{ path: string, relative: string, content: string }[]}
 */
export function extractFilesFromResponse(response, projectName = "project") {
  if (!response || typeof response !== "string") return [];

  const pattern = /###\s*FILE:\s*([^\n]+)\n[\s\S]*?```(?:\w+)?\n([\s\S]*?)```/g;
  const files = [];
  let match;

  while ((match = pattern.exec(response)) !== null) {
    const rawPath = match[1].trim().replace(/\\/g, "/").replace(/^\//, "");
    const content = match[2];

    let relative = rawPath.includes("/") ? rawPath.split("/").slice(1).join("/") : rawPath;
    relative = path.normalize(relative);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      console.warn(`[extractFilesFromResponse] Path inseguro ignorado: ${rawPath}`);
      continue;
    }

    files.push({
      path: path.posix.join(projectName, relative.split(path.sep).join("/")),
      relative: relative.split(path.sep).join("/"),
      content,
    });
  }

  return files;
}

/**
 * Write previously extracted files under baseDir/proyectos/<projectName>/.
 * @returns {string[]} saved paths relative to proyectos (projectName/relative)
 */
export function writeExtractedFiles(files, projectName, baseDir) {
  const PROJECTS_DIR = path.join(baseDir, "proyectos");
  const projectRoot = path.resolve(path.join(PROJECTS_DIR, projectName));

  if (!projectRoot.startsWith(path.resolve(PROJECTS_DIR) + path.sep) && projectRoot !== path.resolve(PROJECTS_DIR)) {
    console.error(`[writeExtractedFiles] projectRoot inseguro: ${projectRoot}`);
    return [];
  }

  const saved = [];
  for (const file of files) {
    const relative = file.relative || file.path?.replace(new RegExp(`^${projectName}/`), "");
    if (!relative || relative.startsWith("..")) continue;

    const full = path.resolve(path.join(projectRoot, relative));
    if (!full.startsWith(projectRoot + path.sep) && full !== projectRoot) {
      console.warn(`[writeExtractedFiles] Path fuera de proyectos/ bloqueado: ${relative}`);
      continue;
    }

    fs.mkdirSync(path.dirname(full), { recursive: true });
    try {
      fs.writeFileSync(full, file.content, "utf-8");
      console.log(`    [write] ${full}`);
      saved.push(path.join(projectName, relative));
    } catch (e) {
      console.error(`[writeExtractedFiles] Error escribiendo ${full}: ${e.message}`);
    }
  }
  return saved;
}

/**
 * Parse ### FILE: blocks and write them under proyectos/ (UI/pipeline persist path).
 */
export function extractAndSaveFiles(response, projectName, baseDir) {
  const files = extractFilesFromResponse(response, projectName);
  return writeExtractedFiles(files, projectName, baseDir);
}
