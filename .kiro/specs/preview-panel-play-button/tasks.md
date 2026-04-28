# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Runner resuelve ruta sin segmento proyectos/
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: Scope the property to the concrete failing cases: projectName="camila" and projectName="eduardo"
  - In `project/backend/server.test.js`, call `detectAppConfig(path.join(VAULT_ROOT_PY, projectName))` (ruta sin "proyectos") and assert it returns an empty array — confirming the bug
  - Also assert that `detectAppConfig(path.join(VAULT_ROOT_PY, "proyectos", projectName))` returns a non-empty array — confirming the correct path works
  - Run test on UNFIXED code: the first assertion passes (bug confirmed), the second may fail if the directory doesn't exist yet
  - **EXPECTED OUTCOME**: Test FAILS when asserting the correct path returns configs (proves the bug exists)
  - Document counterexamples found: e.g., `detectAppConfig(".../camila")` returns `[]` instead of configs
  - Mark task complete when test is written, run, and failure is documented
  - _Requirements: 1.1, 1.2_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Stop y re-run no cambian con el fix
  - **IMPORTANT**: Follow observation-first methodology
  - Observe behavior on UNFIXED code for non-buggy inputs (stop and re-run logic uses `runningApps` map, not `projectPath`)
  - Write property-based tests in `project/backend/server.test.js`:
    - For any `projectName` present in `runningApps`, `POST /api/runner/stop` returns `{ ok: true }` and removes the entry from the map
    - For any `projectName` already in `runningApps`, `POST /api/runner/start` returns `{ ok: true, already: true, url: ... }` without spawning a new process
  - Verify tests PASS on UNFIXED code (stop/re-run logic doesn't depend on projectPath construction)
  - **EXPECTED OUTCOME**: Tests PASS (confirms baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.3_

- [x] 3. Fix: agregar segmento "proyectos" en construcción de projectPath

  - [x] 3.1 Implement the fix in project/backend/server.js
    - `/api/runner/configs/:project`: cambiar `path.join(VAULT_ROOT_PY, req.params.project)` → `path.join(VAULT_ROOT_PY, "proyectos", req.params.project)`
    - `/api/runner/start`: cambiar `path.join(VAULT_ROOT_PY, projectName)` → `path.join(VAULT_ROOT_PY, "proyectos", projectName)`
    - `/api/executor/run-stream`: cambiar `path.join(VAULT_ROOT_PY, projectName)` → `path.join(VAULT_ROOT_PY, "proyectos", projectName)`
    - `/api/executor/exec`: cambiar `path.join(VAULT_ROOT_PY, projectName)` → `path.join(VAULT_ROOT_PY, "proyectos", projectName)`
    - NO modificar `/api/pipeline/run-stream` — usa `baseDir = VAULT_ROOT_PY` intencionalmente para generar proyectos en raíz
    - _Bug_Condition: isBugCondition(projectName, resolvedPath) where resolvedPath != path.join(VAULT_ROOT_PY, "proyectos", projectName)_
    - _Expected_Behavior: projectPath = path.join(VAULT_ROOT_PY, "proyectos", projectName) en los 4 endpoints afectados_
    - _Preservation: stop y re-run leen runningApps directamente, no construyen projectPath — no se ven afectados_
    - _Requirements: 2.1, 2.2, 1.1, 1.2_

  - [x] 3.2 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Runner resuelve ruta con subdirectorio proyectos/
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - The test from task 1 encodes the expected behavior: `detectAppConfig(path.join(VAULT_ROOT_PY, "proyectos", projectName))` returns non-empty configs
    - Run bug condition exploration test from step 1
    - **EXPECTED OUTCOME**: Test PASSES (confirms bug is fixed)
    - _Requirements: 2.1, 2.2_

  - [x] 3.3 Verify preservation tests still pass
    - **Property 2: Preservation** - Stop y re-run sin cambios
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run preservation property tests from step 2
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Confirm stop and re-run behavior is identical before and after fix

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
