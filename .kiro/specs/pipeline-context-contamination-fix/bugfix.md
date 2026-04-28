# Bugfix Requirements Document

## Introduction

Los agentes del pipeline (Arquitecto e Implementador) interpretan la metadata interna del pipeline como componentes del dominio del software a construir. El output del Orquestador incluye una sección `## Fases` que lista los agentes del sistema (Orquestador, Arquitectura, Implementación, Review) con sus modelos. Al pasar ese output sin filtrar al Arquitecto, este lo trata como módulos del sistema a diseñar, generando componentes llamados "Orquestador", "Arquitectura", etc. El Implementador luego convierte esos "módulos" en clases reales de código dentro del proyecto del usuario. El Review no detecta el error y además no respeta su formato de salida obligatorio.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN el Orquestador genera su output THEN el sistema incluye una sección `## Fases` con los nombres y modelos de los agentes del pipeline mezclada con los requerimientos del dominio

1.2 WHEN el Arquitecto recibe el output completo del Orquestador (incluyendo `## Fases`) THEN el sistema interpreta los nombres de los agentes del pipeline como módulos del sistema a diseñar, creando componentes llamados "Orquestador", "Arquitectura", "Implementación", "Review"

1.3 WHEN el Implementador recibe el diseño contaminado del Arquitecto THEN el sistema genera clases de código (`class Orquestador`, `class Arquitectura`, etc.) dentro del proyecto del usuario que corresponden a artefactos del pipeline y no al dominio solicitado

1.4 WHEN el Review recibe código contaminado con artefactos del pipeline THEN el sistema no detecta que las clases implementadas son artefactos del pipeline y no componentes del dominio

1.5 WHEN el Review produce su output THEN el sistema escribe prosa libre en lugar del formato obligatorio `[ ] PASS/FAIL`

### Expected Behavior (Correct)

2.1 WHEN el Orquestador genera su output THEN el sistema SHALL producir únicamente secciones de dominio (`## Objetivo`, `## Requerimientos`) sin incluir metadata del pipeline como `## Fases`

2.2 WHEN el Arquitecto recibe el output del Orquestador THEN el sistema SHALL diseñar únicamente módulos correspondientes al dominio del usuario, ignorando cualquier referencia a los agentes del pipeline

2.3 WHEN el Implementador recibe el diseño del Arquitecto THEN el sistema SHALL generar únicamente código correspondiente al dominio del usuario, ignorando cualquier artefacto del pipeline presente en el contexto

2.4 WHEN el Review recibe el código implementado THEN el sistema SHALL detectar y reportar como FAIL si el código contiene clases o módulos que correspondan a nombres de agentes del pipeline (Orquestador, Arquitectura, Implementación, Review)

2.5 WHEN el Review produce su output THEN el sistema SHALL escribir exclusivamente líneas con formato `[ ] PASS — <criterio>` o `[ ] FAIL — <motivo>`, sin prosa libre

### Unchanged Behavior (Regression Prevention)

3.1 WHEN el usuario solicita construir un proyecto con módulos de dominio legítimos THEN el sistema SHALL CONTINUE TO generar la arquitectura y el código correctamente para esos módulos

3.2 WHEN el Orquestador descompone una tarea THEN el sistema SHALL CONTINUE TO producir el objetivo y los requerimientos del dominio con el mismo nivel de detalle

3.3 WHEN el Implementador recibe una arquitectura válida sin contaminación THEN el sistema SHALL CONTINUE TO generar archivos con el formato `### FILE: <proyecto>/ruta` y código funcional completo

3.4 WHEN el Review evalúa código correcto que cumple con la arquitectura THEN el sistema SHALL CONTINUE TO reportar `[ ] PASS` para cada criterio cumplido

3.5 WHEN el pipeline se reanuda desde el blackboard THEN el sistema SHALL CONTINUE TO reutilizar correctamente los resultados previos de cada fase
