# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - System Prompts Divergen de Rules.md
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: Para este bug determinístico, scope the property a los 4 agentes concretos: comparar cada `sys_prompt` hardcodeado en `run_agent_pipeline` contra el contenido del `Rules.md` correspondiente
  - Test: leer `orquestador.py` y extraer los strings de system prompt usados para Arquitectura, Implementación y Review; leer los archivos `02_Agent_Memory/ArquitecturaRules.md`, `ImplementacionRules.md`, `ReviewRules.md`; afirmar que cada par es igual
  - El test también verifica que el prompt del Orquestador NO contiene la concatenación `"\n\nINSTRUCCIÓN: Descompón..."` inline
  - Run test on UNFIXED code
  - **EXPECTED OUTCOME**: Test FAILS (confirma que los prompts inline divergen de los Rules.md — el bug existe)
  - Document counterexamples found (ej: `arq_sys_prompt != ArquitecturaRules.md`, `rev_sys_prompt != ReviewRules.md`)
  - Mark task complete when test is written, run, and failure is documented
  - _Requirements: 1.5_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Pipeline Behavior Unchanged
  - **IMPORTANT**: Follow observation-first methodology
  - Observe behavior on UNFIXED code for non-buggy inputs (todo lo que no sea la construcción del system prompt)
  - Observe: `extract_and_save_files` con output que contiene `### FILE: proyecto/ruta.ext` guarda el archivo en disco
  - Observe: `load_blackboard_state` con blackboard que tiene secciones `## 1.`–`## 4.` retorna dict con 4 claves no nulas
  - Observe: `is_execution_intent("levanta el servidor")` retorna `True`
  - Observe: `is_execution_intent("crea una app")` retorna `False`
  - Write property-based tests:
    - Para cualquier output con N bloques `### FILE:`, `extract_and_save_files` crea exactamente N archivos en disco
    - Para cualquier blackboard con las 4 secciones `## 1.`–`## 4.`, `load_blackboard_state` retorna dict con las 4 claves
    - Para cualquier input con keyword de ejecución, `is_execution_intent` retorna `True`
  - Verify tests pass on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (confirma baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 3. Fix: reemplazar system prompts inline por carga dinámica desde Rules.md

  - [x] 3.1 Agregar sección de formato de salida a OrquestadorRules.md
    - Añadir sección `## Formato de Salida` que especifique encabezados `##` para Objetivo, Requerimientos y Fases
    - Mover la instrucción "Descompón la tarea en requerimientos claros" al archivo (eliminar la necesidad de concatenación inline)
    - _Bug_Condition: isBugCondition({agent: "orquestador", prompt_used: system_prompt + inline_concat}) → True porque prompt_used != OrquestadorRules.md_
    - _Expected_Behavior: system_prompt pasado a query_ollama == READ_FILE("OrquestadorRules.md") sin concatenaciones_
    - _Preservation: La secuencia de 4 agentes y la estructura del blackboard no cambian_
    - _Requirements: 2.1, 2.5_

  - [x] 3.2 Agregar sección de formato de salida a ArquitecturaRules.md
    - Ampliar la regla "Formato de salida: encabezados + listas" con ejemplos concretos de encabezados `##` y listas `-`
    - Especificar que NO se escribe código, solo estructura de archivos, patrones y módulos
    - _Bug_Condition: isBugCondition({agent: "arquitectura", prompt_used: arq_sys_prompt_hardcoded}) → True_
    - _Expected_Behavior: system_prompt == READ_FILE("ArquitecturaRules.md")_
    - _Requirements: 2.2, 2.5_

  - [x] 3.3 Agregar sección de formato de salida obligatorio a ImplementacionRules.md
    - Especificar el formato exacto `### FILE: <proyecto>/ruta/archivo.ext` seguido de bloque de código con lenguaje
    - Incluir ejemplo de formato válido para que el LLM lo siga sin ambigüedad
    - _Bug_Condition: isBugCondition({agent: "implementacion", prompt_used: imp_sys_prompt_hardcoded}) → True_
    - _Expected_Behavior: system_prompt == READ_FILE("ImplementacionRules.md") + inyección de project_name_
    - _Requirements: 2.3, 2.5_

  - [x] 3.4 Reforzar regla de salida en ReviewRules.md
    - Hacer explícita la prohibición de texto libre, prosa o resúmenes adicionales
    - Especificar que CADA línea no vacía debe ser `[ ] PASS` o `[ ] FAIL — <motivo>`, sin excepciones
    - _Bug_Condition: isBugCondition({agent: "review", prompt_used: rev_sys_prompt_hardcoded}) → True_
    - _Expected_Behavior: system_prompt == READ_FILE("ReviewRules.md"); output cumple patrón `\[ \] (PASS|FAIL.*)` por línea_
    - _Requirements: 2.4, 2.5_

  - [x] 3.5 Crear función `load_agent_rules(agent_name)` en orquestador.py
    - Implementar función que carga `02_Agent_Memory/<agent_name>Rules.md` y retorna su contenido como string
    - Manejar `FileNotFoundError` con mensaje claro y `sys.exit(1)` (consistente con `load_system_prompt`)
    - _Requirements: 2.5_

  - [x] 3.6 Reemplazar system prompts hardcodeados en `run_agent_pipeline`
    - Reemplazar `arq_sys_prompt` inline → `load_agent_rules("Arquitectura")`
    - Reemplazar `imp_sys_prompt` inline → `load_agent_rules("Implementacion")` con inyección de `project_name` para el formato `### FILE:`
    - Reemplazar `rev_sys_prompt` inline → `load_agent_rules("Review")`
    - Eliminar la concatenación `"\n\nINSTRUCCIÓN: Descompón..."` del Orquestador (ya estará en el archivo)
    - _Bug_Condition: isBugCondition(agent_call) donde system_prompt_used != rules_content_
    - _Expected_Behavior: para todo agente en [orquestador, arquitectura, implementacion, review], system_prompt_used == READ_FILE(rules_file_path)_
    - _Preservation: extract_and_save_files, load_blackboard_state, is_execution_intent y estructura del blackboard no cambian_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 3.7 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - System Prompts Cargados desde Rules.md
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - The test from task 1 encodes the expected behavior: cada system_prompt == contenido del Rules.md correspondiente
    - Run bug condition exploration test from step 1
    - **EXPECTED OUTCOME**: Test PASSES (confirma que los prompts inline fueron eliminados y se carga desde Rules.md)
    - _Requirements: 2.5_

  - [x] 3.8 Verify preservation tests still pass
    - **Property 2: Preservation** - Pipeline Behavior Unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run preservation property tests from step 2
    - **EXPECTED OUTCOME**: Tests PASS (confirma que extract_and_save_files, load_blackboard_state e is_execution_intent no tienen regresiones)
    - Confirm all tests still pass after fix (no regressions)

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
