# Preview Panel Play Button — Bugfix Design

## Overview

El botón ▶ Run del `PreviewPanel` falla porque las rutas del runner y executor en `server.js`
construyen la ruta del proyecto como `path.join(VAULT_ROOT_PY, projectName)`, omitiendo el
subdirectorio `proyectos/`. Sin embargo, `FolderPanel` lista proyectos desde
`path.join(VAULT_ROOT, "proyectos")` vía `/api/fs/tree`. Esta discrepancia hace que
`detectAppConfig` no encuentre ningún `package.json` y devuelva un error 404.

El fix es mínimo y quirúrgico: agregar `"proyectos"` como segmento intermedio en todas las
rutas del runner y executor dentro de `project/backend/server.js`.

## Glossary

- **Bug_Condition (C)**: La condición que activa el bug — cuando `projectName` se resuelve
  contra `VAULT_ROOT_PY` directamente, sin el subdirectorio `proyectos/`
- **Property (P)**: El comportamiento correcto esperado — la ruta del proyecto debe ser
  `path.join(VAULT_ROOT_PY, "proyectos", projectName)`
- **Preservation**: El comportamiento existente que no debe cambiar — stop, re-run, URL manual,
  pipeline de desarrollo
- **VAULT_ROOT_PY**: `path.resolve(__dirname, "../../")` — raíz del workspace
- **projectName**: Nombre de la carpeta del proyecto tal como lo devuelve `/api/fs/tree`
  (ej: `"camila"`, `"eduardo"`)
- **detectAppConfig(projectPath)**: Función en `server.js` que escanea `package.json` dentro
  de `projectPath` para determinar cómo lanzar la app
- **runningApps**: `Map<projectName, { process, port, logs[] }>` que rastrea procesos activos

## Bug Details

### Bug Condition

El bug se manifiesta cuando cualquier endpoint del runner o executor construye la ruta del
proyecto usando `path.join(VAULT_ROOT_PY, projectName)`. Como los proyectos reales viven en
`<VAULT_ROOT>/proyectos/<projectName>/`, la ruta resultante apunta a un directorio inexistente
o incorrecto, y `detectAppConfig` devuelve un array vacío.

**Formal Specification:**
```
FUNCTION isBugCondition(projectName, resolvedPath)
  INPUT: projectName  — string con el nombre del proyecto
         resolvedPath — string con la ruta absoluta usada por el runner
  OUTPUT: boolean

  expectedPath := path.join(VAULT_ROOT_PY, "proyectos", projectName)
  RETURN resolvedPath != expectedPath
         AND projectName IS NOT NULL
         AND projectName IS NOT EMPTY
END FUNCTION
```

### Examples

- `projectName = "camila"` → ruta usada: `.../camila` → `detectAppConfig` no encuentra
  `package.json` → error `"No se encontraron scripts en 'camila'"` (bug)
- `projectName = "camila"` → ruta correcta: `.../proyectos/camila` → `detectAppConfig`
  encuentra `package.json` con script `start` → proceso lanzado, URL devuelta (fix)
- `projectName = "eduardo"` → mismo comportamiento defectuoso/correcto que arriba
- `projectName = ""` → el endpoint ya valida y devuelve 400 antes de construir la ruta
  (no afectado por el fix)

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- `POST /api/runner/stop` debe continuar deteniendo el proceso y limpiando `runningApps`
- `POST /api/runner/start` con un proyecto ya corriendo debe continuar devolviendo la URL
  existente sin relanzar el proceso (`already: true`)
- El pipeline `/api/pipeline/run-stream` usa `path.join(baseDir, projectName)` donde
  `baseDir = VAULT_ROOT_PY` — este comportamiento NO debe cambiar (genera proyectos en raíz)
- `/api/executor/exec` usa `path.join(VAULT_ROOT_PY, projectName)` — debe actualizarse
  igual que el runner para mantener consistencia
- La lógica de `detectAppConfig`, `guessPort`, `broadcast` y SSE no cambia

**Scope:**
Todos los inputs que NO involucren la construcción de `projectPath` en el runner/executor
deben quedar completamente inalterados. Esto incluye:
- Endpoints de chat, blackboard, knowledge base, notificaciones, modelos
- Lógica de autenticación y métricas
- Comportamiento del frontend (`PreviewPanel.jsx`, `FolderPanel.jsx`)

## Hypothesized Root Cause

1. **Ruta base incorrecta en el runner**: Las rutas de `/api/runner/start`, `/api/runner/stop`,
   `/api/runner/status/:project` y `/api/runner/configs/:project` usan
   `path.join(VAULT_ROOT_PY, projectName)` en lugar de
   `path.join(VAULT_ROOT_PY, "proyectos", projectName)`

2. **Ruta base incorrecta en el executor**: `/api/executor/run-stream` y `/api/executor/exec`
   tienen la misma discrepancia — construyen `projectPath` sin el segmento `"proyectos"`

3. **Inconsistencia con `/api/fs/tree`**: Este endpoint sí usa correctamente
   `path.join(VAULT_ROOT, "proyectos")` como raíz, pero el runner nunca adoptó ese mismo
   prefijo

4. **Sin validación de existencia de ruta**: El runner no verifica si `projectPath` existe
   antes de llamar a `detectAppConfig`, por lo que el error se manifiesta como "sin scripts"
   en lugar de "directorio no encontrado"

## Correctness Properties

Property 1: Bug Condition — Runner resuelve ruta con subdirectorio proyectos/

_For any_ `projectName` no vacío enviado a `/api/runner/start`, `/api/runner/stop`,
`/api/runner/status/:project`, `/api/runner/configs/:project` o `/api/executor/run-stream`,
el sistema fijado SHALL construir `projectPath` como
`path.join(VAULT_ROOT_PY, "proyectos", projectName)`, de modo que `detectAppConfig` pueda
encontrar los archivos del proyecto y el runner pueda lanzar el proceso correctamente.

**Validates: Requirements 2.1, 2.2**

Property 2: Preservation — Comportamiento de stop y re-run sin cambios

_For any_ `projectName` presente en `runningApps`, el sistema fijado SHALL producir el mismo
resultado que el original para las operaciones de stop (terminar proceso, limpiar mapa) y
re-run (devolver URL existente sin relanzar), preservando toda la lógica de gestión de
procesos activos.

**Validates: Requirements 3.1, 3.3**

## Fix Implementation

### Changes Required

**File**: `project/backend/server.js`

**Specific Changes**:

1. **`/api/runner/status/:project`** — cambiar construcción de `projectPath`:
   ```js
   // Antes
   // (no construye projectPath explícitamente, pero detectAppConfig sí lo necesita)
   // La ruta se infiere en detectAppConfig desde runningApps — no aplica aquí directamente

   // El status solo lee runningApps, no construye ruta → sin cambio necesario
   ```

2. **`/api/runner/configs/:project`** — cambiar `projectPath`:
   ```js
   // Antes
   const projectPath = path.join(VAULT_ROOT_PY, req.params.project);
   // Después
   const projectPath = path.join(VAULT_ROOT_PY, "proyectos", req.params.project);
   ```

3. **`/api/runner/start`** — cambiar `projectPath`:
   ```js
   // Antes
   const projectPath = path.join(VAULT_ROOT_PY, projectName);
   // Después
   const projectPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);
   ```

4. **`/api/executor/run-stream`** — cambiar `projectPath`:
   ```js
   // Antes
   const projectPath = path.join(VAULT_ROOT_PY, projectName);
   // Después
   const projectPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);
   ```

5. **`/api/executor/exec`** — cambiar `projectPath`:
   ```js
   // Antes
   const projectPath = path.join(VAULT_ROOT_PY, projectName);
   // Después
   const projectPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);
   ```

**Note**: `/api/pipeline/run-stream` usa `baseDir = VAULT_ROOT_PY` con `projectName` para
generar proyectos nuevos en la raíz — este comportamiento es intencional y NO debe cambiarse.

## Testing Strategy

### Validation Approach

La estrategia sigue dos fases: primero ejecutar tests en el código sin corregir para
confirmar el bug y la causa raíz, luego verificar que el fix produce el comportamiento
correcto y no rompe nada existente.

### Exploratory Bug Condition Checking

**Goal**: Demostrar el bug ANTES del fix. Confirmar que la ruta incorrecta es la causa raíz.

**Test Plan**: Llamar a `detectAppConfig` con la ruta incorrecta (`VAULT_ROOT_PY/camila`) y
con la ruta correcta (`VAULT_ROOT_PY/proyectos/camila`) y comparar los resultados. Ejecutar
en código sin corregir para observar el fallo.

**Test Cases**:
1. **Ruta incorrecta devuelve configs vacío**: `detectAppConfig(path.join(VAULT_ROOT_PY, "camila"))` → `[]` (falla en código sin fix)
2. **Ruta correcta devuelve configs**: `detectAppConfig(path.join(VAULT_ROOT_PY, "proyectos", "camila"))` → array con al menos un config
3. **POST /api/runner/start con proyecto real**: devuelve `{ error: "No se encontraron scripts..." }` en código sin fix
4. **GET /api/runner/configs/camila**: devuelve `{ configs: [] }` en código sin fix

**Expected Counterexamples**:
- `detectAppConfig` devuelve `[]` para la ruta sin `proyectos/`
- Causa confirmada: el segmento `"proyectos"` falta en la construcción de `projectPath`

### Fix Checking

**Goal**: Verificar que para todos los inputs donde la condición de bug se cumple, el sistema
fijado produce el comportamiento correcto.

**Pseudocode:**
```
FOR ALL projectName WHERE isBugCondition(projectName, path.join(VAULT_ROOT_PY, projectName)) DO
  result := runner_start_fixed(projectName)
  ASSERT result.ok == true OR result.error != "No se encontraron scripts"
  ASSERT projectPath_used == path.join(VAULT_ROOT_PY, "proyectos", projectName)
END FOR
```

### Preservation Checking

**Goal**: Verificar que para inputs donde la condición de bug NO se cumple (stop, re-run,
URL manual), el sistema fijado produce el mismo resultado que el original.

**Pseudocode:**
```
FOR ALL projectName WHERE NOT isBugCondition(projectName, correctPath) DO
  ASSERT runner_stop_original(projectName) == runner_stop_fixed(projectName)
  ASSERT runner_start_already_running_original(projectName) == runner_start_already_running_fixed(projectName)
END FOR
```

**Testing Approach**: Property-based testing es recomendado para preservation porque:
- Genera muchos `projectName` aleatorios y verifica que la lógica de `runningApps` no cambia
- Detecta edge cases (nombres con espacios, caracteres especiales, strings vacíos)
- Garantiza que el comportamiento de stop/re-run es idéntico antes y después del fix

**Test Cases**:
1. **Stop preservation**: Proyecto en `runningApps` → stop devuelve `{ ok: true }` y elimina entrada del mapa
2. **Re-run preservation**: Proyecto ya corriendo → start devuelve `{ ok: true, already: true, url: ... }`
3. **Configs endpoint**: `GET /api/runner/configs/camila` devuelve configs no vacíos tras el fix

### Unit Tests

- Verificar que `detectAppConfig(path.join(VAULT_ROOT_PY, "proyectos", "camila"))` devuelve configs válidos
- Verificar que `detectAppConfig(path.join(VAULT_ROOT_PY, "camila"))` devuelve `[]` (confirma bug)
- Verificar que `POST /api/runner/start` con proyecto real devuelve `ok: true` tras el fix
- Verificar edge case: `projectName` vacío sigue devolviendo 400

### Property-Based Tests

- Para cualquier `projectName` string no vacío, la ruta construida por el runner siempre
  contiene el segmento `"proyectos"` como penúltimo componente
- Para cualquier `projectName` en `runningApps`, stop siempre elimina la entrada del mapa
  independientemente del valor de `projectName`
- Para cualquier `projectName` ya en `runningApps`, start siempre devuelve `already: true`
  sin lanzar un nuevo proceso

### Integration Tests

- Flujo completo: seleccionar proyecto en `FolderPanel` → presionar ▶ Run → verificar que
  el iframe muestra la URL de la app
- Flujo stop: app corriendo → presionar ■ Stop → verificar que el proceso termina y el
  iframe se limpia
- Flujo re-run: app corriendo → presionar ▶ Run de nuevo → verificar que devuelve la misma
  URL sin relanzar el proceso
