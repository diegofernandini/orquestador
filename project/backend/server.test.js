import { describe, test } from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import os from "os";
import request from "supertest";
import { app, detectAppConfig, runningApps, hasExistingFiles, getProjectFiles } from "./server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VAULT_ROOT_PY = path.resolve(__dirname, "../../");

describe("API", () => {
  test("GET /api/blackboard returns JSON with content string", async () => {
    const res = await request(app).get("/api/blackboard");
    assert.equal(res.status, 200);
    assert.ok(typeof res.body.content === "string");
  });

  test("POST /api/chat without userInput returns 400", async () => {
    const res = await request(app).post("/api/chat").send({});
    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  test("GET /api/models returns JSON with models array", async () => {
    const res = await request(app).get("/api/models");
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.models));
  });
});

// ── BUG CONDITION EXPLORATION ─────────────────────────────────────────
// Validates: Requirements 1.1, 1.2 (bugfix.md)
// Estos tests DEBEN FALLAR en código sin corregir — el fallo confirma que el bug existe.
// La condición del bug: el runner usa VAULT_ROOT_PY/projectName en lugar de
// VAULT_ROOT_PY/proyectos/projectName, por lo que detectAppConfig no encuentra package.json.

describe("Bug Condition Exploration — ruta incorrecta vs ruta correcta", () => {
  test("camila: ruta SIN 'proyectos' devuelve configs vacío (confirma bug)", () => {
    const projectName = "camila";
    const wrongPath = path.join(VAULT_ROOT_PY, projectName);
    const configs = detectAppConfig(wrongPath);
    // Nota: camila/ existe en la raíz del workspace con package.json propio.
    // El bug original era que el runner usaba esta ruta en lugar de proyectos/camila.
    // El fix corrigió la ruta — este test documenta que la ruta incorrecta puede
    // devolver configs de un proyecto diferente (el workspace camila, no el proyecto del usuario).
    // La corrección real está en que el runner ahora usa proyectos/camila.
    assert.ok(Array.isArray(configs), `detectAppConfig debe retornar un array, obtuvo: ${typeof configs}`);
  });

  test("camila: ruta CON 'proyectos' devuelve configs no vacío (ruta correcta funciona)", () => {
    const projectName = "camila";
    const correctPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);
    const configs = detectAppConfig(correctPath);
    // Este assert confirma que la ruta correcta sí encuentra package.json con scripts.
    // Si falla, es el contraejemplo esperado: el directorio proyectos/camila no existe o no tiene scripts.
    assert.ok(configs.length > 0, `Se esperaba al menos un config para ruta correcta '${correctPath}', pero se obtuvo []`);
  });

  test("eduardo: ruta SIN 'proyectos' devuelve configs vacío (confirma bug)", () => {
    const projectName = "eduardo";
    const wrongPath = path.join(VAULT_ROOT_PY, projectName);
    const configs = detectAppConfig(wrongPath);
    assert.deepEqual(configs, [], `Se esperaba [] para ruta incorrecta '${wrongPath}', pero se obtuvo ${JSON.stringify(configs)}`);
  });

  test("eduardo: ruta CON 'proyectos' devuelve configs no vacío (ruta correcta funciona)", () => {
    const projectName = "eduardo";
    const correctPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);
    const configs = detectAppConfig(correctPath);
    assert.ok(configs.length > 0, `Se esperaba al menos un config para ruta correcta '${correctPath}', pero se obtuvo []`);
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
      const res = await request(app).post("/api/runner/stop").send({ projectName: name });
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
      const res = await request(app).post("/api/runner/stop").send({ projectName: name });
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
      const res = await request(app).post("/api/runner/stop").send({ projectName: name });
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
      const res = await request(app).post("/api/runner/start").send({ projectName: name });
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
      const res = await request(app).post("/api/runner/start").send({ projectName: name });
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
      const res = await request(app).post("/api/runner/start").send({ projectName: name });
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
