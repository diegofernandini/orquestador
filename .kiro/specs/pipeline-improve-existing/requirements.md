# Requirements Document

## Introduction

Cuando el directorio de un proyecto ya contiene archivos, el pipeline de generación de código debe operar en "modo mejora": los agentes Arquitectura e Implementación deben leer el contenido de los archivos existentes relevantes (no solo el árbol de nombres) para entender el estado actual del proyecto y generar código que extienda o modifique lo existente de forma coherente, en lugar de sobreescribirlo ciegamente.

## Glossary

- **Pipeline**: Secuencia de 4 agentes: Orquestador → Arquitectura → Implementación → Review, ejecutada en `server.js`.
- **Agente_Arquitectura**: Agente que diseña la estructura técnica del proyecto. Recibe el árbol de archivos y el plan del Orquestador.
- **Agente_Implementacion**: Agente que genera el código final usando el formato `### FILE: ruta/archivo.ext`.
- **Modo_Mejora**: Modo de operación activado cuando el directorio del proyecto ya contiene archivos. En este modo los agentes reciben el contenido de los archivos existentes relevantes.
- **Modo_Creacion**: Modo de operación activado cuando el directorio del proyecto está vacío o no existe. Comportamiento actual sin cambios.
- **Archivo_Relevante**: Archivo existente en el proyecto cuyo contenido es pertinente para la tarea actual (excluye `node_modules`, `.git`, `dist`).
- **getProjectTree**: Función en `server.js` que recorre el directorio del proyecto y devuelve el árbol de nombres de archivos.
- **getProjectFiles**: Nueva función en `server.js` que lee y devuelve el contenido de los archivos existentes relevantes.
- **VAULT_ROOT_PY**: Directorio raíz donde se almacenan los proyectos generados.

---

## Requirements

### Requirement 1: Detección del modo de operación

**User Story:** Como orquestador del pipeline, quiero saber si el proyecto ya tiene archivos antes de invocar a los agentes, para que el pipeline pueda operar en el modo correcto.

#### Acceptance Criteria

1. WHEN el endpoint `/api/pipeline/run-stream` recibe una petición, THE Pipeline SHALL determinar si el directorio `VAULT_ROOT_PY/<projectName>/` contiene archivos (excluyendo `node_modules`, `.git` y `dist`).
2. WHEN el directorio del proyecto contiene al menos un archivo, THE Pipeline SHALL activar el Modo_Mejora para esa ejecución.
3. WHEN el directorio del proyecto está vacío o no existe, THE Pipeline SHALL activar el Modo_Creacion y mantener el comportamiento actual sin cambios.

---

### Requirement 2: Lectura del contenido de archivos existentes

**User Story:** Como agente Arquitectura, quiero recibir el contenido de los archivos existentes del proyecto, para poder diseñar cambios coherentes con el código ya escrito.

#### Acceptance Criteria

1. WHEN el Modo_Mejora está activo, THE Pipeline SHALL invocar `getProjectFiles` para leer el contenido de los archivos existentes relevantes antes de llamar al Agente_Arquitectura.
2. THE `getProjectFiles` SHALL recorrer recursivamente el directorio del proyecto y excluir las carpetas `node_modules`, `.git` y `dist`.
3. THE `getProjectFiles` SHALL retornar un string con el contenido de cada archivo en el formato:
   ```
   ### EXISTING FILE: <ruta relativa al proyecto>
   ```<lenguaje>
   <contenido>
   ```
   ```
4. IF un archivo no puede leerse (error de permisos u otro), THEN THE `getProjectFiles` SHALL omitir ese archivo y continuar con los demás.
5. WHERE el tamaño total del contenido de archivos supera 50.000 caracteres, THE `getProjectFiles` SHALL truncar los archivos menos relevantes (priorizando los más pequeños y los de mayor nivel en el árbol) hasta no superar ese límite, e incluir una nota indicando qué archivos fueron omitidos.

---

### Requirement 3: Contexto enriquecido para el Agente_Arquitectura en Modo_Mejora

**User Story:** Como agente Arquitectura, quiero recibir el contenido real de los archivos existentes junto con el plan del Orquestador, para diseñar una solución que extienda o modifique el proyecto de forma coherente.

#### Acceptance Criteria

1. WHEN el Modo_Mejora está activo, THE Agente_Arquitectura SHALL recibir en su prompt de usuario: el plan del Orquestador, el árbol de archivos del proyecto y el contenido de los archivos existentes obtenido por `getProjectFiles`.
2. WHEN el Modo_Mejora está activo, THE Agente_Arquitectura SHALL recibir en su prompt de sistema una instrucción explícita indicando que el proyecto ya tiene código existente y que debe diseñar cambios que lo extiendan o modifiquen sin reemplazarlo innecesariamente.
3. WHEN el Modo_Creacion está activo, THE Agente_Arquitectura SHALL recibir el mismo prompt que en el comportamiento actual, sin cambios.

---

### Requirement 4: Contexto enriquecido para el Agente_Implementacion en Modo_Mejora

**User Story:** Como agente Implementación, quiero conocer el contenido de los archivos existentes, para generar código que modifique o extienda lo que ya existe en lugar de sobreescribirlo con una versión nueva desde cero.

#### Acceptance Criteria

1. WHEN el Modo_Mejora está activo, THE Agente_Implementacion SHALL recibir en su prompt de usuario: la arquitectura del Agente_Arquitectura y el contenido de los archivos existentes obtenido por `getProjectFiles`.
2. WHEN el Modo_Mejora está activo, THE Agente_Implementacion SHALL recibir en su prompt de sistema una instrucción explícita indicando que debe modificar o extender los archivos existentes, preservando la lógica que no sea afectada por la tarea.
3. WHEN el Modo_Creacion está activo, THE Agente_Implementacion SHALL recibir el mismo prompt que en el comportamiento actual, sin cambios.

---

### Requirement 5: Preservación del formato de salida del Agente_Implementacion

**User Story:** Como pipeline, quiero que el Agente_Implementacion siga usando el formato `### FILE:` para todos los archivos que genere, para que `extractAndSaveFiles` pueda procesarlos correctamente tanto en Modo_Creacion como en Modo_Mejora.

#### Acceptance Criteria

1. THE Agente_Implementacion SHALL usar el formato `### FILE: <ruta>` para cada archivo generado o modificado, independientemente del modo de operación activo.
2. WHEN `extractAndSaveFiles` procesa la salida del Agente_Implementacion en Modo_Mejora, THE Pipeline SHALL sobreescribir únicamente los archivos incluidos en la salida del agente, dejando intactos los archivos existentes no mencionados.

---

### Requirement 6: Trazabilidad del modo de operación

**User Story:** Como desarrollador que usa el pipeline, quiero saber en qué modo operó el pipeline, para entender si los archivos existentes fueron considerados.

#### Acceptance Criteria

1. WHEN el pipeline inicia en Modo_Mejora, THE Pipeline SHALL emitir un evento SSE de tipo `mode` con el valor `"improve"` antes del primer `step_start`.
2. WHEN el pipeline inicia en Modo_Creacion, THE Pipeline SHALL emitir un evento SSE de tipo `mode` con el valor `"create"` antes del primer `step_start`.
