# Pipeline State Persistence Bugfix Design

## Overview

Al refrescar la página, el `goal` original del usuario se pierde porque no se persiste en ningún almacenamiento duradero. El blackboard solo guarda el contenido de los agentes, y `currentGoalRef` es un ref en memoria que se resetea al recargar. La solución es mínima: escribir el `goal` como header en el blackboard al inicio del pipeline, y leerlo de vuelta en `/api/pipeline/state`.

## Glossary

- **Bug_Condition (C)**: El pipeline tiene estado pendiente (`hasPending: true`) pero el `goal` original no está disponible porque la página fue refrescada
- **Property (P)**: El `goal` original debe recuperarse correctamente desde el blackboard y usarse al reanudar
- **Preservation**: El comportamiento del pipeline sin refresco, la escritura del blackboard con contenido de agentes, y el manejo de blackboard vacío deben permanecer sin cambios
- **BLACKBOARD**: Archivo `01_Blackboard/Current_Task.md` que persiste el estado del pipeline entre sesiones
- **currentGoalRef**: `useRef` en `Chat.jsx` que mantiene `{ goal, projectName, fromStep, arqModel }` en memoria durante la sesión
- **run-stream**: Endpoint `POST /api/pipeline/run-stream` que ejecuta el pipeline de 4 agentes
- **pipeline/state**: Endpoint `GET /api/pipeline/state` que lee el blackboard e infiere el estado actual

## Bug Details

### Bug Condition

El bug se manifiesta cuando el usuario refresca la página después de iniciar un pipeline. El endpoint `/api/pipeline/state` detecta correctamente que hay trabajo pendiente (`hasPending: true`) pero no puede retornar el `goal` original porque nunca fue escrito en el blackboard. El frontend entonces usa el string hardcoded `"(reanudando)"` al llamar a `runPipeline`.

**Formal Specification:**
```
FUNCTION isBugCondition(state)
  INPUT: state retornado por /api/pipeline/state
  OUTPUT: boolean

  RETURN state.hasPending = true
         AND state.goal IS NULL OR state.goal = ""
         AND página fue refrescada (currentGoalRef reseteado)
END FUNCTION
```

### Examples

- Usuario escribe "crear una app de notas", inicia pipeline, refresca → `runPipeline("(reanudando)", ...)` en lugar de `runPipeline("crear una app de notas", ...)`
- Pipeline completa paso 1 (orquestador), usuario refresca → reanuda desde paso 2 pero sin contexto del objetivo real
- Usuario acepta iterar tras refresco → `currentGoalRef.goal` queda como `"(reanudando)"` para toda la iteración

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- El pipeline nuevo iniciado sin refresco debe ejecutarse exactamente igual, usando el `goal` provisto directamente por el usuario
- El blackboard debe seguir escribiéndose con las secciones `## 1`, `## 2`, `## 3`, `## 4` con el contenido de los agentes
- La reanudación dentro de la misma sesión (sin refresco) debe seguir usando `currentGoalRef` en memoria
- Cuando el blackboard está vacío o no existe, `/api/pipeline/state` debe seguir retornando `{ hasPending: false }` sin errores

**Scope:**
Todos los inputs que NO involucren un refresco de página deben quedar completamente sin cambios. Esto incluye:
- Inicio de pipeline nuevo en la misma sesión
- Pausa y reanudación sin refresco
- Escritura del blackboard al completar los 4 pasos

## Hypothesized Root Cause

1. **Goal no se escribe en el blackboard**: En `run-stream`, el blackboard solo se escribe al final del paso 4 con el contenido de los agentes. No hay ningún punto donde el `goal` se persista. Si el pipeline se interrumpe antes del paso 4, el blackboard puede no existir o no contener el goal.

2. **Goal no se escribe al inicio**: Incluso si el pipeline completa los 4 pasos, el `blackboardContent` construido en el paso 4 no incluye el `goal` original — solo incluye los resultados de los agentes.

3. **`/api/pipeline/state` no extrae el goal**: El endpoint solo busca patrones `## 1.`, `## 2.`, etc. para inferir `completed`, y busca `### FILE:` para inferir `projectName`. No hay lógica para extraer el `goal`.

4. **Frontend usa string hardcoded**: `handleResumeAccept` siempre pasa `"(reanudando)"` a `runPipeline` y a `currentGoalRef`, sin usar ningún valor recuperado del estado.

## Correctness Properties

Property 1: Bug Condition - Goal persiste y se recupera tras refresco

_For any_ `goal` no vacío enviado a `/api/pipeline/run-stream`, la función SHALL escribir ese `goal` en el header del blackboard de forma que `/api/pipeline/state` pueda retornarlo, y el frontend SHALL usar ese `goal` recuperado al llamar a `runPipeline` en lugar de `"(reanudando)"`.

**Validates: Requirements 2.1, 2.2, 2.3**

Property 2: Preservation - Comportamiento sin refresco no cambia

_For any_ input que NO involucre un refresco de página (pipeline nuevo, pausa/reanudación en sesión, blackboard vacío), el código modificado SHALL producir exactamente el mismo resultado que el código original, preservando toda la funcionalidad existente del pipeline.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

## Fix Implementation

### Changes Required

**Archivo 1**: `project/backend/server.js`

**Cambios**:

1. **Escribir goal al inicio del pipeline** (antes del paso 1): En `POST /api/pipeline/run-stream`, antes de ejecutar el orquestador, escribir el blackboard con solo el header del goal:
   ```
   # Goal: <goal>\n
   ```
   Esto garantiza que el goal persiste incluso si el pipeline se interrumpe antes del paso 4.

2. **Incluir goal en el blackboard final** (paso 4): Modificar `blackboardContent` para incluir el goal en el header:
   ```
   # Goal: <goal>\n\n# Tarea Actual / Resultado del Pipeline\n\n## 1. ...
   ```

3. **Extraer goal en `/api/pipeline/state`**: Agregar regex para leer el goal del header:
   ```javascript
   const goalMatch = content.match(/^# Goal:\s*(.+)$/m);
   const goal = goalMatch ? goalMatch[1].trim() : null;
   ```
   Retornar `goal` en el JSON de respuesta.

**Archivo 2**: `project/frontend/src/components/Chat.jsx`

**Cambios**:

4. **Incluir goal en el mensaje de resume_prompt**: En el `useEffect` que llama a `/api/pipeline/state`, agregar `goal: state.goal` al objeto del mensaje `resume_prompt`.

5. **Usar goal recuperado en `handleResumeAccept`**: Reemplazar `"(reanudando)"` con `msg.goal || "(reanudando)"` en ambas ramas de `handleResumeAccept` (reanudación directa e iteración).

## Testing Strategy

### Validation Approach

Primero verificar el bug en el código sin modificar (exploratory), luego verificar que el fix funciona (fix checking), y finalmente verificar que el comportamiento existente no cambió (preservation checking).

### Exploratory Bug Condition Checking

**Goal**: Demostrar el bug ANTES de implementar el fix. Confirmar o refutar el análisis de causa raíz.

**Test Plan**: Simular el flujo completo: llamar a `run-stream` con un goal, luego llamar a `/api/pipeline/state` y verificar que el goal NO está en la respuesta (bug confirmado).

**Test Cases**:
1. **Goal no persiste en blackboard**: Llamar a `run-stream` con `goal: "crear app de notas"`, leer el blackboard resultante → el goal no aparece en el header (fallará en código sin fix)
2. **State no retorna goal**: Dado un blackboard con contenido de agentes pero sin header de goal, llamar a `/api/pipeline/state` → `goal` es `null` (confirma bug)
3. **Frontend usa hardcoded**: Verificar que `handleResumeAccept` siempre pasa `"(reanudando)"` independientemente del estado recibido

**Expected Counterexamples**:
- `/api/pipeline/state` retorna `{ goal: null }` aunque el pipeline fue iniciado con un goal real
- El blackboard no contiene ninguna línea `# Goal:` después de ejecutar el pipeline

### Fix Checking

**Goal**: Verificar que para todos los inputs donde la condición de bug se cumple, el código corregido produce el comportamiento esperado.

**Pseudocode:**
```
FOR ALL goal WHERE isBugCondition(state_after_refresh) DO
  result := GET /api/pipeline/state
  ASSERT result.goal = goal_original
  
  result2 := handleResumeAccept({ goal: result.goal, ... })
  ASSERT runPipeline_called_with(goal_original)
END FOR
```

### Preservation Checking

**Goal**: Verificar que para todos los inputs donde la condición de bug NO se cumple, el código corregido produce el mismo resultado que el original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT original_behavior(input) = fixed_behavior(input)
END FOR
```

**Testing Approach**: Property-based testing es recomendado para preservation checking porque:
- Genera muchos casos de prueba automáticamente sobre el dominio de inputs
- Captura edge cases que tests unitarios manuales podrían omitir
- Provee garantías fuertes de que el comportamiento no cambió para inputs no-buggy

**Test Cases**:
1. **Preservación del blackboard**: Verificar que las secciones `## 1`, `## 2`, `## 3`, `## 4` siguen presentes en el blackboard tras el fix
2. **Preservación de blackboard vacío**: Verificar que `/api/pipeline/state` sigue retornando `{ hasPending: false }` cuando el blackboard no existe
3. **Preservación de pipeline nuevo**: Verificar que un pipeline iniciado sin refresco sigue usando el goal directo del usuario

### Unit Tests

- Test de escritura del goal en el blackboard al inicio del pipeline
- Test de extracción del goal desde el blackboard en `/api/pipeline/state`
- Test de `handleResumeAccept` usando el goal recuperado del estado

### Property-Based Tests

- Para cualquier string de goal no vacío, el ciclo write→read debe preservar el valor exacto
- Para cualquier blackboard sin header `# Goal:`, el endpoint debe retornar `goal: null` sin errores
- Para cualquier estado con `hasPending: false`, el comportamiento del frontend no debe cambiar

### Integration Tests

- Flujo completo: iniciar pipeline → refrescar → verificar que la burbuja de reanudación muestra el goal correcto → aceptar → verificar que `runPipeline` recibe el goal real
- Flujo de iteración: pipeline completo → refrescar → iterar → verificar goal correcto en toda la iteración
- Flujo sin refresco: verificar que el comportamiento existente no cambia
