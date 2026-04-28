# Bugfix Requirements Document

## Introduction

El sistema de agentes (Orquestador, Arquitectura, Implementación, Review, Ejecutador) produce outputs con formato markdown inconsistente entre sí. Algunos agentes devuelven bloques de código sin encabezados, otros usan listas sin estructura jerárquica, y el agente de Implementación a veces omite el prefijo `### FILE:` requerido. Esto rompe el autoguardado de archivos, dificulta la lectura del blackboard y hace que el pipeline sea frágil ante variaciones de formato.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN el Orquestador genera su plan THEN el sistema produce texto en prosa libre sin encabezados markdown estructurados ni secciones definidas

1.2 WHEN el agente de Arquitectura genera el diseño THEN el sistema produce listas y texto sin una estructura de encabezados consistente con el resto del pipeline

1.3 WHEN el agente de Implementación genera código THEN el sistema a veces omite el prefijo `### FILE: <proyecto>/ruta/archivo.ext` requerido para el autoguardado, o lo formatea de manera diferente

1.4 WHEN el agente de Review genera su reporte THEN el sistema produce texto libre en lugar de la lista estructurada de `[ ] PASS` / `[ ] FAIL — <motivo>` definida en sus reglas

1.5 WHEN cualquier agente recibe un system prompt inline en `orquestador.py` THEN el sistema usa instrucciones de formato distintas a las definidas en los archivos `02_Agent_Memory/*.md`

### Expected Behavior (Correct)

2.1 WHEN el Orquestador genera su plan THEN el sistema SHALL producir un documento con encabezados markdown de nivel 2 (`##`) para cada sección (Objetivo, Requerimientos, Fases)

2.2 WHEN el agente de Arquitectura genera el diseño THEN el sistema SHALL producir un documento con encabezados markdown de nivel 2 y listas con guiones para estructura de archivos, patrones y módulos

2.3 WHEN el agente de Implementación genera código THEN el sistema SHALL incluir obligatoriamente el prefijo `### FILE: <proyecto>/ruta/archivo.ext` seguido de un bloque de código con el lenguaje especificado para cada archivo generado

2.4 WHEN el agente de Review genera su reporte THEN el sistema SHALL producir exclusivamente una lista de ítems con formato `[ ] PASS` o `[ ] FAIL — <motivo>` por cada criterio revisado, sin texto libre adicional

2.5 WHEN cualquier agente es invocado desde `orquestador.py` THEN el sistema SHALL usar el contenido del archivo `02_Agent_Memory/<Agente>Rules.md` correspondiente como system prompt base, sin reemplazarlo con prompts inline

### Unchanged Behavior (Regression Prevention)

3.1 WHEN el pipeline completo se ejecuta con una tarea válida THEN el sistema SHALL CONTINUE TO producir los cuatro outputs (Orquestador, Arquitectura, Implementación, Review) en secuencia

3.2 WHEN el agente de Implementación genera archivos con el formato `### FILE:` correcto THEN el sistema SHALL CONTINUE TO autoguardar los archivos en disco mediante `extract_and_save_files`

3.3 WHEN el usuario solicita reanudar una tarea previa desde el blackboard THEN el sistema SHALL CONTINUE TO reutilizar las fases ya completadas sin regenerarlas

3.4 WHEN se detecta intención de ejecución en el input del usuario THEN el sistema SHALL CONTINUE TO derivar al Agente Ejecutador en lugar de iniciar el pipeline de desarrollo

3.5 WHEN el resultado final del pipeline se escribe en el blackboard THEN el sistema SHALL CONTINUE TO usar la estructura de secciones `## 1.`, `## 2.`, `## 3.`, `## 4.` que permite la reanudación por `load_blackboard_state`
