# Agent Output Markdown Format — Bugfix Design

## Overview

Los agentes del pipeline (Orquestador, Arquitectura, Implementación, Review) producen outputs con formato markdown inconsistente porque `orquestador.py` usa system prompts hardcodeados inline que divergen de los archivos `02_Agent_Memory/*.md`. Ninguno de esos prompts inline define un formato de salida uniforme ni coincide con las reglas ya documentadas.

La estrategia de fix es eliminar todos los system prompts inline de `orquestador.py` y reemplazarlos por la carga dinámica del archivo `02_Agent_Memory/<Agente>Rules.md` correspondiente, añadiendo en cada archivo Rules.md la sección de formato de salida que falta.

---

## Glossary

- **Bug_Condition (C)**: La condición que activa el bug — cuando `orquestador.py` invoca a un agente usando un system prompt inline en lugar del contenido de su archivo `Rules.md`
- **Property (P)**: El comportamiento correcto — cada agente recibe como system prompt el contenido íntegro de su `Rules.md`, que incluye la especificación de formato de salida
- **Preservation**: El comportamiento del pipeline que no debe cambiar: secuencia de 4 agentes, autoguardado de archivos, reanudación desde blackboard, routing al Ejecutador
- **`run_agent_pipeline`**: Función en `orquestador.py` que orquesta la cadena de 4 agentes secuencialmente
- **`query_ollama`**: Función en `orquestador.py` que envía `system_prompt` + `user_input` al modelo LLM
- **`load_blackboard_state`**: Función que parsea el blackboard usando el patrón `## \d+\.` para recuperar fases previas
- **`extract_and_save_files`**: Función que detecta el patrón `### FILE: <proyecto>/ruta` en el output de Implementación y guarda los archivos en disco

---

## Bug Details

### Bug Condition

El bug se manifiesta cuando `run_agent_pipeline` construye el system prompt de cada agente usando strings literales hardcodeados en lugar de leer el archivo `02_Agent_Memory/<Agente>Rules.md`. Esto produce dos efectos: (1) las instrucciones de formato no coinciden con las reglas documentadas, y (2) los agentes no tienen una especificación de formato de salida clara, generando outputs inconsistentes.

**Formal Specification:**
```
FUNCTION isBugCondition(agent_call)
  INPUT: agent_call de tipo {agent_name, system_prompt_used, rules_file_path}
  OUTPUT: boolean

  rules_content := READ_FILE(rules_file_path)

  RETURN system_prompt_used != rules_content
         AND agent_name IN ['orquestador', 'arquitectura', 'implementacion', 'review']
END FUNCTION
```

### Examples

- **Arquitectura**: `orquestador.py` usa `arq_sys_prompt` hardcodeado ("Eres el Agente de Arquitectura...") en lugar de `ArquitecturaRules.md`. El output carece de la estructura de encabezados definida en las reglas.
- **Implementación**: `imp_sys_prompt` hardcodeado incluye el formato `### FILE:` pero no coincide con `ImplementacionRules.md`, que no define ningún formato de salida. El agente a veces omite el prefijo.
- **Review**: `rev_sys_prompt` hardcodeado dice "da un resumen final" en lugar de seguir `ReviewRules.md`, que exige exclusivamente `[ ] PASS` / `[ ] FAIL — <motivo>`. El output es texto libre.
- **Orquestador**: El prompt se carga desde `OrquestadorRules.md` pero se le concatena `"\n\nINSTRUCCIÓN: Descompón..."` inline, sobreescribiendo parcialmente las reglas.

---

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- El pipeline debe continuar ejecutando los 4 agentes en secuencia (Orquestador → Arquitectura → Implementación → Review)
- `extract_and_save_files` debe continuar detectando `### FILE: <proyecto>/ruta` y guardando archivos en disco
- `load_blackboard_state` debe continuar parseando el blackboard con el patrón `## \d+\.` para reanudación
- El routing al Agente Ejecutador mediante `is_execution_intent` no debe verse afectado
- La estructura final del blackboard (`## 1.`, `## 2.`, `## 3.`, `## 4.`) debe preservarse

**Scope:**
Todo input que no involucre la construcción del system prompt de un agente debe quedar completamente inalterado. Esto incluye:
- La lógica de reanudación desde blackboard
- La detección de intención de ejecución
- El flujo de confirmación de comandos del Ejecutador
- La función `clean_markdown` y el manejo de streaming

---

## Hypothesized Root Cause

1. **System prompts inline en `run_agent_pipeline`**: Los prompts de Arquitectura, Implementación y Review están hardcodeados como strings locales dentro de la función, ignorando los archivos `Rules.md`. Solo el Orquestador carga su archivo, pero lo contamina con una instrucción inline concatenada.

2. **Archivos Rules.md sin sección de formato de salida**: `ImplementacionRules.md` no especifica el formato `### FILE:`. `OrquestadorRules.md` no define la estructura de encabezados `##`. Sin esa especificación en el prompt, el LLM produce formato libre.

3. **Divergencia acumulada**: Al editar `orquestador.py` directamente para ajustar comportamientos, los prompts inline divergieron de los `Rules.md` sin que nadie actualizara ambos en sincronía.

4. **Sin validación de formato en el pipeline**: No existe ninguna función que verifique el formato del output antes de escribirlo en el blackboard, por lo que los outputs malformados pasan silenciosamente.

---

## Correctness Properties

Property 1: Bug Condition — System Prompts Cargados desde Rules.md

_For any_ invocación de `query_ollama` para los agentes Orquestador, Arquitectura, Implementación o Review, el `system_prompt` pasado SHALL ser igual al contenido del archivo `02_Agent_Memory/<Agente>Rules.md` correspondiente (sin concatenaciones inline que lo alteren).

**Validates: Requirements 2.5**

Property 2: Bug Condition — Formato de Output de Implementación

_For any_ output generado por el agente de Implementación que contenga al menos un bloque de código, el output SHALL contener el prefijo `### FILE: <proyecto>/ruta/archivo.ext` inmediatamente antes de cada bloque de código.

**Validates: Requirements 2.3**

Property 3: Bug Condition — Formato de Output de Review

_For any_ output generado por el agente de Review, cada línea no vacía SHALL coincidir con el patrón `\[ \] (PASS|FAIL)` o ser parte del encabezado de sección, sin texto libre adicional.

**Validates: Requirements 2.4**

Property 4: Preservation — extract_and_save_files con formato correcto

_For any_ output de Implementación que contenga el formato `### FILE:` correcto, la función `extract_and_save_files` SHALL continuar creando los archivos en disco exactamente como lo hacía antes del fix.

**Validates: Requirements 3.2**

Property 5: Preservation — Estructura del blackboard para reanudación

_For any_ ejecución completa del pipeline, el contenido escrito en el blackboard SHALL contener exactamente las secciones `## 1.`, `## 2.`, `## 3.`, `## 4.` de forma que `load_blackboard_state` pueda parsearlas correctamente.

**Validates: Requirements 3.3, 3.5**

---

## Fix Implementation

### Changes Required

Asumiendo que el análisis de causa raíz es correcto:

**Archivo 1**: `02_Agent_Memory/OrquestadorRules.md`

**Cambios específicos**:
1. **Agregar sección de formato de salida**: Añadir una sección `## Formato de Salida` que especifique encabezados `##` para Objetivo, Requerimientos y Fases.
2. **Eliminar necesidad de instrucción inline**: La instrucción "Descompón la tarea en requerimientos claros" debe estar en el archivo, no concatenada en `orquestador.py`.

**Archivo 2**: `02_Agent_Memory/ArquitecturaRules.md`

**Cambios específicos**:
1. **Agregar sección de formato de salida**: Especificar que el output usa encabezados `##` y listas con guiones `-` para estructura de archivos, patrones y módulos. (La regla "Formato de salida: encabezados + listas" ya existe pero es insuficiente — ampliarla con ejemplos concretos.)

**Archivo 3**: `02_Agent_Memory/ImplementacionRules.md`

**Cambios específicos**:
1. **Agregar sección de formato de salida obligatorio**: Especificar el formato exacto `### FILE: <proyecto>/ruta/archivo.ext` seguido de bloque de código con lenguaje especificado.
2. **Incluir ejemplo de formato válido** para que el LLM lo siga sin ambigüedad.

**Archivo 4**: `02_Agent_Memory/ReviewRules.md`

**Cambios específicos**:
1. **Reforzar la regla de salida**: La regla ya existe ("lista de `[ ] PASS` o `[ ] FAIL — <motivo>`") pero debe ser más explícita: prohibir texto libre, prosa o resúmenes adicionales.

**Archivo 5**: `orquestador.py` — función `run_agent_pipeline`

**Cambios específicos**:
1. **Crear función `load_agent_rules(agent_name)`**: Carga el archivo `02_Agent_Memory/<AgentName>Rules.md` y retorna su contenido como string.
2. **Reemplazar `arq_sys_prompt` hardcodeado**: Usar `load_agent_rules("Arquitectura")` en lugar del string inline.
3. **Reemplazar `imp_sys_prompt` hardcodeado**: Usar `load_agent_rules("Implementacion")` + inyección del `project_name` para el formato `### FILE:`.
4. **Reemplazar `rev_sys_prompt` hardcodeado**: Usar `load_agent_rules("Review")` en lugar del string inline.
5. **Limpiar la concatenación inline del Orquestador**: Eliminar `"\n\nINSTRUCCIÓN: Descompón..."` del código y moverla al archivo `OrquestadorRules.md`.

---

## Testing Strategy

### Validation Approach

La estrategia sigue dos fases: primero, ejecutar tests exploratorios sobre el código SIN CORREGIR para confirmar el root cause y obtener contraejemplos concretos. Luego, verificar que el fix produce el comportamiento correcto y no rompe nada existente.

### Exploratory Bug Condition Checking

**Goal**: Demostrar el bug ANTES del fix. Confirmar o refutar que los system prompts inline divergen de los Rules.md y que los outputs tienen formato incorrecto.

**Test Plan**: Inspeccionar el código de `orquestador.py` y comparar los strings hardcodeados con el contenido de los archivos `Rules.md`. Ejecutar el pipeline con una tarea simple y capturar los outputs para verificar su formato.

**Test Cases**:
1. **Test de divergencia Arquitectura**: Comparar `arq_sys_prompt` en `orquestador.py` con el contenido de `ArquitecturaRules.md` — deben ser distintos (fallará en código sin corregir)
2. **Test de divergencia Review**: Comparar `rev_sys_prompt` con `ReviewRules.md` — deben ser distintos (fallará en código sin corregir)
3. **Test de formato Review**: Dado un output de Review con texto libre, verificar que NO cumple el patrón `[ ] PASS/FAIL` (fallará en código sin corregir)
4. **Test de formato Implementación**: Dado un output de Implementación sin `### FILE:`, verificar que `extract_and_save_files` no guarda ningún archivo (puede fallar en código sin corregir)

**Expected Counterexamples**:
- `arq_sys_prompt != open("ArquitecturaRules.md").read()` → confirma divergencia
- Output de Review contiene párrafos de texto libre → confirma formato incorrecto
- Posibles causas: strings hardcodeados nunca sincronizados con los archivos Rules.md

### Fix Checking

**Goal**: Verificar que para todos los inputs donde la condición de bug se cumple, la función corregida produce el comportamiento esperado.

**Pseudocode:**
```
FOR ALL agent_call WHERE isBugCondition(agent_call) DO
  system_prompt_used := get_system_prompt_from_fixed_code(agent_call.agent_name)
  rules_content      := READ_FILE("02_Agent_Memory/" + agent_call.agent_name + "Rules.md")
  ASSERT system_prompt_used == rules_content
END FOR
```

### Preservation Checking

**Goal**: Verificar que para todos los inputs donde la condición de bug NO se cumple, el comportamiento del pipeline es idéntico al original.

**Pseudocode:**
```
FOR ALL pipeline_input WHERE NOT isBugCondition(pipeline_input) DO
  ASSERT run_pipeline_original(pipeline_input) == run_pipeline_fixed(pipeline_input)
END FOR
```

**Testing Approach**: Se recomienda property-based testing para preservation porque:
- Genera automáticamente múltiples inputs de blackboard y verifica que `load_blackboard_state` los parsea igual
- Genera múltiples outputs de Implementación con formato correcto y verifica que `extract_and_save_files` los procesa igual
- Cubre edge cases (blackboard vacío, proyecto con subdirectorios, etc.)

**Test Cases**:
1. **Preservation de extract_and_save_files**: Dado un output con `### FILE:` correcto, verificar que los archivos se guardan en disco igual que antes del fix
2. **Preservation de load_blackboard_state**: Dado un blackboard con las 4 secciones `## 1.`–`## 4.`, verificar que el parseo retorna el mismo estado
3. **Preservation del routing al Ejecutador**: Dado un input con keyword de ejecución, verificar que `is_execution_intent` retorna `True` igual que antes
4. **Preservation de la estructura del blackboard**: Verificar que el output final escrito en el blackboard mantiene el formato `## 1.`–`## 4.`

### Unit Tests

- Verificar que `load_agent_rules("Arquitectura")` retorna el contenido exacto de `ArquitecturaRules.md`
- Verificar que `load_agent_rules("Implementacion")` retorna el contenido exacto de `ImplementacionRules.md`
- Verificar que el system prompt pasado a cada agente en `run_agent_pipeline` es igual al contenido del Rules.md correspondiente
- Verificar que el output de Review con formato correcto cumple el patrón `[ ] PASS/FAIL` línea por línea

### Property-Based Tests

- Para cualquier output de Implementación con N bloques de código, debe haber exactamente N prefijos `### FILE:`
- Para cualquier output de Review, todas las líneas no vacías deben coincidir con `\[ \] (PASS|FAIL.*)` o ser encabezados de sección
- Para cualquier blackboard con las 4 secciones, `load_blackboard_state` debe retornar un dict con las 4 claves no nulas
- Para cualquier conjunto de archivos con formato `### FILE:` correcto, `extract_and_save_files` debe crear exactamente esos archivos en disco

### Integration Tests

- Ejecutar el pipeline completo con una tarea simple y verificar que los 4 outputs están en el blackboard con el formato correcto
- Verificar que después del fix, un output de Review contiene solo líneas `[ ] PASS/FAIL` sin texto libre
- Verificar que después del fix, el output de Implementación siempre incluye `### FILE:` y los archivos se autoguardan
- Verificar que la reanudación desde un blackboard previo sigue funcionando correctamente
