# orchestrator-checklist-autocheck-fix Bugfix Design

## Overview

Al finalizar el streaming del agente orquestador, el sistema ejecuta erróneamente una lógica que marca el checklist de la tarea como completado. El fix es quirúrgico: identificar el punto del código donde se dispara esa actualización del checklist y añadir una guarda que lo omita cuando el agente que terminó tiene `role === "orquestador"`. No se toca ninguna otra lógica del pipeline ni del checklist.

## Glossary

- **Bug_Condition (C)**: La condición que activa el bug — el agente activo tiene `role === "orquestador"` y su streaming termina (evento `step_done` o bloque `finally` del pipeline).
- **Property (P)**: El comportamiento correcto cuando C se cumple — el estado del checklist no debe cambiar.
- **Preservation**: El comportamiento del checklist ante acciones manuales del usuario y ante el fin de streaming de otros agentes, que debe quedar intacto.
- **activeAgentId**: Ref en `Chat.jsx` que apunta al `id` del mensaje del agente actualmente en streaming. Se pone a `null` en el bloque `finally`.
- **step_done**: Evento SSE que indica que un agente terminó su ejecución. Incluye el `role` del agente.
- **checklist**: Estado React (o estructura de datos) que representa los ítems de la tarea actual con su estado checked/unchecked.
- **isBugCondition**: Función pseudocódigo que identifica si una entrada activa el bug.

## Bug Details

### Bug Condition

El bug se manifiesta cuando el pipeline recibe el evento `step_done` (o el bloque `finally` se ejecuta) para el agente con `role === "orquestador"`. En ese momento, algún efecto secundario — probablemente un `useEffect` que observa `activeAgentId`, el evento `step_done`, o el fin del stream — dispara una llamada que actualiza el checklist a "completado".

**Formal Specification:**
```
FUNCTION isBugCondition(event)
  INPUT: event — objeto con información del agente que terminó
  OUTPUT: boolean

  RETURN event.agentRole === "orquestador"
         AND event.type IN ["step_done", "stream_end", "finally_block"]
         AND checklistWasModified(event)
END FUNCTION
```

### Examples

- El orquestador termina de generar su respuesta → checklist se marca como ✓ (incorrecto, debería quedar sin cambios)
- El orquestador termina con output parcial por abort → checklist se marca como ✓ (incorrecto)
- El agente de arquitectura termina → checklist no cambia (correcto, debe preservarse)
- El usuario hace click en un ítem del checklist → checklist cambia (correcto, debe preservarse)

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- El usuario puede marcar/desmarcar ítems del checklist manualmente en cualquier momento
- El fin de streaming de los agentes `arquitectura`, `implementacion` y `review` no modifica el checklist
- El evento `done` del pipeline completo no marca el checklist automáticamente
- Toda la lógica de pipeline (pausa, stop, error, tokens) sigue funcionando igual

**Scope:**
Todos los inputs que NO sean el fin de streaming del agente `orquestador` deben quedar completamente inalterados por este fix. Esto incluye:
- Interacciones manuales del usuario con el checklist
- Fin de streaming de cualquier agente con `role !== "orquestador"`
- Eventos `done`, `error`, `token` del pipeline

## Hypothesized Root Cause

Basado en el análisis del bug, las causas más probables son:

1. **useEffect sobre activeAgentId o step_done**: Existe un `useEffect` en `Chat.jsx` (u otro componente) que observa el fin del streaming y, sin discriminar por `role`, llama a una función que actualiza el checklist. La guarda de `role === "orquestador"` simplemente no existe.

2. **Handler de step_done sin filtro de rol**: El handler del evento `step_done` en el pipeline ejecuta lógica de "tarea completada" para todos los agentes, cuando debería hacerlo solo para agentes específicos (o ninguno, dejando esa responsabilidad al usuario).

3. **Lógica de finalización del pipeline acoplada al checklist**: El bloque `finally` de `runPipeline` o `runExecutor` llama directamente a una función de actualización del checklist, asumiendo que si el pipeline terminó, la tarea está completa.

4. **Evento personalizado o callback mal enrutado**: Algún mecanismo de comunicación entre componentes (contexto, callback prop, evento custom) conecta el fin del streaming del orquestador con la actualización del checklist sin la guarda necesaria.

## Correctness Properties

Property 1: Bug Condition - Fin de streaming del orquestador no modifica el checklist

_For any_ estado inicial del checklist y cualquier secuencia de tokens del agente orquestador, cuando el streaming del orquestador termina (isBugCondition retorna true), el sistema fijado SHALL dejar el estado del checklist exactamente igual que antes del fin del streaming — sin marcar, desmarcar ni modificar ningún ítem.

**Validates: Requirements 2.1, 2.2**

Property 2: Preservation - Comportamiento del checklist ante otras acciones

_For any_ acción que NO sea el fin de streaming del agente orquestador (isBugCondition retorna false), el sistema fijado SHALL producir exactamente el mismo resultado que el sistema original, preservando el comportamiento del checklist ante acciones manuales del usuario y ante el fin de streaming de otros agentes.

**Validates: Requirements 3.1, 3.2, 3.3**

## Fix Implementation

### Changes Required

Asumiendo que la causa raíz es un `useEffect` o handler sin guarda de rol:

**File**: `project/frontend/src/components/Chat.jsx` (o el componente que gestiona el checklist)

**Function**: El `useEffect` o handler que actualiza el checklist al finalizar el streaming

**Specific Changes**:

1. **Añadir guarda de rol**: Antes de ejecutar cualquier lógica que modifique el checklist al finalizar el streaming, verificar que el agente que terminó NO tiene `role === "orquestador"`:
   ```js
   // Antes (buggy):
   if (event.type === "step_done") {
     updateChecklist(taskId, true);
   }

   // Después (fixed):
   if (event.type === "step_done" && event.role !== "orquestador") {
     updateChecklist(taskId, true);
   }
   ```

2. **Localizar el punto exacto**: Buscar en `Chat.jsx` (y componentes relacionados) todas las llamadas a funciones que modifiquen el estado del checklist y verificar cuáles se disparan desde el flujo de fin de streaming.

3. **Verificar el bloque finally**: Si `runPipeline` o `runExecutor` llaman a una función de checklist en `finally`, añadir la misma guarda o eliminar esa llamada si no corresponde.

4. **No introducir cambios en la lógica de checklist manual**: La función que responde a clicks del usuario sobre el checklist no debe tocarse.

5. **Verificar que el fix no afecta otros agentes**: Confirmar que el fin de streaming de `arquitectura`, `implementacion` y `review` sigue comportándose igual que antes (si tenían alguna lógica de checklist, que se preserve).

## Testing Strategy

### Validation Approach

La estrategia sigue dos fases: primero, demostrar el bug en el código sin corregir para confirmar la causa raíz; luego, verificar que el fix elimina el bug y no introduce regresiones.

### Exploratory Bug Condition Checking

**Goal**: Demostrar el bug ANTES de implementar el fix. Confirmar o refutar el análisis de causa raíz.

**Test Plan**: Simular el evento `step_done` con `role === "orquestador"` sobre el código sin corregir y observar que el estado del checklist cambia. Esto confirma la causa raíz.

**Test Cases**:
1. **Orquestador termina normalmente**: Simular `step_done` con `role: "orquestador"` y verificar que el checklist cambia (fallará en código sin corregir, demostrando el bug)
2. **Orquestador termina con abort**: Simular fin de stream por pausa/stop con agente orquestador activo y verificar que el checklist cambia (fallará en código sin corregir)
3. **Pipeline completo termina**: Simular evento `done` tras el orquestador y verificar que el checklist cambia (puede fallar en código sin corregir)
4. **Checklist con múltiples ítems**: Verificar que TODOS los ítems se marcan, no solo uno (puede fallar en código sin corregir)

**Expected Counterexamples**:
- El estado del checklist cambia de `[{checked: false}, ...]` a `[{checked: true}, ...]` tras el fin del streaming del orquestador
- Posibles causas: `useEffect` sin guarda de rol, handler de `step_done` que llama a `updateChecklist`, bloque `finally` acoplado al checklist

### Fix Checking

**Goal**: Verificar que para todos los inputs donde la condición del bug se cumple, el sistema fijado produce el comportamiento correcto.

**Pseudocode:**
```
FOR ALL event WHERE isBugCondition(event) DO
  checklistBefore := getChecklistState()
  handleStreamEnd_fixed(event)
  checklistAfter := getChecklistState()
  ASSERT checklistBefore === checklistAfter
END FOR
```

### Preservation Checking

**Goal**: Verificar que para todos los inputs donde la condición del bug NO se cumple, el sistema fijado produce el mismo resultado que el sistema original.

**Pseudocode:**
```
FOR ALL action WHERE NOT isBugCondition(action) DO
  ASSERT handleAction_original(action) = handleAction_fixed(action)
END FOR
```

**Testing Approach**: Los tests basados en propiedades son recomendados para preservation checking porque:
- Generan automáticamente muchos estados de checklist distintos
- Cubren edge cases que los tests manuales podrían omitir
- Garantizan que el comportamiento es idéntico para todos los inputs no-buggy

**Test Plan**: Observar el comportamiento en código sin corregir para acciones manuales y fin de streaming de otros agentes, luego escribir tests que capturen ese comportamiento.

**Test Cases**:
1. **Preservación de acción manual**: Verificar que el click del usuario sobre un ítem del checklist sigue actualizando el estado correctamente después del fix
2. **Preservación de otros agentes**: Verificar que el fin de streaming de `arquitectura`, `implementacion` y `review` produce el mismo resultado antes y después del fix
3. **Preservación del evento done**: Verificar que el evento `done` del pipeline completo produce el mismo resultado antes y después del fix

### Unit Tests

- Simular `step_done` con `role: "orquestador"` y verificar que el checklist no cambia
- Simular `step_done` con `role: "arquitectura"` y verificar que el comportamiento es el mismo que antes del fix
- Simular click manual en checklist y verificar que sigue funcionando
- Simular abort/pausa con orquestador activo y verificar que el checklist no cambia

### Property-Based Tests

- Generar estados de checklist arbitrarios y verificar que ninguno cambia tras el fin de streaming del orquestador (Property 1)
- Generar acciones manuales aleatorias sobre el checklist y verificar que el sistema fijado produce el mismo resultado que el original (Property 2)
- Generar eventos `step_done` con roles distintos a `orquestador` y verificar que el comportamiento del checklist es idéntico antes y después del fix (Property 2)

### Integration Tests

- Ejecutar el pipeline completo con mock de fetch y verificar que el checklist no cambia al terminar el orquestador
- Verificar que el usuario puede marcar el checklist manualmente después de que el orquestador termine
- Verificar que el pipeline completo (los 4 agentes) no modifica el checklist en ningún punto automáticamente
