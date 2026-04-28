# Bugfix Requirements Document

## Introduction

Cuando la burbuja de chat pertenece al agente orquestador, el checklist asociado a la tarea se marca automáticamente como completado al finalizar el streaming de texto. Este comportamiento es incorrecto: el checklist solo debería confirmarse como completado cuando el usuario lo hace explícitamente, no como efecto secundario del fin del streaming del orquestador.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN el streaming de texto del agente orquestador finaliza (evento `step_done` o fin de stream) THEN el sistema marca automáticamente el checklist de la tarea como completado

1.2 WHEN la burbuja de conversación activa corresponde al rol `orquestador` y el streaming termina THEN el sistema actualiza el estado del checklist a "checked" sin intervención del usuario

### Expected Behavior (Correct)

2.1 WHEN el streaming de texto del agente orquestador finaliza THEN el sistema SHALL dejar el estado del checklist sin cambios (ni marcado ni desmarcado)

2.2 WHEN la burbuja de conversación activa corresponde al rol `orquestador` y el streaming termina THEN el sistema SHALL NO modificar el estado del checklist de ninguna tarea

### Unchanged Behavior (Regression Prevention)

3.1 WHEN el usuario marca manualmente un ítem del checklist como completado THEN el sistema SHALL CONTINUE TO actualizar el estado del checklist correctamente

3.2 WHEN el streaming de agentes distintos al orquestador (arquitectura, implementacion, review) finaliza THEN el sistema SHALL CONTINUE TO comportarse sin afectar el estado del checklist

3.3 WHEN el pipeline completo de 4 agentes termina THEN el sistema SHALL CONTINUE TO procesar el evento `done` con la misma lógica de negocio actual, sin marcar el checklist automáticamente
