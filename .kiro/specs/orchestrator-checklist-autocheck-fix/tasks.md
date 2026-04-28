# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Fin de streaming del orquestador modifica el checklist
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: Scope the property to the concrete failing case — simular `step_done` con `role: "orquestador"` sobre cualquier estado inicial del checklist
  - Simular el evento `step_done` con `{ role: "orquestador", type: "step_done" }` sobre el handler/useEffect que actualiza el checklist
  - El test aserta que `checklistAfter === checklistBefore` (el checklist NO debe cambiar)
  - Run test on UNFIXED code
  - **EXPECTED OUTCOME**: Test FAILS — el checklist cambia de `[{checked: false}]` a `[{checked: true}]`, confirmando el bug
  - Document counterexamples found (e.g., `step_done` con `role: "orquestador"` cambia el checklist de `false` a `true`)
  - _Requirements: 1.1, 1.2_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Comportamiento del checklist ante acciones no-orquestador
  - **IMPORTANT**: Follow observation-first methodology
  - Observe: click manual del usuario sobre un ítem → `checklist[i].checked` cambia correctamente en código sin corregir
  - Observe: `step_done` con `role: "arquitectura"` → checklist no cambia en código sin corregir
  - Observe: `step_done` con `role: "implementacion"` → checklist no cambia en código sin corregir
  - Observe: evento `done` del pipeline → checklist no cambia en código sin corregir
  - Write property-based test: para todo evento con `role !== "orquestador"` (o acción manual), el resultado del sistema fijado es idéntico al del sistema original
  - Verify tests PASS on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS — confirma el baseline de comportamiento a preservar
  - _Requirements: 3.1, 3.2, 3.3_

- [x] 3. Fix: añadir guarda `role !== "orquestador"` en el handler del checklist

  - [x] 3.1 Localizar el punto exacto donde se dispara la actualización del checklist
    - Buscar en `project/frontend/src/components/Chat.jsx` todos los `useEffect` y handlers que llamen a funciones de actualización del checklist
    - Buscar llamadas a `updateChecklist`, `setChecklist`, o equivalentes dentro de bloques `step_done`, `stream_end`, o `finally`
    - Identificar si la causa raíz es un `useEffect` sobre `activeAgentId`, un handler de `step_done`, o el bloque `finally` de `runPipeline`/`runExecutor`
    - _Bug_Condition: isBugCondition(event) donde event.agentRole === "orquestador" AND event.type IN ["step_done", "stream_end", "finally_block"]_
    - _Requirements: 1.1, 1.2_

  - [x] 3.2 Implementar la guarda de rol
    - Añadir condición `event.role !== "orquestador"` (o equivalente según la variable disponible) antes de cualquier llamada que modifique el checklist al finalizar el streaming
    - Ejemplo: cambiar `if (event.type === "step_done") { updateChecklist(taskId, true); }` por `if (event.type === "step_done" && event.role !== "orquestador") { updateChecklist(taskId, true); }`
    - Si la causa raíz está en el bloque `finally`, añadir la misma guarda o eliminar la llamada si no corresponde
    - NO tocar la función que responde a clicks manuales del usuario sobre el checklist
    - _Bug_Condition: isBugCondition(event) from design_
    - _Expected_Behavior: checklistAfter === checklistBefore cuando isBugCondition(event) es true_
    - _Preservation: acciones manuales y fin de streaming de otros agentes deben producir el mismo resultado que antes del fix_
    - _Requirements: 2.1, 2.2, 3.1, 3.2, 3.3_

  - [x] 3.3 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Fin de streaming del orquestador no modifica el checklist
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - The test from task 1 encodes the expected behavior
    - Run bug condition exploration test from step 1
    - **EXPECTED OUTCOME**: Test PASSES — confirma que el bug está corregido
    - _Requirements: 2.1, 2.2_

  - [x] 3.4 Verify preservation tests still pass
    - **Property 2: Preservation** - Comportamiento del checklist ante acciones no-orquestador
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run preservation property tests from step 2
    - **EXPECTED OUTCOME**: Tests PASS — confirma que no hay regresiones
    - Confirm all tests still pass after fix (no regressions)

- [x] 4. Checkpoint - Ensure all tests pass
  - Asegurar que todos los tests pasan. Consultar al usuario si surgen dudas.
