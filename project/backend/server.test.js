import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import os from "os";
import request from "supertest";
import { app, detectAppConfig, runningApps, hasExistingFiles, getProjectFiles } from "./server.js";
import { createInitialAdmin, loginUser } from "./auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VAULT_ROOT_PY = path.resolve(__dirname, "../../");
const KB_PATH = path.join(__dirname, "../knowledge_management/knowledge_db.json");
const USERS_PATH = path.join(__dirname, "users.json");
let originalUsers;
let adminToken;

function backupUsers() {
  try { return fs.readFileSync(USERS_PATH, "utf-8"); }
  catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function restoreUsers(content) {
  if (content === null) {
    if (fs.existsSync(USERS_PATH)) fs.unlinkSync(USERS_PATH);
  } else {
    fs.writeFileSync(USERS_PATH, content, "utf-8");
  }
}

before(() => {
  originalUsers = backupUsers();
  if (fs.existsSync(USERS_PATH)) fs.unlinkSync(USERS_PATH);
  const setup = createInitialAdmin("test-admin", "test-admin-password-123");
  assert.equal(setup.ok, true);
  adminToken = loginUser("test-admin", "test-admin-password-123")?.token;
  assert.ok(adminToken);
});

after(() => restoreUsers(originalUsers));

function backupKB() {
  try {
    return fs.readFileSync(KB_PATH, "utf-8");
  } catch {
    return null;
  }
}

function restoreKB(content) {
  if (content === null) {
    try { fs.unlinkSync(KB_PATH); } catch {};
  } else {
    fs.mkdirSync(path.dirname(KB_PATH), { recursive: true });
    fs.writeFileSync(KB_PATH, content, "utf-8");
  }
}

function writeKB(entries) {
  fs.mkdirSync(path.dirname(KB_PATH), { recursive: true });
  fs.writeFileSync(KB_PATH, JSON.stringify(entries, null, 2), "utf-8");
}

async function withKB(fn) {
  const original = backupKB();
  try {
    await fn();
  } finally {
    restoreKB(original);
  }
}

describe("API", () => {
  test("executor endpoints reject unauthenticated command requests", async () => {
    for (const route of [
      "/api/executor/exec",
      "/api/executor/run-stream",
      "/api/pipeline/run-stream",
      "/api/pipeline/reset-lock",
      "/api/runner/start",
      "/api/runner/stop",
    ]) {
      const res = await request(app).post(route).send({ commands: ["whoami"] });
      assert.equal(res.status, 401, `${route} should require an administrator token`);
    }
  });

  test("requests from unapproved browser origins are rejected", async () => {
    const res = await request(app).get("/api/blackboard").set("Origin", "https://attacker.example");
    assert.equal(res.status, 403);
  });

  test("initial admin setup hashes password and disables repeat setup", async () => {
    const original = backupUsers();
    try {
      if (fs.existsSync(USERS_PATH)) fs.unlinkSync(USERS_PATH);
      const status = await request(app).get("/api/auth/status");
      assert.deepEqual(status.body, { setupRequired: true });

      const setup = await request(app).post("/api/auth/setup").send({
        username: "test-admin",
        password: "a-strong-test-password",
      });

      assert.equal(setup.status, 201);
      assert.ok(setup.body.token);
      const users = JSON.parse(fs.readFileSync(USERS_PATH, "utf-8"));
      assert.match(users[0].password, /^scrypt\$/);
      assert.notEqual(users[0].password, "a-strong-test-password");

      const login = await request(app).post("/api/auth/login").send({
        username: "test-admin",
        password: "a-strong-test-password",
      });
      assert.equal(login.status, 200);

      const secondSetup = await request(app).post("/api/auth/setup").send({
        username: "another-admin",
        password: "another-strong-password",
      });
      assert.equal(secondSetup.status, 409);

      const rejectedCommand = await request(app)
        .post("/api/executor/exec")
        .set("Authorization", `Bearer ${setup.body.token}`)
        .send({ commands: ["whoami"] });
      assert.equal(rejectedCommand.status, 400);

      const rejectedTraversal = await request(app)
        .post("/api/executor/exec")
        .set("Authorization", `Bearer ${setup.body.token}`)
        .send({ commands: ["npm test"], projectName: ".." });
      assert.equal(rejectedTraversal.status, 400);
    } finally {
      restoreUsers(original);
    }
  });

  test("user management stores salted password hashes", async () => {
    const created = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ username: "test-viewer", password: "viewer-test-password-123", role: "viewer" });
    assert.equal(created.status, 201);

    const stored = JSON.parse(fs.readFileSync(USERS_PATH, "utf-8"));
    const user = stored.find((entry) => entry.username === "test-viewer");
    assert.match(user.password, /^scrypt\$/);
    assert.notEqual(user.password, "viewer-test-password-123");

    const login = await request(app).post("/api/auth/login").send({
      username: "test-viewer",
      password: "viewer-test-password-123",
    });
    assert.equal(login.status, 200);

    const removed = await request(app)
      .delete(`/api/users/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    assert.equal(removed.status, 200);
  });

  test("GET /api/blackboard returns JSON with content string", async () => {
    const res = await request(app).get("/api/blackboard").set("Authorization", `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    assert.ok(typeof res.body.content === "string");
  });

  test("POST /api/chat without userInput returns 400", async () => {
    const res = await request(app).post("/api/chat").set("Authorization", `Bearer ${adminToken}`).send({});
    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  test("GET /api/models returns JSON with models array", async () => {
    const res = await request(app).get("/api/models").set("Authorization", `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.models));
  });

  test("POST /api/memory adds an entry and GET /api/memory returns it", async () => {
    await withKB(async () => {
      const payload = { type: "organizational", title: "Design tokens", content: "Use 8pt grid.", tags: ["design", "tokens"], projectName: "test-project", source: "system" };
      const create = await request(app).post("/api/memory").set("Authorization", `Bearer ${adminToken}`).send(payload);
      assert.equal(create.status, 201);
      assert.equal(create.body.type, "organizational");
      assert.equal(create.body.projectName, "test-project");

      const search = await request(app).get("/api/memory").set("Authorization", `Bearer ${adminToken}`).query({ q: "design tokens", type: "organizational", projectName: "test-project", limit: 5 });
      assert.equal(search.status, 200);
      assert.ok(Array.isArray(search.body.items));
      assert.equal(search.body.items.length, 1);
      assert.equal(search.body.items[0].content, "Use 8pt grid.");
    });
  });

  test("POST /api/messages adds a session message and DELETE /api/messages clears only session entries", async () => {
    await withKB(async () => {
      writeKB([
        { type: "organizational", title: "Brand voice", content: "Friendly but precise.", tags: ["brand"], projectName: null, source: "system", createdAt: new Date().toISOString() }
      ]);

      const postRes = await request(app).post("/api/messages").set("Authorization", `Bearer ${adminToken}`).send({ message: "User wants a banking dashboard.", agent: "research" });
      assert.equal(postRes.status, 201);
      assert.equal(postRes.body.type, "session");

      const beforeDelete = await request(app).get("/api/messages").set("Authorization", `Bearer ${adminToken}`);
      assert.equal(beforeDelete.status, 200);
      assert.equal(beforeDelete.body.length, 1);

      const deleteRes = await request(app).delete("/api/messages").set("Authorization", `Bearer ${adminToken}`);
      assert.equal(deleteRes.status, 200);
      assert.equal(deleteRes.body.ok, true);

      const afterDelete = await request(app).get("/api/messages").set("Authorization", `Bearer ${adminToken}`);
      assert.equal(afterDelete.status, 200);
      assert.equal(afterDelete.body.length, 0);

      const memoryDb = JSON.parse(fs.readFileSync(KB_PATH, "utf-8"));
      assert.equal(memoryDb.length, 1);
      assert.equal(memoryDb[0].type, "organizational");
    });
  });
});

// ── BUG CONDITION EXPLORATION ─────────────────────────────────────────
// Validates: Requirements 1.1, 1.2 (bugfix.md)
// Este test valida únicamente la ruta del proyecto real en este workspace.
// La única ruta que debe probarse aquí es `project`, porque es el directorio
// que existe en el workspace y contiene la aplicación backend a detectar.

describe("Bug Condition Exploration — ruta project", () => {
  test("project: detectAppConfig en ruta project devuelve configs no vacío", () => {
    const projectPath = path.join(VAULT_ROOT_PY, "project");
    const configs = detectAppConfig(projectPath);
    assert.ok(configs.length > 0, `Se esperaba al menos un config para ruta '${projectPath}', pero se obtuvo []`);
  });
});

// ── PRESERVATION PROPERTY TESTS ───────────────────────────────────────
// Validates: Requirements 3.1, 3.3 (bugfix.md)
// Estos tests DEBEN PASAR en código sin corregir — la lógica de stop y re-run
// usa `runningApps` directamente y NO construye `projectPath`, por lo que el bug
// de ruta no los afecta.

describe("Preservation — stop y re-run no cambian con el fix", () => {
  // Helper: inyecta un proceso falso en runningApps y lo limpia después del test
  function injectFakeApp(projectName, port = 3000) {
    const fakeProcess = {
      killed: false,
      kill(signal) { this.killed = true; },
    };
    runningApps.set(projectName, {
      process: fakeProcess,
      port,
      url: `http://localhost:${port}`,
      logs: [],
      cmd: "npm run dev",
      label: "fake · npm run dev",
    });
    return fakeProcess;
  }

  // Limpieza defensiva entre tests
  function cleanup(projectName) {
    runningApps.delete(projectName);
  }

  // ── Property 2a: Stop preservation ──────────────────────────────────
  // Para cualquier projectName presente en runningApps,
  // POST /api/runner/stop devuelve { ok: true } y elimina la entrada del mapa.

  test("stop: projectName='camila' en runningApps → { ok: true } y elimina entrada", async () => {
    const name = "camila";
    injectFakeApp(name, 3001);
    try {
      const res = await request(app).post("/api/runner/stop").set("Authorization", `Bearer ${adminToken}`).send({ projectName: name });
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.equal(runningApps.has(name), false, "runningApps debe eliminar la entrada tras stop");
    } finally {
      cleanup(name);
    }
  });

  test("stop: projectName='eduardo' en runningApps → { ok: true } y elimina entrada", async () => {
    const name = "eduardo";
    injectFakeApp(name, 3002);
    try {
      const res = await request(app).post("/api/runner/stop").set("Authorization", `Bearer ${adminToken}`).send({ projectName: name });
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.equal(runningApps.has(name), false, "runningApps debe eliminar la entrada tras stop");
    } finally {
      cleanup(name);
    }
  });

  test("stop: projectName con caracteres especiales en runningApps → { ok: true } y elimina entrada", async () => {
    const name = "my-project_v2";
    injectFakeApp(name, 3003);
    try {
      const res = await request(app).post("/api/runner/stop").set("Authorization", `Bearer ${adminToken}`).send({ projectName: name });
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.equal(runningApps.has(name), false, "runningApps debe eliminar la entrada tras stop");
    } finally {
      cleanup(name);
    }
  });

  // ── Property 2b: Re-run preservation ────────────────────────────────
  // Para cualquier projectName ya en runningApps,
  // POST /api/runner/start devuelve { ok: true, already: true, url: ... }
  // sin lanzar un nuevo proceso.

  test("re-run: projectName='camila' ya en runningApps → { ok: true, already: true, url }", async () => {
    const name = "camila-rerun-test";
    const port = 4001;
    injectFakeApp(name, port);
    try {
      const res = await request(app).post("/api/runner/start").set("Authorization", `Bearer ${adminToken}`).send({ projectName: name });
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.equal(res.body.already, true);
      assert.equal(res.body.url, `http://localhost:${port}`);
      // El proceso falso sigue en el mapa (no fue eliminado)
      assert.equal(runningApps.has(name), true, "runningApps debe conservar la entrada en re-run");
    } finally {
      cleanup(name);
    }
  });

  test("re-run: projectName='eduardo' ya en runningApps → { ok: true, already: true, url }", async () => {
    const name = "eduardo";
    const port = 4002;
    injectFakeApp(name, port);
    try {
      const res = await request(app).post("/api/runner/start").set("Authorization", `Bearer ${adminToken}`).send({ projectName: name });
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.equal(res.body.already, true);
      assert.equal(res.body.url, `http://localhost:${port}`);
      assert.equal(runningApps.has(name), true, "runningApps debe conservar la entrada en re-run");
    } finally {
      cleanup(name);
    }
  });

  test("re-run: projectName con espacios ya en runningApps → { ok: true, already: true, url }", async () => {
    const name = "mi proyecto";
    const port = 4003;
    injectFakeApp(name, port);
    try {
      const res = await request(app).post("/api/runner/start").set("Authorization", `Bearer ${adminToken}`).send({ projectName: name });
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.equal(res.body.already, true);
      assert.equal(res.body.url, `http://localhost:${port}`);
      assert.equal(runningApps.has(name), true, "runningApps debe conservar la entrada en re-run");
    } finally {
      cleanup(name);
    }
  });
});

// ── IMPROVE MODE UTILITIES ────────────────────────────────────────────
// Feature: pipeline-improve-existing

describe("hasExistingFiles", () => {
  test("directorio vacío → false", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hef-"));
    try { assert.equal(hasExistingFiles(tmp), false); }
    finally { fs.rmSync(tmp, { recursive: true }); }
  });

  test("directorio inexistente → false", () => {
    assert.equal(hasExistingFiles("/tmp/__nonexistent_kiro_test__"), false);
  });

  test("solo node_modules → false", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hef-"));
    fs.mkdirSync(path.join(tmp, "node_modules"));
    fs.writeFileSync(path.join(tmp, "node_modules", "pkg.js"), "x");
    try { assert.equal(hasExistingFiles(tmp), false); }
    finally { fs.rmSync(tmp, { recursive: true }); }
  });

  test("con al menos un archivo real → true", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hef-"));
    fs.writeFileSync(path.join(tmp, "index.js"), "console.log(1)");
    try { assert.equal(hasExistingFiles(tmp), true); }
    finally { fs.rmSync(tmp, { recursive: true }); }
  });
});

describe("getProjectFiles", () => {
  test("incluye archivos reales con formato ### EXISTING FILE:", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gpf-"));
    fs.writeFileSync(path.join(tmp, "index.js"), "const x = 1;");
    try {
      const out = getProjectFiles(tmp);
      assert.ok(out.includes("### EXISTING FILE: index.js"), "debe incluir encabezado");
      assert.ok(out.includes("const x = 1;"), "debe incluir contenido");
    } finally { fs.rmSync(tmp, { recursive: true }); }
  });

  test("excluye node_modules de la salida", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gpf-"));
    fs.mkdirSync(path.join(tmp, "node_modules"));
    fs.writeFileSync(path.join(tmp, "node_modules", "pkg.js"), "secret");
    fs.writeFileSync(path.join(tmp, "app.js"), "real");
    try {
      const out = getProjectFiles(tmp);
      assert.ok(!out.includes("node_modules"), "no debe incluir node_modules");
      assert.ok(out.includes("app.js"), "debe incluir archivos reales");
    } finally { fs.rmSync(tmp, { recursive: true }); }
  });

  test("respeta límite maxChars y añade nota de omisión", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gpf-"));
    // Crear archivos que superen el límite
    for (let i = 0; i < 5; i++) {
      fs.writeFileSync(path.join(tmp, `file${i}.js`), "x".repeat(20000));
    }
    try {
      const out = getProjectFiles(tmp, 50000);
      assert.ok(out.length <= 50000 + 200, "no debe superar maxChars significativamente");
      assert.ok(out.includes("Archivos omitidos"), "debe incluir nota de omisión");
    } finally { fs.rmSync(tmp, { recursive: true }); }
  });
});

// ── INBOUND MCP SERVER ────────────────────────────────────────────────
describe("Inbound MCP Server & Handlers", () => {
  test("getMcpHandlers returns registered core handlers", async () => {
    const { getMcpHandlers } = await import("./server.js");
    const handlers = getMcpHandlers();
    assert.ok(typeof handlers.run_pipeline === "function");
    assert.ok(typeof handlers.get_pipeline_state === "function");
    assert.ok(typeof handlers.reset_pipeline_lock === "function");
    assert.ok(typeof handlers.get_blackboard === "function");
    assert.ok(typeof handlers.chat_agent === "function");
    assert.ok(typeof handlers.search_memory === "function");
    assert.ok(typeof handlers.add_memory === "function");
  });

  test("get_blackboard returns blackboard content string", async () => {
    const { getMcpHandlers } = await import("./server.js");
    const handlers = getMcpHandlers();
    const bb = handlers.get_blackboard();
    assert.ok(typeof bb.content === "string");
  });

  test("get_pipeline_state and reset_pipeline_lock work", async () => {
    const { getMcpHandlers } = await import("./server.js");
    const handlers = getMcpHandlers();
    const state = handlers.get_pipeline_state();
    assert.equal(typeof state.locked, "boolean");

    const reset = handlers.reset_pipeline_lock();
    assert.equal(reset.ok, true);
  });

  test("search_memory & add_memory work via MCP handlers", async () => {
    await withKB(async () => {
      const { getMcpHandlers } = await import("./server.js");
      const handlers = getMcpHandlers();
      const addRes = handlers.add_memory({
        type: "session",
        title: "MCP Test",
        content: "Testing MCP memory tool",
        tags: ["mcp", "test"],
      });
      assert.equal(addRes.ok, true);
      assert.equal(addRes.entry.title, "MCP Test");

      const searchRes = handlers.search_memory({ query: "Testing MCP memory", type: "session" });
      assert.ok(Array.isArray(searchRes.results));
      assert.equal(searchRes.results.length, 1);
      assert.equal(searchRes.results[0].title, "MCP Test");
    });
  });

  test("GET /mcp endpoint responds without crashing", async () => {
    const res = await request(app).get("/mcp").set("Authorization", `Bearer ${adminToken}`);
    // MCP Streamable HTTP might return 400/404 or 405 if unsupported GET method without session headers, but shouldn't 500
    assert.notEqual(res.status, 500);
  });
});

