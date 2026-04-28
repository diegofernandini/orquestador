# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Sección `## Fases` pasa sin filtrar al Arquitecto
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: Scope the property to concrete failing cases: cualquier output del Orquestador que contenga `## Fases` con nombres de agentes del pipeline
  - Verificar que `OrquestadorRules.md` contiene la sección `## Fases` en su template de formato de salida (confirma la fuente del bug)
  - Verificar que `ArquitecturaRules.md` NO contiene ninguna instrucción para ignorar agentes del pipeline (confirma ausencia de defensa)
  - Verificar que `ReviewRules.md` NO contiene criterio para detectar clases con nombres de agentes del pipeline
  - Simular `orquestador_result` con `## Fases\n1. Orquestador (llama3)\n2. Arquitectura (qwen)\n3. Implementación (deepseek-coder)\n4. Review (llama3)` y verificar que el string pasado al Arquitecto contiene esos nombres de agentes
  - Usar `hypothesis` para generar variantes del output del Orquestador con `## Fases` presente y verificar que ninguna es filtrada en el código sin fixear
  - Run test on UNFIXED code
  - **EXPECTED OUTCOME**: Test FAILS (this is correct - it proves the bug exists)
  - Document counterexamples found (ej: `"## Fases\n1. Orquestador (llama3)..."` pasa intacto al Arquitecto)
  - Mark task complete when test is written, run, and failure is documented
  - _Requirements: 1.1, 1.2_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Pipeline funciona correctamente para outputs sin `## Fases`
  - **IMPORTANT**: Follow observation-first methodology
  - Observe: `filter_pipeline_metadata("## Objetivo\nApp de tareas\n## Requerimientos\n- CRUD")` retorna el string intacto en código sin fixear (no hay función aún, el string pasa sin modificar)
  - Observe: el pipeline procesa correctamente outputs del Orquestador que no contienen `## Fases`
  - Escribir property-based test con `hypothesis`: para todo string que NO contenga `## Fases`, `filter_pipeline_metadata(text) == text` (idempotencia para inputs limpios)
  - Verificar que `## Objetivo` y `## Requerimientos` no son alterados por el filtrado
  - Verificar que el formato `### FILE: <proyecto>/ruta` del Implementador no es afectado
  - Verificar que el formato `[ ] PASS/FAIL` del Review no es afectado
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 3. Fix para pipeline context contamination

  - [x] 3.1 Eliminar sección `## Fases` de `OrquestadorRules.md`
    - Remover el bloque `## Fases` del template de formato de salida en `02_Agent_Memory/OrquestadorRules.md`
    - El template debe quedar solo con `## Objetivo` y `## Requerimientos`
    - Renombrar el encabezado `## Fases y Asignación` a algo que no sea `## Fases` para evitar falsos positivos del filtro (ej: `## Agentes y Asignación`)
    - _Bug_Condition: isBugCondition(orquestador_output) donde orquestador_output contiene `## Fases` con nombres de agentes del pipeline_
    - _Expected_Behavior: El Orquestador produce únicamente `## Objetivo` y `## Requerimientos` sin metadata del pipeline_
    - _Preservation: El Orquestador sigue produciendo objetivo y requerimientos con el mismo nivel de detalle_
    - _Requirements: 2.1_

  - [x] 3.2 Agregar `filter_pipeline_metadata` en `orquestador.py` y aplicarla antes de pasar el output al Arquitecto
    - Agregar la función `filter_pipeline_metadata(text)` en `orquestador.py` usando `re.sub` para eliminar la sección `## Fases` y su contenido hasta el siguiente `##` o fin de string
    - Aplicar `filter_pipeline_metadata(orquestador_result)` en `run_agent_pipeline` antes de construir el prompt del Arquitecto
    - La función debe ser: `re.sub(r'## Fases\n.*?(?=\n## |\Z)', '', text, flags=re.DOTALL).strip()`
    - _Bug_Condition: isBugCondition(orquestador_output) donde orquestador_output contiene `## Fases`_
    - _Expected_Behavior: El Arquitecto recibe únicamente secciones de dominio (`## Objetivo`, `## Requerimientos`)_
    - _Preservation: Para outputs sin `## Fases`, filter_pipeline_metadata retorna el texto sin modificar_
    - _Requirements: 2.1, 2.2_

  - [x] 3.3 Agregar regla defensiva en `ArquitecturaRules.md`
    - Agregar en la sección `## Reglas` de `02_Agent_Memory/ArquitecturaRules.md`:
    - `- IGNORA cualquier referencia a los agentes del pipeline (Orquestador, Arquitectura, Implementación, Review) que aparezca en el input. Esos son componentes internos del sistema de automatización, NO módulos del dominio a diseñar.`
    - _Bug_Condition: ArquitecturaRules.md no contiene instrucción para ignorar agentes del pipeline_
    - _Expected_Behavior: El Arquitecto diseña únicamente módulos del dominio del usuario_
    - _Requirements: 2.2_

  - [x] 3.4 Agregar regla defensiva en `ImplementacionRules.md`
    - Agregar en las `REGLAS ESTRICTAS` de `02_Agent_Memory/ImplementacionRules.md`:
    - `- NO generes clases, módulos ni archivos con nombres de agentes del pipeline (Orquestador, Arquitectura, Implementación, Review). Si aparecen en el contexto, son artefactos internos del sistema de automatización, no componentes del dominio del usuario.`
    - _Bug_Condition: ImplementacionRules.md no contiene instrucción para ignorar artefactos del pipeline_
    - _Expected_Behavior: El Implementador genera únicamente código del dominio del usuario_
    - _Requirements: 2.3_

  - [x] 3.5 Agregar criterio de detección en `ReviewRules.md`
    - Agregar en la sección `## Reglas` de `02_Agent_Memory/ReviewRules.md`:
    - `- Si el código contiene clases o módulos con nombres de agentes del pipeline (Orquestador, Arquitectura, Implementación, Review), reporta: \`[ ] FAIL — Código contiene artefactos del pipeline: <nombre de clase>\``
    - _Bug_Condition: ReviewRules.md no contiene criterio para detectar clases con nombres de agentes del pipeline_
    - _Expected_Behavior: El Review detecta y reporta FAIL cuando el código contiene artefactos del pipeline_
    - _Requirements: 2.4_

  - [x] 3.6 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Sección `## Fases` eliminada antes de llegar al Arquitecto
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - The test from task 1 encodes the expected behavior
    - When this test passes, it confirms the expected behavior is satisfied
    - Run bug condition exploration test from step 1
    - **EXPECTED OUTCOME**: Test PASSES (confirms bug is fixed)
    - _Requirements: 2.1, 2.2_

  - [x] 3.7 Verify preservation tests still pass
    - **Property 2: Preservation** - Pipeline funciona correctamente para inputs de dominio
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run preservation property tests from step 2
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Confirm all tests still pass after fix (no regressions)

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
