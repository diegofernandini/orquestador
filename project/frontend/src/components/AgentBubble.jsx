import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Markdown from "react-markdown";
import "./AgentBubble.css";

// ── Constantes ────────────────────────────────────────────────────────

export const STREAMING_MESSAGES = {
  orquestador:    "Pensando la lógica...",
  arquitectura:   "Diseñando la arquitectura...",
  implementacion: "Implementando el código...",
  review:         "Revisando el resultado...",
};

const DONE_MESSAGES = {
  orquestador:    "Listo",
  arquitectura:   "Arquitectura definida",
  implementacion: "Código generado",
  review:         "Revisión completada",
};

// Roles que muestran checklist en la burbuja de "pensando"
const THINKING_CHECKLIST_ROLES = new Set(["orquestador", "arquitectura"]);

export function parseImplementationItems(text) {
  if (!text) return [];
  const patterns = [
    /^[\s\-*\d.]+([a-zA-Z0-9_\-.\/]+\.[a-zA-Z]{1,6})\b/gm,
    /`([a-zA-Z0-9_\-.\/]+\.[a-zA-Z]{1,6})`/g,
    /\b([a-zA-Z0-9_\-]+(?:\/[a-zA-Z0-9_\-.]+){1,})\b/g,
  ];
  const seen = new Set();
  const items = [];
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const item = match[1].trim();
      if (!seen.has(item) && (item.includes("/") || /\.[a-z]{1,6}$/.test(item))) {
        seen.add(item);
        items.push(item);
        if (items.length >= 8) return items;
      }
    }
  }
  return items;
}

// ── parseStreamingChecklist ───────────────────────────────────────────

/**
 * Extrae ítems de lista numerada del stream en tiempo real.
 * Cada ítem tiene: { label: string, done: boolean }
 *
 * @param {string}  content     - texto acumulado del agente
 * @param {boolean} isStreaming - true si el agente sigue en streaming
 * @param {string}  [role]      - rol del agente; si es "orquestador", nunca
 *                                marca todos los ítems como done al terminar
 */
export function parseStreamingChecklist(content, isStreaming, role) {
  // Guarda de rol: el orquestador nunca marca todos los ítems como done
  // al finalizar el streaming — el checklist solo cambia por acción manual.
  const effectiveStreaming = role === "orquestador" ? true : isStreaming;
  if (!content) return [];

  const lines = content.split("\n");
  const items = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // "1. Título", "1. **Título**", "1. **Título**:" — solo listas numeradas
    let m = trimmed.match(/^\d+\.\s+\*{0,2}(.+?)\*{0,2}:?\s*$/);
    if (m) { items.push(m[1].trim()); continue; }

    // "**Requerimiento N: título**" — encabezados bold con número y dos puntos
    m = trimmed.match(/^\*\*([^*]+\d+[^*]*:\s*.+?)\*\*\s*$/);
    if (m) { items.push(m[1].trim()); continue; }

    // "- **ruta/carpeta**:" o "- **ruta/carpeta**" — bullets bold con ruta (arquitectura)
    m = trimmed.match(/^[-*]\s+\*\*([^*]+)\*\*/);
    if (m) {
      const label = m[1].replace(/:$/, "").trim();
      // Solo capturar si parece una ruta (contiene /) o es un nombre de sección estructural
      if (label.includes("/")) { items.push(label); continue; }
    }
  }

  if (items.length === 0) return [];

  // Para orquestador y arquitectura: ningún ítem se marca como done (checklist puramente informativo)
  // Para otros roles: ítems anteriores al último se marcan done durante streaming,
  //                   todos se marcan done al terminar.
  const isDone = (role === "orquestador" || role === "arquitectura")
    ? () => false
    : (i) => i < items.length - 1 || !effectiveStreaming;

  return items.map((label, i) => ({
    label: label.replace(/\*\*/g, ""),
    done: isDone(i),
  }));
}

// ── Sub-componentes ───────────────────────────────────────────────────

function StreamingMessage({ role, color }) {
  return (
    <p className="streaming-message" style={{ "--agent-color": color }}>
      {STREAMING_MESSAGES[role] || "Procesando..."}
    </p>
  );
}

function StreamingChecklist({ items, color, variant }) {
  if (!items || items.length === 0) return null;
  const isDot = variant === "dot";
  return (
    <ul className="streaming-checklist" style={{ "--agent-color": color }}>
      {items.map((item, i) => (
        <li key={i} className={`sc-item${item.done ? " done" : ""}`}>
          {isDot
            ? <span className="sc-dot" aria-hidden="true" />
            : <span className={`sc-checkbox${item.done ? " checked" : ""}`} aria-hidden="true" />
          }
          <span className="sc-label">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

function ImplementationChecklist({ items, savedFiles, color, isStreaming, content }) {
  if (!items || items.length === 0) return null;

  // Detectar el ítem activo: el último archivo mencionado en el output actual
  let activeIndex = -1;
  if (isStreaming && content) {
    for (let i = items.length - 1; i >= 0; i--) {
      const name = items[i].split("/").pop();
      if (content.includes(items[i]) || content.includes(name)) {
        activeIndex = i;
        break;
      }
    }
  }

  return (
    <ul className="streaming-checklist" style={{ "--agent-color": color }}>
      {items.map((item, i) => {
        // done por savedFiles (fuente de verdad del backend)
        const savedDone = savedFiles && savedFiles.length > 0
          ? savedFiles.some((f) => f.includes(item) || item.includes(f.split("/").pop()))
          : false;
        // done por posición: si el output ya pasó este ítem (hay un ítem activo posterior)
        const positionalDone = isStreaming && activeIndex > i;
        const done = savedDone || positionalDone;
        const active = isStreaming && !done && i === activeIndex;

        return (
          <li key={i} className={`sc-item${done ? " done" : ""}`}>
            {done
              ? <span className="sc-checkbox checked" aria-hidden="true" />
              : active
                ? <span className="sc-spinner" aria-hidden="true" />
                : <span className="sc-checkbox" aria-hidden="true" />
            }
            <span className="sc-label"><code>{item}</code></span>
          </li>
        );
      })}
    </ul>
  );
}

function StreamingDrawer({ content, color }) {
  const [open, setOpen] = useState(true);
  const preRef = useRef(null);
  const userScrolled = useRef(false);

  useEffect(() => {
    const el = preRef.current;
    if (!el) return;
    const onScroll = () => {
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      userScrolled.current = !atBottom;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [open]); // re-bind cuando se abre

  useEffect(() => {
    if (open && preRef.current && !userScrolled.current) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  }, [content, open]);

  return (
    <div className="streaming-drawer">
      <button
        className="drawer-toggle"
        style={{ "--agent-color": color }}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className={`drawer-chevron ${open ? "open" : ""}`}>›</span>
        {open ? "Ocultar output" : "Ver output en tiempo real"}
      </button>
      {open && (
        <pre ref={preRef} className="drawer-content">
          {content || <span style={{ color: "#484f58", fontStyle: "italic" }}>Esperando output...</span>}
        </pre>
      )}
    </div>
  );
}

// ── AgentBubble ───────────────────────────────────────────────────────

/**
 * @param {string}   label
 * @param {string}   model
 * @param {string}   color
 * @param {string}   content            - tokens acumulados
 * @param {boolean}  isStreaming
 * @param {string}   [role]
 * @param {string}   [architectureContent]
 * @param {boolean}  [hasError]
 * @param {string[]} [savedFiles]       - archivos guardados (evento files_saved)
 */
export default function AgentBubble({
  label,
  model,
  color,
  content,
  isStreaming,
  role,
  architectureContent = "",
  hasError = false,
  savedFiles = [],
}) {
  // Throttle del contenido para el checklist — evita recalcular en cada token
  const [throttledContent, setThrottledContent] = useState(content);
  const throttleRef = useRef(null);
  useEffect(() => {
    if (!isStreaming) { setThrottledContent(content); return; }
    if (!throttleRef.current) {
      throttleRef.current = setTimeout(() => {
        setThrottledContent(content);
        throttleRef.current = null;
      }, 400);
    }
    return () => {};
  }, [content, isStreaming]);
  useEffect(() => { if (!isStreaming) setThrottledContent(content); }, [isStreaming, content]);
  // Checklist en tiempo real para orquestador y arquitecto.
  // Para "orquestador": se pasa el role para que la guarda evite marcar ítems como done.
  const thinkingChecklist = useMemo(() => {
    if (!THINKING_CHECKLIST_ROLES.has(role)) return [];
    return parseStreamingChecklist(throttledContent, isStreaming, role);
  }, [role, throttledContent, isStreaming]);

  // Checklist de archivos para implementador (visible en streaming Y en final)
  const implItems = useMemo(() => {
    if (role !== "implementacion") return [];
    return parseImplementationItems(architectureContent);
  }, [role, architectureContent]);

  // Checklist final para orquestador y arquitecto.
  const finalChecklist = useMemo(() => {
    if (!THINKING_CHECKLIST_ROLES.has(role)) return [];
    return parseStreamingChecklist(throttledContent, false, role);
  }, [role, throttledContent]);

  return (
    <div className="msg agent">
      <span className="msg-who" style={{ color }}>
        {label} · <span className="model-tag">{model}</span>
      </span>
      <div className="msg-body" style={{ borderLeftColor: color }}>
        {isStreaming ? (
          <>
            <StreamingMessage role={role} color={color} />

            {THINKING_CHECKLIST_ROLES.has(role) && (
              <StreamingChecklist items={thinkingChecklist} color={color} variant="dot" />
            )}

            {role === "implementacion" && implItems.length > 0 && (
              <ImplementationChecklist
                items={implItems}
                savedFiles={savedFiles}
                color={color}
                isStreaming={true}
                content={content}
              />
            )}

            <StreamingDrawer content={content} color={color} />
          </>
        ) : (
          <>
            {hasError && <span className="agent-error-badge">✗ error parcial</span>}

            {/* Mensaje de "terminado" con mismo estilo que streaming pero estático */}
            <p className="streaming-message done-message" style={{ "--agent-color": color }}>
              {DONE_MESSAGES[role] || "Completado"}
            </p>

            {/* Checklist para orquestador y arquitecto al terminar */}
            {THINKING_CHECKLIST_ROLES.has(role) && finalChecklist.length > 0 && (
              <StreamingChecklist items={finalChecklist} color={color} variant="dot" />
            )}

            {/* Checklist de archivos completo para implementador */}
            {role === "implementacion" && implItems.length > 0 && (
              <ImplementationChecklist
                items={implItems}
                savedFiles={savedFiles}
                color={color}
                isStreaming={false}
              />
            )}

            {/* Drawer colapsable con el output completo por si lo necesitan */}
            <StreamingDrawer content={content} color={color} />
          </>
        )}
      </div>
    </div>
  );
}
