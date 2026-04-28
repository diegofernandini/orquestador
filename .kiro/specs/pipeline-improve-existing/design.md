# Design Document: pipeline-improve-existing

## Overview

El pipeline de generación de código en `server.js` actualmente opera de forma ciega: siempre genera código desde cero sin considerar si el proyecto ya tiene archivos. Este diseño introduce el **Modo_Mejora**, que se activa automáticamente cuando el directorio del proyecto contiene archivos existentes. En ese modo, los agentes Arquitectura e Implementación reciben el contenido real de esos archivos para poder extender o modificar el proyecto de forma coherente.

El cambio es aditivo y no rompe el comportamiento actual (Modo_Creacion). La detección es automática, sin parámetros adicionales en la API.

## Architecture

```mermaid
flowchart TD
    A[POST /api/pipeline/run-stream] --> B{hasExistingFiles?}
    B -- "sí → Modo_Mejora" --> C[emit SSE: mode=improve]
    B -- "no → Modo_Creacion" --> D[emit SSE: mode=create]
    C --> E[getProjectFiles]
    E --> F[Agente_Arquitectura\nprompt enriquecido]
    D --> G[Agente_Arquitectura\nprompt actual]
    F --> H[Agente_Implementacion\nprompt enriquecido]
    G --> I[Agente_Implementacion\nprompt actual]
    H --> J[extractAndSaveFiles]
    I --> J
    J --> K[Agente_Review]
```

La lógica de modo se determina una sola vez al inicio del pipeline y se propaga a los pasos de Arquitectura e Implementación. El paso de Orquestador y Review no cambian.

## Components and Interfaces

### `hasExistingFiles(projectPath): boolean`

Detecta si el directorio del proyecto contiene al menos un archivo relevante.

```js
function hasExistingFiles(projectPath) {
  // Recorre recursivamente projectPath
  // Excluye: node_modules, .git, dist
  // Retorna true si encuentra al menos un archivo
}
```

- Retorna `false` si el directorio no existe.
- Excluye las mismas carpetas que `getProjectTree`.

### `getProjectFiles(projectPath, maxChars = 50000): string`

Lee el contenido de los archivos existentes y los formatea para el contexto del agente.

```js
function getProjectFiles(projectPath, maxChars = 50000) {
  // 1. Recopilar todos los archivos (excluyendo node_modules, .git, dist)
  // 2. Ordenar: primero los más pequeños y los de menor profundidad
  // 3. Concatenar hasta maxChars
  // 4. Si se trunca, añadir nota de archivos omitidos
}
```

**Formato de salida por archivo:**
```
### EXISTING FILE: src/index.js
```js
// contenido del archivo
```
```

**Estrategia de truncado (req. 2.5):**
- Ordenar archivos por: profundidad de ruta (ascendente) y tamaño (ascendente).
- Incluir archivos en ese orden hasta alcanzar `maxChars`.
- Añadir al final: `\n<!-- Archivos omitidos por límite de contexto: archivo1.js, archivo2.js -->`.

**Manejo de errores (req. 2.4):**
- Si `fs.readFileSync` lanza, omitir el archivo y continuar.

### Cambios en el endpoint `/api/pipeline/run-stream`

```js
// Al inicio, antes del paso 1:
const projectPath = path.join(baseDir, projectName);
const improveMode = hasExistingFiles(projectPath);
send({ type: "mode", value: improveMode ? "improve" : "create" });

// Antes del paso 2 (Arquitectura), si improveMode:
const existingFiles = getProjectFiles(projectPath);
```

**Paso Arquitectura — sistema prompt en Modo_Mejora:**
```
Eres el Agente de Arquitectura. El proyecto YA TIENE código existente.
Tu tarea es diseñar cambios que EXTIENDAN o MODIFIQUEN el proyecto existente
de forma coherente, sin reemplazar innecesariamente lo que ya funciona.
IMPORTANTE: NO escribas código. Solo define estructura, patrones y responsabilidades.
```

**Paso Arquitectura — user prompt en Modo_Mejora:**
```
Plan del Orquestador:
{orqResult}

Estructura actual del directorio '{projectName}/':
{tree}

Contenido de archivos existentes:
{existingFiles}
```

**Paso Implementación — sistema prompt en Modo_Mejora:**
```
Eres el Agente de Implementación. El proyecto YA TIENE código existente.
Debes MODIFICAR o EXTENDER los archivos existentes, preservando toda la lógica
que no sea afectada por la tarea actual.
Para cada archivo generado o modificado usa exactamente este formato:

### FILE: {projectName}/ruta/al/archivo.ext
```lenguaje
[código completo del archivo]
```
```

**Paso Implementación — user prompt en Modo_Mejora:**
```
Arquitectura:
{arqResult}

Contenido de archivos existentes:
{existingFiles}
```

Los prompts en Modo_Creacion permanecen idénticos al comportamiento actual.

### Evento SSE `mode`

```json
{ "type": "mode", "value": "improve" }
{ "type": "mode", "value": "create" }
```

Se emite antes del primer `step_start`, independientemente de `fromStep`.

## Data Models

No se introducen nuevas estructuras de datos persistentes. Los datos relevantes son:

```ts
// Resultado de getProjectFiles — string en memoria
type ExistingFilesContext = string;

// Evento SSE nuevo
interface ModeEvent {
  type: "mode";
  value: "improve" | "create";
}

// Estado interno del pipeline (no persistido)
interface PipelineRunContext {
  improveMode: boolean;
  existingFiles: string; // vacío en Modo_Creacion
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Detección correcta de archivos existentes

*For any* directorio de proyecto, `hasExistingFiles` debe retornar `true` si y solo si existe al menos un archivo fuera de las carpetas excluidas (`node_modules`, `.git`, `dist`).

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 2: Exclusión de carpetas ignoradas en getProjectFiles

*For any* estructura de directorio que contenga carpetas `node_modules`, `.git` o `dist`, la salida de `getProjectFiles` no debe contener ninguna ruta que pertenezca a esas carpetas.

**Validates: Requirements 2.2**

### Property 3: Formato correcto de archivos existentes

*For any* conjunto de archivos legibles en el proyecto, cada archivo incluido en la salida de `getProjectFiles` debe aparecer con el encabezado `### EXISTING FILE: <ruta relativa>` seguido de su contenido en un bloque de código.

**Validates: Requirements 2.3**

### Property 4: Límite de caracteres respetado

*For any* conjunto de archivos cuyo contenido total supere 50.000 caracteres, la salida de `getProjectFiles` no debe superar ese límite y debe incluir una nota indicando los archivos omitidos.

**Validates: Requirements 2.5**

### Property 5: Prompt del arquitecto contiene todo el contexto en Modo_Mejora

*For any* combinación de `orqResult`, árbol de archivos y `existingFiles`, el user prompt construido para el Agente_Arquitectura en Modo_Mejora debe contener los tres componentes.

**Validates: Requirements 3.1**

### Property 6: Prompt del implementador contiene todo el contexto en Modo_Mejora

*For any* combinación de `arqResult` y `existingFiles`, el user prompt construido para el Agente_Implementacion en Modo_Mejora debe contener ambos componentes.

**Validates: Requirements 4.1**

### Property 7: Evento SSE de modo emitido correctamente

*For any* ejecución del pipeline, el primer evento SSE emitido debe ser de tipo `mode` con valor `"improve"` si `hasExistingFiles` retorna `true`, o `"create"` si retorna `false`.

**Validates: Requirements 6.1, 6.2**

## Error Handling

| Situación | Comportamiento |
|---|---|
| `projectPath` no existe | `hasExistingFiles` retorna `false`; pipeline opera en Modo_Creacion |
| Archivo no legible en `getProjectFiles` | Se omite el archivo; se continúa con los demás |
| `getProjectFiles` lanza excepción inesperada | El pipeline captura el error, emite `{type: "error"}` y termina |
| Total de archivos supera `maxChars` | Se trunca según estrategia de prioridad; se añade nota de omisión |
| `fromStep > 0` en Modo_Mejora | `existingFiles` se recalcula en cada reanudación (estado actual del disco) |

El bloque `try/catch` existente en el endpoint ya cubre el caso de error general. Solo se necesita manejo específico dentro de `getProjectFiles` para errores de lectura por archivo.

## Testing Strategy

### Unit Tests (ejemplo-based)

- `hasExistingFiles` con directorio vacío → `false`
- `hasExistingFiles` con solo `node_modules/` → `false`
- `hasExistingFiles` con al menos un archivo real → `true`
- `getProjectFiles` con archivo ilegible → lo omite, incluye los demás
- Prompt de arquitectura en Modo_Creacion → idéntico al actual
- Prompt de implementación en Modo_Creacion → idéntico al actual
- Sistema prompt de arquitectura en Modo_Mejora → contiene instrucción de extensión
- Sistema prompt de implementación en Modo_Mejora → contiene instrucción de modificación

### Property-Based Tests

Se usa **fast-check** (JavaScript) con mínimo 100 iteraciones por propiedad.

Cada test referencia su propiedad con el tag:
`// Feature: pipeline-improve-existing, Property N: <texto>`

**Property 1** — Generador: árbol de archivos aleatorio con/sin carpetas excluidas. Verificar resultado de `hasExistingFiles`.

**Property 2** — Generador: directorio con archivos en rutas aleatorias incluyendo `node_modules/`, `.git/`, `dist/`. Verificar que ninguna ruta excluida aparece en la salida.

**Property 3** — Generador: conjunto de N archivos con contenido aleatorio. Verificar que cada uno aparece con `### EXISTING FILE:` en la salida.

**Property 4** — Generador: conjunto de archivos con tamaño total > 50.000 chars. Verificar `output.length <= 50000` y presencia de nota de omisión.

**Property 5** — Generador: strings aleatorios para `orqResult`, `tree` y `existingFiles`. Verificar que los tres aparecen en el user prompt del arquitecto.

**Property 6** — Generador: strings aleatorios para `arqResult` y `existingFiles`. Verificar que ambos aparecen en el user prompt del implementador.

**Property 7** — Generador: booleano aleatorio para `hasExistingFiles`. Verificar que el primer evento SSE es `{type: "mode", value: improveMode ? "improve" : "create"}`.

### Integration Tests

- Pipeline completo en Modo_Mejora con proyecto real en disco (1-2 ejemplos con mocks de Ollama).
- Verificar que `extractAndSaveFiles` no toca archivos no mencionados en la salida del agente.
