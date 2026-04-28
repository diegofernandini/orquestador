# Pipeline State Persistence - Tasks

## Tasks

- [x] 1. Exploratory: verificar el bug en código sin modificar
  - [x] 1.1 Leer el blackboard actual y confirmar que no contiene header `# Goal:`
  - [x] 1.2 Llamar a `/api/pipeline/state` y confirmar que retorna `goal: null` o `goal` ausente
  - [x] 1.3 Revisar `handleResumeAccept` en `Chat.jsx` y confirmar el string hardcoded `"(reanudando)"`

- [x] 2. Backend: persistir el goal en el blackboard
  - [x] 2.1 En `POST /api/pipeline/run-stream`, escribir el blackboard con `# Goal: <goal>\n` al inicio (antes del paso 1), creando el directorio si no existe
  - [x] 2.2 Modificar `blackboardContent` en el paso 4 para incluir el goal en el header: `# Goal: <goal>\n\n# Tarea Actual...`

- [x] 3. Backend: exponer el goal en `/api/pipeline/state`
  - [x] 3.1 Agregar regex `content.match(/^# Goal:\s*(.+)$/m)` para extraer el goal del blackboard
  - [x] 3.2 Incluir `goal` en el objeto JSON retornado por el endpoint

- [x] 4. Frontend: usar el goal recuperado al reanudar
  - [x] 4.1 En el `useEffect` que llama a `/api/pipeline/state`, agregar `goal: state.goal` al mensaje `resume_prompt`
  - [x] 4.2 En `handleResumeAccept`, reemplazar `"(reanudando)"` con `msg.goal || "(reanudando)"` en la rama de reanudación directa (`nextStep != null`)
  - [x] 4.3 En `handleResumeAccept`, reemplazar `"(reanudando)"` con `msg.goal || "(reanudando)"` en la rama de iteración (`nextStep == null`)

- [x] 5. Fix Checking: verificar que el fix funciona
  - [x] 5.1 Verificar que tras llamar a `run-stream`, el blackboard contiene `# Goal: <goal>` en el header
  - [x] 5.2 Verificar que `/api/pipeline/state` retorna el `goal` correcto cuando el blackboard tiene el header
  - [x] 5.3 Verificar que `handleResumeAccept` llama a `runPipeline` con el goal real, no con `"(reanudando)"`

- [x] 6. Preservation Checking: verificar que el comportamiento existente no cambió
  - [x] 6.1 Verificar que el blackboard sigue conteniendo las secciones `## 1`, `## 2`, `## 3`, `## 4` tras el fix
  - [x] 6.2 Verificar que `/api/pipeline/state` sigue retornando `{ hasPending: false }` cuando el blackboard no existe
  - [x] 6.3 Verificar que un pipeline iniciado sin refresco sigue usando el goal directo del usuario sin cambios
