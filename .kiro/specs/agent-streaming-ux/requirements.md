# Requirements Document

## Introduction

Esta feature mejora la experiencia de usuario del chat del Orquestador durante la ejecución del pipeline de 4 agentes. Actualmente, cuando un agente genera output via streaming, el chat muestra el texto crudo línea por línea directamente en la burbuja. La nueva UX introduce dos capas de visibilidad: un mensaje natural y resumido que indica qué está haciendo el agente (visible por defecto), y un acordeón expandible que muestra el output en tiempo real línea por línea. Al finalizar el agente, la burbuja muestra el resultado final completo.

## Glossary

- **Chat**: Componente React principal (`Chat.jsx`) que gestiona el pipeline de 4 agentes y renderiza los mensajes.
- **AgentBubble**: Burbuja de mensaje en el chat correspondiente a un agente del pipeline (orquestador, arquitectura, implementacion, review).
- **StreamingMessage**: Mensaje natural y resumido que describe la actividad del agente mientras genera output (ej: "Pensando la lógica..."). Incluye una animación de degradado de izquierda a derecha sobre el texto mientras el agente está activo.
- **ShimmerAnimation**: Efecto CSS de degradado animado que recorre el texto del StreamingMessage de izquierda a derecha en bucle, usando el color de acento del agente activo (`STEP_COLORS`), para transmitir visualmente que algo está ocurriendo.
- **ImplementationSummary**: Resumen de las tareas/módulos que el agente de Implementación va a generar, extraído del output del agente de Arquitectura antes de que el implementador comience. Se muestra debajo del StreamingMessage del implementador como una lista compacta de ítems.
- **StreamingDrawer**: Acordeón/dropdown expandible dentro de la AgentBubble que muestra el output del agente token por token en tiempo real.
- **Pipeline**: Secuencia de 4 agentes (orquestador → arquitectura → implementacion → review) ejecutados en orden.
- **SSE**: Server-Sent Events. Mecanismo de streaming usado por el backend para enviar eventos (`step_start`, `token`, `step_done`, `done`, `error`) al frontend.
- **step_start**: Evento SSE que indica que un agente comenzó su ejecución. Incluye `label`, `model` y `color`.
- **step_done**: Evento SSE que indica que un agente terminó su ejecución.
- **token**: Evento SSE que transporta un fragmento de texto generado por el agente activo.
- **STEP_LABELS**: Mapa en el backend que asocia cada rol de agente con su etiqueta legible (ej: `"1/4 Orquestador"`).
- **STEP_COLORS**: Mapa en el backend que asocia cada rol de agente con su color de acento (ej: `"#7c3aed"`).

---

## Requirements

### Requirement 1: Mensaje natural de estado durante el streaming

**User Story:** As a usuario del Orquestador, I want ver un mensaje natural que describa qué está haciendo el agente activo, so that pueda entender el progreso del pipeline sin leer el output técnico crudo.

#### Acceptance Criteria

1. WHEN el Chat recibe un evento `step_start`, THE AgentBubble SHALL mostrar un StreamingMessage descriptivo en lugar del output crudo.
2. THE Chat SHALL mapear cada rol de agente a un StreamingMessage predefinido: `orquestador` → "Pensando la lógica...", `arquitectura` → "Diseñando la arquitectura...", `implementacion` → "Implementando el código...", `review` → "Revisando el resultado...".
3. WHILE el agente está generando tokens y el StreamingDrawer está cerrado, THE AgentBubble SHALL mostrar únicamente el StreamingMessage con una ShimmerAnimation activa que recorre el texto de izquierda a derecha en bucle usando el color de acento del agente.
4. THE ShimmerAnimation SHALL usar el color de acento del agente (`STEP_COLORS`) como tono dominante del degradado, transitando entre una versión más tenue y la versión plena del color para crear el efecto de barrido.
5. WHEN el Chat recibe el evento `step_done`, THE AgentBubble SHALL reemplazar el StreamingMessage con el output final completo renderizado en Markdown, y la ShimmerAnimation SHALL detenerse.

---

### Requirement 2: Acordeón expandible con output en tiempo real

**User Story:** As a usuario avanzado del Orquestador, I want expandir un acordeón dentro de la burbuja del agente para ver el output generándose línea por línea, so that pueda monitorear el detalle del razonamiento del agente en tiempo real.

#### Acceptance Criteria

1. THE AgentBubble SHALL incluir un control de toggle (botón o chevron) que permita al usuario expandir o colapsar el StreamingDrawer.
2. WHEN el usuario activa el toggle, THE StreamingDrawer SHALL mostrarse con el output acumulado hasta ese momento y continuar actualizándose con cada nuevo token recibido.
3. WHILE el StreamingDrawer está expandido y el agente genera tokens, THE StreamingDrawer SHALL hacer scroll automático hacia el último token visible.
4. WHEN el usuario desactiva el toggle, THE StreamingDrawer SHALL ocultarse sin interrumpir el streaming ni perder el output acumulado.
5. THE AgentBubble SHALL mantener el estado del toggle (expandido/colapsado) de forma independiente por cada burbuja de agente.

---

### Requirement 3: Estado colapsado por defecto

**User Story:** As a usuario del Orquestador, I want que el acordeón esté cerrado por defecto, so that el chat no se sature visualmente con el output técnico de los agentes.

#### Acceptance Criteria

1. WHEN el Chat recibe un evento `step_start` y crea una nueva AgentBubble, THE StreamingDrawer SHALL inicializarse en estado colapsado.
2. WHILE el StreamingDrawer está colapsado, THE AgentBubble SHALL acumular internamente todos los tokens recibidos sin renderizarlos en el DOM visible.
3. THE Chat SHALL preservar el estado de expansión del StreamingDrawer del usuario si este lo expandió manualmente, incluso cuando llegan nuevos tokens.

---

### Requirement 4: Transición al resultado final

**User Story:** As a usuario del Orquestador, I want que al terminar el agente la burbuja muestre el resultado completo directamente, so that pueda leer el output final sin necesidad de expandir el acordeón.

#### Acceptance Criteria

1. WHEN el Chat recibe el evento `step_done`, THE AgentBubble SHALL ocultar el StreamingMessage y el control de toggle del StreamingDrawer.
2. WHEN el Chat recibe el evento `step_done`, THE AgentBubble SHALL renderizar el output final completo en Markdown directamente en el cuerpo de la burbuja.
3. IF el StreamingDrawer estaba expandido cuando llega el evento `step_done`, THEN THE AgentBubble SHALL colapsar el StreamingDrawer y mostrar el output final en su lugar.
4. THE AgentBubble SHALL mantener el color de acento (`STEP_COLORS`) y la etiqueta del agente (`STEP_LABELS`) tanto durante el streaming como en el estado final.

---

### Requirement 6: Resumen de tareas del implementador

**User Story:** As a usuario del Orquestador, I want ver un resumen de los módulos/archivos que el implementador va a generar antes de que empiece, so that sepa en qué etapa del trabajo estamos y qué esperar del output.

#### Acceptance Criteria

1. WHEN el Chat recibe el evento `step_start` con rol `implementacion`, THE AgentBubble SHALL mostrar un ImplementationSummary debajo del StreamingMessage.
2. THE Chat SHALL extraer el ImplementationSummary parseando el output acumulado del agente de Arquitectura (mensaje previo de tipo `agent` con rol `arquitectura`), buscando listas de archivos, módulos o componentes mencionados.
3. THE ImplementationSummary SHALL renderizarse como una lista compacta de ítems (máximo 8), cada uno representando un archivo o módulo a implementar (ej: `server/config/db.js`, `client/src/components/App.js`).
4. IF el parser no puede extraer ítems concretos del output de Arquitectura, THEN THE AgentBubble SHALL omitir el ImplementationSummary y mostrar solo el StreamingMessage.
5. WHEN el Chat recibe el evento `step_done` para el implementador, THE ImplementationSummary SHALL ocultarse junto con el StreamingMessage, y la burbuja mostrará el output final completo.

---

### Requirement 7: Compatibilidad con el flujo existente del Chat

**User Story:** As a desarrollador del sistema, I want que la nueva UX de streaming no rompa ningún comportamiento existente del Chat, so that el pipeline, los controles de pausa/stop y las burbujas de selección sigan funcionando correctamente.

#### Acceptance Criteria

1. THE Chat SHALL continuar procesando los eventos `step_start`, `token`, `step_done`, `done` y `error` con la misma lógica de negocio actual.
2. WHEN el usuario pulsa el botón de pausa o stop durante el streaming, THE Chat SHALL abortar el stream y actualizar la AgentBubble activa al estado final con el output parcial acumulado hasta ese momento.
3. THE Chat SHALL aplicar la nueva AgentBubble únicamente a los mensajes de tipo `agent` generados por el pipeline de 4 agentes, sin afectar los mensajes de tipo `info`, `user`, `arq_select`, `stop_prompt`, `resume_prompt` ni `exec_confirm`.
4. IF el backend envía un evento `error` durante el streaming de un agente, THEN THE AgentBubble SHALL mostrar el output parcial acumulado y un indicador de error visible, sin colapsar el contenido ya generado.
