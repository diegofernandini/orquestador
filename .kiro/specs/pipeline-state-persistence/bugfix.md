# Bugfix Requirements Document

## Introduction

Al refrescar la página, el pipeline pierde el objetivo original del usuario (`goal`) en dos puntos distintos: el blackboard no persiste el `goal` al escribir el estado del pipeline, y `currentGoalRef` en `Chat.jsx` es un ref en memoria que se resetea al recargar. Como consecuencia, al reanudar o iterar tras un refresco, el pipeline se ejecuta con `"(reanudando)"` como objetivo en lugar del texto real del usuario, lo que produce outputs de agentes sin contexto correcto.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN el usuario inicia un pipeline con un `goal` y luego refresca la página THEN el sistema no persiste el `goal` original en ningún almacenamiento duradero (ni en el blackboard ni en otro archivo)

1.2 WHEN el frontend consulta `/api/pipeline/state` tras un refresco THEN el sistema retorna `hasPending: true` con `projectName` y `nextStep` pero sin el `goal` original del usuario

1.3 WHEN el usuario acepta reanudar o iterar tras un refresco THEN el sistema llama a `runPipeline` con `goal: "(reanudando)"` en lugar del objetivo real, porque `currentGoalRef` fue reseteado al recargar la página

### Expected Behavior (Correct)

2.1 WHEN el usuario inicia un pipeline con un `goal` THEN el sistema SHALL persistir ese `goal` en almacenamiento duradero (junto al estado del pipeline) para que sobreviva un refresco de página

2.2 WHEN el frontend consulta `/api/pipeline/state` tras un refresco THEN el sistema SHALL retornar el `goal` original del usuario junto con `projectName`, `nextStep` y `completed`

2.3 WHEN el usuario acepta reanudar o iterar tras un refresco THEN el sistema SHALL llamar a `runPipeline` con el `goal` real recuperado del estado persistido, no con el string `"(reanudando)"`

### Unchanged Behavior (Regression Prevention)

3.1 WHEN el usuario inicia un pipeline nuevo sin refrescar la página THEN el sistema SHALL CONTINUE TO ejecutar el pipeline con el `goal` provisto directamente por el usuario en esa sesión

3.2 WHEN el pipeline completa los 4 pasos sin interrupción THEN el sistema SHALL CONTINUE TO escribir el blackboard con el contenido de los agentes tal como lo hace actualmente

3.3 WHEN el usuario pausa y reanuda el pipeline dentro de la misma sesión (sin refrescar) THEN el sistema SHALL CONTINUE TO reanudar correctamente usando el `currentGoalRef` en memoria

3.4 WHEN `/api/pipeline/state` se consulta y el blackboard está vacío o no existe THEN el sistema SHALL CONTINUE TO retornar `{ hasPending: false }` sin errores
