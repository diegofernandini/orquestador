# Design Document: agent-streaming-ux

## Overview

Esta feature introduce una capa de UX sobre el streaming de agentes en `Chat.jsx`. En lugar de mostrar el output crudo token por token directamente en la burbuja, se introduce un nuevo componente `AgentBubble` que gestiona tres estados visuales:

1. **Streaming activo**: muestra un `StreamingMessage` con `ShimmerAnimation` y un `StreamingDrawer` colapsado por defecto.
2. **Drawer expandido**: el usuario puede ver el output crudo acumulándose en tiempo real.
3. **Finalizado**: la burbuja muestra el output completo renderizado en Markdown.

El cambio es quirúrgico: `Chat.jsx` solo necesita pasar `isStreaming` a `AgentBubble` derivándolo de `activeAgentId.current === msg.id`. No se toca la lógica de pipeline, eventos NDJSON, ni ningún otro tipo de mensaje.

---

## Architecture

```mermaid
graph TD
    Chat["Chat.jsx\n(pipeline state)"]
    AB["AgentBubble\n(nuevo componente)"]
    SM["StreamingMessage\n(texto + shimmer)"]
    SD["StreamingDrawer\n(acordeón raw output)"]
    IS["ImplementationSummary\n(parser de arquitectura)"]
    MD["Markdown\n(output final)"]

    Chat -->|"msg.type === 'agent'"| AB
    AB -->|"isStreaming=true"| SM
    AB -->|"isStreaming=true"| SD
    AB -->|"role==='implementacion' && isStreaming"| IS
    AB -->|"isStreaming=false"| MD
```

El flujo de datos es unidireccional: `Chat.jsx` acumula tokens en `msg.content` (sin cambios), y `AgentBubble` decide cómo renderizarlo según `isStreaming`.

---

## Components and Interfaces

### Archivos a crear

```
project/frontend/src/components/
  AgentBubble.jsx          ← componente principal
  AgentBubble.css          ← estilos + keyframe shimmer
```

### Archivos a modificar

```
project/frontend/src/components/Chat.jsx
  → reemplazar el bloque `if (msg.type === "agent")` con <AgentBubble>

project/frontend/src/components/ChatPanel.jsx
  → reemplazar el bloque de render del asistente con <AgentBubble>
    (shimmer usa agentColor del mensaje)
```

---

### AgentBubble — Props

```jsx
/**
 * @param {string}  label       - Etiqueta del agente, ej: "1/4 Orquestador"
 * @param {string}  model       - Nombre del modelo, ej: "qwen2.5:7b"
 * @param {string}  color       - Color de acento hex, ej: "#7c3aed"
 * @param {string}  content     - Tokens acumulados (msg.content)
 * @param {boolean} isStreaming - true mientras activeAgentId.current === msg.id
 * @param {string}  [role]      - Rol del agente: "orquestador"|"arquitectura"|"implementacion"|"review"
 * @param {boolean} [hasError]  - true si llegó evento error durante este agente
 */
function AgentBubble({ label, model, color, content, isStreaming, role, hasError })
```

### StreamingMessage — interno

Texto fijo mapeado por `role`. Aplica la clase `.shimmer` con `--agent-color` como CSS custom property cuando `isStreaming=true`.

```jsx
const STREAMING_MESSAGES = {
  orquestador:   "Pensando la lógica...",
  arquitectura:  "Diseñando la arquitectura...",
  implementacion:"Implementando el código...",
  review:        "Revisando el resultado...",
};
```

### StreamingDrawer — interno

Acordeón controlado por estado local `open`. Contiene un `<pre>` con `content`. Cuando `open=true` y llegan nuevos tokens, hace scroll al final via `useEffect` + `ref`.

```jsx
// firma interna
function StreamingDrawer({ content, color })
// estado: const [open, setOpen] = useState(false)
```

### ImplementationSummary — interno

Solo se renderiza cuando `role === "implementacion"` y `isStreaming=true`. Recibe `architectureContent` (el `content` del mensaje anterior de tipo `agent` con `role === "arquitectura"`).

```jsx
function ImplementationSummary({ items })
// items: string[] — máximo 8 ítems
```

### parseImplementationItems — función pura

```js
/**
 * Extrae rutas de archivos/módulos del output del agente de arquitectura.
 * @param {string} text - output acumulado del agente de arquitectura
 * @returns {string[]} - máximo 8 ítems únicos
 */
function parseImplementationItems(text)
```

---

## Data Models

### Mensaje de tipo "agent" (sin cambios en estructura)

```js
{
  id: number,          // uid()
  type: "agent",
  label: string,       // "1/4 Orquestador"
  model: string,       // "qwen2.5:7b"
  color: string,       // "#7c3aed"
  content: string,     // tokens acumulados via appendToken()
  role?: string,       // añadir en step_start: event.role
}
```

> **Cambio mínimo en Chat.jsx**: el evento `step_start` ya tiene `label`, `model`, `color`. Solo hay que añadir `role` al objeto del mensaje en `pushAgent()`.

### Derivación de isStreaming

```js
// En el render de Chat.jsx, dentro del map de messages:
const isStreaming = activeAgentId.current === msg.id;
// Se pasa directamente a <AgentBubble isStreaming={isStreaming} />
```

`activeAgentId.current` ya existe y se pone a `null` en `finally`. No requiere estado React adicional.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: StreamingMessage visible durante streaming con drawer cerrado

*For any* rol de agente válido y cualquier secuencia de tokens recibidos, mientras `isStreaming=true` y el drawer está colapsado, el DOM visible de `AgentBubble` debe contener el `StreamingMessage` predefinido para ese rol y NO debe contener los tokens crudos.

**Validates: Requirements 1.1, 1.3, 3.2**

---

### Property 2: Transición a Markdown al finalizar

*For any* string de contenido acumulado (incluyendo strings vacíos, con Markdown, con código), cuando `isStreaming` pasa de `true` a `false`, `AgentBubble` debe renderizar el contenido como Markdown y no debe mostrar el `StreamingMessage` ni el control de toggle.

**Validates: Requirements 1.5, 4.1, 4.2, 6.5**

---

### Property 3: Round-trip de toggle preserva contenido

*For any* string de contenido acumulado, expandir el `StreamingDrawer` y luego colapsarlo debe dejar el contenido interno sin cambios (el contenido acumulado no se pierde al colapsar).

**Validates: Requirements 2.4, 3.3**

---

### Property 4: Drawer expandido muestra el contenido acumulado

*For any* string de contenido, cuando el usuario expande el `StreamingDrawer`, el texto visible en el drawer debe contener exactamente el contenido acumulado hasta ese momento.

**Validates: Requirements 2.2**

---

### Property 5: Aislamiento de estado entre burbujas

*For any* conjunto de `AgentBubble` renderizadas simultáneamente, expandir el drawer de una burbuja no debe cambiar el estado `open` de ninguna otra burbuja.

**Validates: Requirements 2.5**

---

### Property 6: Inicialización colapsada

*For any* combinación de `label`, `model`, `color` y `role`, al montar `AgentBubble` con `isStreaming=true`, el `StreamingDrawer` debe estar colapsado (el contenido crudo no debe ser visible en el DOM).

**Validates: Requirements 3.1**

---

### Property 7: Color y label persistentes en ambos estados

*For any* color hex y label string, tanto con `isStreaming=true` como con `isStreaming=false`, el color de acento y la etiqueta del agente deben aparecer en el DOM de `AgentBubble`.

**Validates: Requirements 4.4**

---

### Property 8: Parser extrae rutas de archivos

*For any* string de texto que contenga al menos una ruta de archivo (patrón con `/` o extensión `.ext`), `parseImplementationItems` debe devolver una lista no vacía donde cada ítem coincide con el patrón de ruta o extensión de archivo.

**Validates: Requirements 6.2**

---

### Property 9: Parser respeta límite de 8 ítems

*For any* string de texto que contenga más de 8 rutas de archivo distintas, `parseImplementationItems` debe devolver exactamente 8 ítems.

**Validates: Requirements 6.3**

---

### Property 10: Parser devuelve vacío para texto sin rutas

*For any* string de texto que no contenga patrones de rutas de archivo ni extensiones reconocibles, `parseImplementationItems` debe devolver un array vacío.

**Validates: Requirements 6.4**

---

### Property 11: Output parcial visible tras abort

*For any* contenido parcial acumulado antes de un abort, pasar `isStreaming=false` con ese contenido debe renderizarlo en Markdown (el contenido no se pierde).

**Validates: Requirements 7.2**

---

## Error Handling

**Evento `error` durante streaming**: `Chat.jsx` ya maneja `event.type === "error"` con `pushInfo`. Para la burbuja activa, se añade `hasError: true` al mensaje. `AgentBubble` con `hasError=true` e `isStreaming=false` muestra el output parcial en Markdown más un badge de error inline.

```jsx
// En AgentBubble, estado final con error:
{hasError && <span className="agent-error-badge">✗ error</span>}
<Markdown>{content || "(sin output)"}</Markdown>
```

**Abort por pausa/stop**: `activeAgentId.current` se pone a `null` en `handlePause`/`handleStop`. Esto hace que `isStreaming` pase a `false` en el siguiente render, mostrando el output parcial en Markdown. No requiere lógica adicional.

**Contenido vacío al finalizar**: si `content` es string vacío cuando `isStreaming=false`, `AgentBubble` muestra `"(sin output)"` en lugar de un Markdown vacío.

---

## Testing Strategy

### Unit tests (ejemplo-based)

- `STREAMING_MESSAGES` contiene las 4 entradas correctas (Requirement 1.2)
- El toggle de drawer existe en el DOM cuando `isStreaming=true` (Requirement 2.1)
- Con `role="implementacion"` y `summaryItems` no vacío, `ImplementationSummary` aparece (Requirement 6.1)
- Mensajes de tipo `info`/`user` no usan `AgentBubble` (Requirement 7.3)

### Property-based tests

Librería: **fast-check** (ya disponible en el ecosistema Vite/React, sin dependencias externas adicionales).

Configuración: mínimo 100 iteraciones por propiedad (`fc.assert(..., { numRuns: 100 })`).

Cada test referencia su propiedad con un comentario:
```js
// Feature: agent-streaming-ux, Property N: <texto>
```

**Tests a implementar:**

| Propiedad | Input generado | Assertion |
|-----------|---------------|-----------|
| P1 | `fc.string()` (tokens), `fc.constantFrom(...roles)` | DOM no contiene tokens, sí contiene STREAMING_MESSAGES[role] |
| P2 | `fc.string()` (content con Markdown arbitrario) | Con isStreaming=false, Markdown renderizado, sin StreamingMessage |
| P3 | `fc.string()` (content) | toggle open→close→open: contenido igual |
| P4 | `fc.string()` (content) | Drawer abierto: texto visible === content |
| P5 | `fc.array(fc.record({...}), {minLength:2})` | Expandir burbuja i no cambia estado de burbuja j |
| P6 | `fc.record({label, model, color, role})` | Al montar, drawer colapsado |
| P7 | `fc.hexColor()`, `fc.string()` (label) | Color y label en DOM con isStreaming true y false |
| P8 | Strings con rutas generadas | parseImplementationItems devuelve lista no vacía |
| P9 | Strings con >8 rutas | parseImplementationItems devuelve exactamente 8 |
| P10 | `fc.string()` sin patrones de ruta | parseImplementationItems devuelve [] |
| P11 | `fc.string()` (contenido parcial) | isStreaming=false renderiza Markdown con ese contenido |

### Integration tests

- El pipeline completo (mock de fetch) sigue funcionando con `AgentBubble` en lugar del render inline (Requirement 7.1)
- Pausa/stop durante streaming deja la burbuja en estado final con contenido parcial (Requirement 7.2)

---

## Implementation Notes

### Pseudocódigo de AgentBubble

```jsx
export default function AgentBubble({ label, model, color, content, isStreaming, role, hasError }) {
  const summaryItems = useMemo(() => {
    if (role !== "implementacion" || !isStreaming) return [];
    // architectureContent se pasa como prop desde Chat.jsx
    return parseImplementationItems(architectureContent);
  }, [role, isStreaming, architectureContent]);

  return (
    <div className="msg agent">
      <span className="msg-who" style={{ color }}>
        {label} · <span className="model-tag">{model}</span>
      </span>
      <div className="msg-body" style={{ borderLeftColor: color }}>
        {isStreaming ? (
          <>
            <StreamingMessage role={role} color={color} />
            {summaryItems.length > 0 && <ImplementationSummary items={summaryItems} />}
            <StreamingDrawer content={content} color={color} />
          </>
        ) : (
          <>
            {hasError && <span className="agent-error-badge">✗ error</span>}
            <Markdown>{content || "(sin output)"}</Markdown>
          </>
        )}
      </div>
    </div>
  );
}
```

### CSS keyframe ShimmerAnimation

```css
/* AgentBubble.css */
@keyframes shimmer {
  0%   { background-position: -200% center; }
  100% { background-position:  200% center; }
}

.streaming-message {
  font-size: 13px;
  font-style: italic;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--agent-color) 30%, #8b949e),
    var(--agent-color),
    color-mix(in srgb, var(--agent-color) 30%, #8b949e)
  );
  background-size: 200% auto;
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: shimmer 2s linear infinite;
}
```

### Lógica de parseImplementationItems

```js
export function parseImplementationItems(text) {
  if (!text) return [];

  const patterns = [
    // listas markdown: "- path/to/file.ext" o "* path/to/file.ext"
    /^[\s\-\*\d\.]+([a-zA-Z0-9_\-\.\/]+\.[a-zA-Z]{1,6})\b/gm,
    // rutas con slash: "src/components/App.jsx"
    /\b([a-zA-Z0-9_\-]+(?:\/[a-zA-Z0-9_\-\.]+){1,})\b/g,
    // backtick inline: `archivo.ext`
    /`([a-zA-Z0-9_\-\.\/]+\.[a-zA-Z]{1,6})`/g,
  ];

  const seen = new Set();
  const items = [];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const item = match[1].trim();
      // filtrar falsos positivos: debe tener / o extensión reconocida
      if (!seen.has(item) && (item.includes("/") || /\.[a-z]{1,6}$/.test(item))) {
        seen.add(item);
        items.push(item);
        if (items.length >= 8) return items;
      }
    }
  }

  return items;
}
```

### Cambio mínimo en Chat.jsx

```jsx
// 1. Añadir role al pushAgent:
function pushAgent(label, model, color, role) {
  const id = uid();
  activeAgentId.current = id;
  setMessages((m) => [...m, { id, type: "agent", label, model, color, role, content: "" }]);
}
// En el handler de step_start:
pushAgent(event.label, event.model, event.color, event.role);

// 2. Reemplazar el bloque if (msg.type === "agent") en el render:
if (msg.type === "agent") {
  const isStreaming = activeAgentId.current === msg.id;
  const archMsg = messages.findLast(m => m.type === "agent" && m.role === "arquitectura");
  return (
    <AgentBubble
      key={msg.id}
      label={msg.label}
      model={msg.model}
      color={msg.color}
      content={msg.content}
      isStreaming={isStreaming}
      role={msg.role}
      architectureContent={archMsg?.content ?? ""}
    />
  );
}
```

> `activeAgentId.current` es un ref, no estado React. Para que el render se actualice cuando cambia, se puede forzar un re-render mínimo al poner `activeAgentId.current = null` en `finally` (ya existe), o convertirlo a estado. La opción más limpia sin refactor masivo es añadir un estado `activeAgentIdState` que se sincroniza con el ref en los mismos puntos donde hoy se asigna el ref.

```jsx
// Alternativa sin refactor masivo: estado paralelo al ref
const [activeAgentIdState, setActiveAgentIdState] = useState(null);

function pushAgent(label, model, color, role) {
  const id = uid();
  activeAgentId.current = id;
  setActiveAgentIdState(id);           // ← dispara re-render
  setMessages((m) => [...m, { id, type: "agent", label, model, color, role, content: "" }]);
}
// En finally de runPipeline y runExecutor:
activeAgentId.current = null;
setActiveAgentIdState(null);           // ← dispara re-render final
```

Esto garantiza que `isStreaming` se recalcula correctamente en cada render sin tocar la lógica de pipeline.
