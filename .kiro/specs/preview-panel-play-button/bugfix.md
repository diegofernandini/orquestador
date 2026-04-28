# Bugfix Requirements Document

## Introduction

El botón ▶ Run del panel de preview (`PreviewPanel`) no levanta la aplicación del proyecto seleccionado por el usuario. El flujo actual llama a `/api/runner/start` con el nombre del proyecto, pero el runner busca la carpeta en la raíz del workspace (`VAULT_ROOT_PY`) mientras que `FolderPanel` lista proyectos desde el subdirectorio `proyectos/`. Esta discrepancia de rutas hace que el runner no encuentre los archivos del proyecto y falle.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN el usuario selecciona una carpeta en `FolderPanel` y presiona ▶ Run en `PreviewPanel` THEN el runner busca el proyecto en `<VAULT_ROOT>/projectName` en lugar de `<VAULT_ROOT>/proyectos/projectName`

1.2 WHEN `/api/runner/start` no encuentra `package.json` en la ruta incorrecta THEN devuelve error `"No se encontraron scripts en '${projectName}'"` y el iframe permanece vacío

1.3 WHEN el error ocurre THEN `PreviewPanel` muestra el mensaje de error pero no hay forma de que el usuario entienda que es un problema de ruta

### Expected Behavior (Correct)

2.1 WHEN el usuario presiona ▶ Run con un proyecto seleccionado THEN el sistema SHALL buscar el proyecto en `<VAULT_ROOT>/proyectos/projectName`

2.2 WHEN el runner encuentra el proyecto y detecta sus scripts THEN el sistema SHALL lanzar el proceso y devolver la URL de la aplicación

2.3 WHEN la aplicación está corriendo THEN el sistema SHALL mostrar la URL en el iframe del `PreviewPanel`

### Unchanged Behavior (Regression Prevention)

3.1 WHEN el usuario presiona ■ Stop THEN el sistema SHALL CONTINUE TO detener el proceso y limpiar el iframe

3.2 WHEN el usuario ingresa una URL manualmente THEN el sistema SHALL CONTINUE TO cargar esa URL en el iframe

3.3 WHEN la aplicación ya está corriendo y el usuario presiona ▶ Run de nuevo THEN el sistema SHALL CONTINUE TO devolver la URL existente sin relanzar el proceso

3.4 WHEN el pipeline de desarrollo está en ejecución THEN el sistema SHALL CONTINUE TO funcionar sin interferencia
