# Implementation Plan: agent-streaming-ux

## Overview

Introducir `AgentBubble` como componente React que gestiona los tres estados visuales del streaming de agentes (activo, drawer expandido, finalizado). El cambio es quirúrgico: se crea el componente nuevo, se modifica mínimamente `Chat.jsx` y `ChatPanel.jsx`, y se exporta `parseImplementationItems` como función pura testeable.

## Tasks

- [x] 1. Instalar fast-check como devDependency
  - Verificar si fast-check ya existe en `package.json` del frontend; si no, añadirlo como devDependency
  - _Requirements: Testing Strategy_

- [x] 2. Crear `parseImplementationItems` y sus tests
  - [x] 2.1 Implementar `parseImplementationItems` en `project/frontend/src/components/AgentBubble.jsx` (archivo nuevo, solo la función exportada por ahora)
    - Seguir la lógica de patrones regex del design: listas markdown, rutas con slash, backtick inline
    - Retornar máximo 8 ítems únicos; retornar `[]` si no hay coincidencias
    - _Requirements: 6.2, 6.3, 6.4_

  - [ ]* 2.2 Escribir property test para `parseImplementationItems` — Property 8
    - **Property 8: Parser extrae rutas de archivos**
    - **Validates: Requirements 6.2**
    - Usar `fc.array(fc.webSegment(), { minLength: 2 })` para generar rutas sintéticas con `/`
    - Afirmar que el resultado es no vacío y cada ítem contiene `/` o extensión `.ext`

  - [ ]* 2.3 Escribir property test para `parseImplementationItems` — Property 9
    - **Property 9: Parser respeta límite de 8 ítems**
    - **Validates: Requirements 6.3**
    - Generar strings con más de 8 rutas distintas; afirmar `result.length <= 8`

  - [ ]* 2.4 Escribir property test para `parseImplementationItems` — Property 10
    - **Property 10: Parser devuelve vacío para texto sin rutas**
    - **Validates: Requirements 6.4**
    - Usar `fc.string()` filtrado para excluir `/` y extensiones; afirmar `result.length === 0`

- [x] 3. Implementar `AgentBubble.jsx` completo y `AgentBubble.css`
  - [x] 3.1 Completar `AgentBubble.jsx` con los sub-componentes internos `StreamingMessage`, `StreamingDrawer` e `ImplementationSummary`
    - `StreamingMessage`: texto fijo por `role` con clase `.shimmer` y `--agent-color` cuando `isStreaming=true`
    - `StreamingDrawer`: estado local `open`, `<pre>` con `content`, scroll automático al final via `useEffect` + `ref`
    - `ImplementationSummary`: lista compacta de ítems (máximo 8), solo visible con `role==="implementacion"` e `isStreaming=true`
    - `AgentBubble`: rama `isStreaming` muestra StreamingMessage + ImplementationSummary + StreamingDrawer; rama final muestra Markdown + badge de error si `hasError`
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 6.1, 6.3, 6.4, 6.5, 7.3, 7.4_

  - [x] 3.2 Crear `AgentBubble.css` con el keyframe shimmer y estilos base
    - Keyframe `shimmer` con `background-position` de `-200%` a `200%`
    - Clase `.streaming-message` con `background-clip: text`, `-webkit-background-clip: text`, `-webkit-text-fill-color: transparent`
    - Degradado usando `color-mix(in srgb, var(--agent-color) 30%, #8b949e)` y `var(--agent-color)`
    - Estilos para `.streaming-drawer`, `.impl-summary`, `.agent-error-badge`
    - _Requirements: 1.3, 1.4_

- [x] 4. Checkpoint — Verificar que AgentBubble renderiza correctamente en aislamiento
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Modificar `Chat.jsx` para usar `AgentBubble`
  - [x] 5.1 Añadir `activeAgentIdState` y actualizar `pushAgent()` con `role`
    - Añadir `const [activeAgentIdState, setActiveAgentIdState] = useState(null)`
    - Actualizar `pushAgent(label, model, color, role)` para incluir `role` en el mensaje y llamar `setActiveAgentIdState(id)`
    - Actualizar el `finally` de `runPipeline` y `runExecutor` para llamar `setActiveAgentIdState(null)`
    - Actualizar la llamada `pushAgent(event.label, event.model, event.color, event.role)` en el handler de `step_start`
    - _Requirements: 7.1, 7.2_

  - [x] 5.2 Reemplazar el bloque `if (msg.type === "agent")` con `<AgentBubble>`
    - Derivar `isStreaming = activeAgentIdState === msg.id`
    - Buscar el mensaje de arquitectura previo: `messages.findLast(m => m.type === "agent" && m.role === "arquitectura")`
    - Pasar todas las props requeridas: `label`, `model`, `color`, `content`, `isStreaming`, `role`, `architectureContent`, `hasError`
    - _Requirements: 1.1, 1.5, 4.4, 6.1, 7.3_

- [x] 6. Modificar `ChatPanel.jsx` para usar `AgentBubble`
  - Reemplazar el bloque de render del asistente (`msg.role === "assistant"`) con `<AgentBubble>`
  - Derivar `isStreaming` del estado `streaming` del componente y si es el último mensaje
  - Pasar `color={msg.agentColor}`, `label={msg.agentRole}`, `model=""`, `role={msg.agentRole}`, `content={msg.content}`
  - _Requirements: 7.3_

- [ ] 7. Escribir tests de comportamiento para `AgentBubble`
  - [ ]* 7.1 Property test — Property 1: StreamingMessage visible durante streaming con drawer cerrado
    - **Property 1: StreamingMessage visible durante streaming con drawer cerrado**
    - **Validates: Requirements 1.1, 1.3, 3.2**
    - Generar `fc.constantFrom(...roles)` y `fc.string()` (tokens); montar con `isStreaming=true` y drawer cerrado
    - Afirmar que el DOM contiene `STREAMING_MESSAGES[role]` y NO contiene los tokens crudos

  - [ ]* 7.2 Property test — Property 2: Transición a Markdown al finalizar
    - **Property 2: Transición a Markdown al finalizar**
    - **Validates: Requirements 1.5, 4.1, 4.2, 6.5**
    - Generar `fc.string()` (content con Markdown arbitrario); montar con `isStreaming=false`
    - Afirmar que el DOM no contiene StreamingMessage ni el control de toggle

  - [ ]* 7.3 Property test — Property 3: Round-trip de toggle preserva contenido
    - **Property 3: Round-trip de toggle preserva contenido**
    - **Validates: Requirements 2.4, 3.3**
    - Generar `fc.string()` (content); abrir drawer → cerrar drawer → verificar que `content` interno no cambió

  - [ ]* 7.4 Property test — Property 4: Drawer expandido muestra el contenido acumulado
    - **Property 4: Drawer expandido muestra el contenido acumulado**
    - **Validates: Requirements 2.2**
    - Generar `fc.string()` (content); expandir drawer; afirmar que el texto visible en el drawer contiene `content`

  - [ ]* 7.5 Property test — Property 5: Aislamiento de estado entre burbujas
    - **Property 5: Aislamiento de estado entre burbujas**
    - **Validates: Requirements 2.5**
    - Generar `fc.array(fc.record({label: fc.string(), color: fc.hexColor()}), {minLength: 2})`
    - Expandir drawer de burbuja `i`; afirmar que el estado `open` de burbuja `j !== i` no cambió

  - [ ]* 7.6 Property test — Property 6: Inicialización colapsada
    - **Property 6: Inicialización colapsada**
    - **Validates: Requirements 3.1**
    - Generar `fc.record({label: fc.string(), model: fc.string(), color: fc.hexColor(), role: fc.constantFrom(...roles)})`
    - Al montar con `isStreaming=true`, afirmar que el contenido crudo no es visible en el DOM

  - [ ]* 7.7 Property test — Property 7: Color y label persistentes en ambos estados
    - **Property 7: Color y label persistentes en ambos estados**
    - **Validates: Requirements 4.4**
    - Generar `fc.hexColor()` y `fc.string()` (label); probar con `isStreaming=true` y `isStreaming=false`
    - Afirmar que el color y label aparecen en el DOM en ambos casos

  - [ ]* 7.8 Property test — Property 11: Output parcial visible tras abort
    - **Property 11: Output parcial visible tras abort**
    - **Validates: Requirements 7.2**
    - Generar `fc.string()` (contenido parcial); montar con `isStreaming=false`
    - Afirmar que el contenido se renderiza en Markdown (no se pierde)

  - [ ]* 7.9 Escribir unit tests de ejemplo para `AgentBubble`
    - `STREAMING_MESSAGES` contiene las 4 entradas correctas (Requirement 1.2)
    - El toggle de drawer existe en el DOM cuando `isStreaming=true` (Requirement 2.1)
    - Con `role="implementacion"` y `summaryItems` no vacío, `ImplementationSummary` aparece (Requirement 6.1)
    - Con `hasError=true` e `isStreaming=false`, el badge de error es visible (Requirement 7.4)

- [x] 8. Checkpoint final — Ensure all tests pass, ask the user if questions arise.

## Notes

- Las tareas marcadas con `*` son opcionales y pueden omitirse para un MVP más rápido
- `activeAgentId.current` es un ref; `activeAgentIdState` es el estado React paralelo que dispara re-renders
- `parseImplementationItems` debe exportarse con nombre para poder importarla en los tests sin montar el componente
- Los property tests usan `fc.assert(..., { numRuns: 100 })` y cada uno lleva el comentario `// Feature: agent-streaming-ux, Property N: <texto>`
- `ChatPanel.jsx` usa `streaming` (booleano global del componente) en lugar de `activeAgentIdState`; `isStreaming` para el último mensaje del asistente se puede derivar como `streaming && i === messages.length - 1`
