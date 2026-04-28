# Implementation Plan: pipeline-improve-existing

## Overview

Añadir soporte de Modo_Mejora al pipeline en `project/backend/server.js`. Los cambios son aditivos: dos nuevas funciones utilitarias, detección de modo al inicio del endpoint, bifurcación de prompts en Arquitectura e Implementación, y emisión del evento SSE `mode`. Se añaden tests con fast-check para las 7 propiedades de corrección.

## Tasks

- [x] 1. Implementar `hasExistingFiles(projectPath)` en `server.js`
  - Añadir la función antes del endpoint `/api/pipeline/run-stream`
  - Recorrer recursivamente `projectPath` con `fs.readdirSync` excluyendo `node_modules`, `.git`, `dist`
  - Retornar `true` al encontrar el primer archivo; retornar `false` si el directorio no existe o está vacío
  - _Requirements: 1.1, 1.2, 1.3_

  - [ ]* 1.1 Escribir property test — Property 1: Detección correcta de archivos existentes
    - **Property 1: `hasExistingFiles` retorna `true` ↔ existe al menos un archivo fuera de carpetas excluidas**
    - Generador: árbol de archivos aleatorio con/sin carpetas excluidas usando fast-check
    - Tag: `// Feature: pipeline-improve-existing, Property 1`
    - **Validates: Requirements 1.1, 1.2, 1.3**

- [x] 2. Implementar `getProjectFiles(projectPath, maxChars = 50000)` en `server.js`
  - Añadir la función después de `hasExistingFiles`
  - Recopilar archivos recursivamente excluyendo `node_modules`, `.git`, `dist`
  - Ordenar por profundidad de ruta (ascendente) y tamaño (ascendente)
  - Formatear cada archivo como `### EXISTING FILE: <ruta relativa>\n\`\`\`ext\n<contenido>\n\`\`\``
  - Concatenar hasta `maxChars`; si se trunca, añadir `<!-- Archivos omitidos por límite de contexto: ... -->`
  - Si `fs.readFileSync` lanza, omitir el archivo y continuar
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [ ]* 2.1 Escribir property test — Property 2: Exclusión de carpetas ignoradas
    - **Property 2: la salida no contiene rutas de `node_modules`, `.git` ni `dist`**
    - Generador: directorio con archivos en rutas aleatorias incluyendo carpetas excluidas
    - Tag: `// Feature: pipeline-improve-existing, Property 2`
    - **Validates: Requirements 2.2**

  - [ ]* 2.2 Escribir property test — Property 3: Formato correcto de archivos existentes
    - **Property 3: cada archivo incluido aparece con encabezado `### EXISTING FILE: <ruta>`**
    - Generador: conjunto de N archivos con contenido aleatorio
    - Tag: `// Feature: pipeline-improve-existing, Property 3`
    - **Validates: Requirements 2.3**

  - [ ]* 2.3 Escribir property test — Property 4: Límite de caracteres respetado
    - **Property 4: cuando el total supera 50.000 chars, la salida no supera ese límite y contiene nota de omisión**
    - Generador: conjunto de archivos con tamaño total > 50.000 chars
    - Tag: `// Feature: pipeline-improve-existing, Property 4`
    - **Validates: Requirements 2.5**

- [x] 3. Checkpoint — Verificar funciones utilitarias
  - Asegurarse de que `hasExistingFiles` y `getProjectFiles` pasan todos sus tests antes de continuar.

- [x] 4. Detectar modo e emitir evento SSE `mode` en `/api/pipeline/run-stream`
  - Al inicio del bloque `try`, antes del paso 1 (Orquestador), añadir:
    ```js
    const projectPath = path.join(baseDir, projectName);
    const improveMode = hasExistingFiles(projectPath);
    send({ type: "mode", value: improveMode ? "improve" : "create" });
    ```
  - Declarar `existingFiles = ""` y, si `improveMode`, asignar `existingFiles = getProjectFiles(projectPath)`
  - El evento `mode` debe emitirse incluso cuando `fromStep > 0`
  - _Requirements: 1.1, 1.2, 1.3, 6.1, 6.2_

  - [ ]* 4.1 Escribir property test — Property 7: Evento SSE de modo emitido correctamente
    - **Property 7: el primer evento SSE es `{type:"mode", value:"improve"|"create"}` según `hasExistingFiles`**
    - Generador: booleano aleatorio para `hasExistingFiles`; mockear la función
    - Tag: `// Feature: pipeline-improve-existing, Property 7`
    - **Validates: Requirements 6.1, 6.2**

- [x] 5. Bifurcar prompts del Agente_Arquitectura según modo
  - En el paso 2 (Arquitectura), reemplazar `arqSys` y `arqInput` por lógica condicional:
    - Modo_Creacion: mantener los strings actuales sin cambios
    - Modo_Mejora — sistema:
      ```
      Eres el Agente de Arquitectura. El proyecto YA TIENE código existente.
      Tu tarea es diseñar cambios que EXTIENDAN o MODIFIQUEN el proyecto existente
      de forma coherente, sin reemplazar innecesariamente lo que ya funciona.
      IMPORTANTE: NO escribas código. Solo define estructura, patrones y responsabilidades.
      ```
    - Modo_Mejora — usuario: incluir `orqResult`, `tree` y `existingFiles`
  - _Requirements: 3.1, 3.2, 3.3_

  - [ ]* 5.1 Escribir property test — Property 5: Prompt del arquitecto contiene todo el contexto en Modo_Mejora
    - **Property 5: el user prompt del arquitecto contiene `orqResult`, `tree` y `existingFiles`**
    - Generador: strings aleatorios para los tres componentes
    - Tag: `// Feature: pipeline-improve-existing, Property 5`
    - **Validates: Requirements 3.1**

- [x] 6. Bifurcar prompts del Agente_Implementacion según modo
  - En el paso 3 (Implementación), reemplazar `impSys` y el user input por lógica condicional:
    - Modo_Creacion: mantener los strings actuales sin cambios
    - Modo_Mejora — sistema:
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
    - Modo_Mejora — usuario: incluir `arqResult` y `existingFiles`
  - _Requirements: 4.1, 4.2, 4.3, 5.1_

  - [ ]* 6.1 Escribir property test — Property 6: Prompt del implementador contiene todo el contexto en Modo_Mejora
    - **Property 6: el user prompt del implementador contiene `arqResult` y `existingFiles`**
    - Generador: strings aleatorios para ambos componentes
    - Tag: `// Feature: pipeline-improve-existing, Property 6`
    - **Validates: Requirements 4.1**

- [x] 7. Checkpoint final — Asegurarse de que todos los tests pasan
  - Ejecutar `node --test server.test.js` y verificar que los 7 property tests y los unit tests existentes pasan sin errores.

## Notes

- Las tareas marcadas con `*` son opcionales y pueden omitirse para un MVP más rápido
- El diseño usa **fast-check** (JavaScript) con mínimo 100 iteraciones por propiedad
- Cada property test debe incluir el tag `// Feature: pipeline-improve-existing, Property N`
- Los cambios son aditivos: Modo_Creacion no debe verse afectado en ningún caso
- `fast-check` debe añadirse como devDependency en `project/backend/package.json` si no está presente
