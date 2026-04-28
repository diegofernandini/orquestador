# Pipeline Context Contamination Fix — Bugfix Design

## Overview

El pipeline de agentes sufre contaminación de contexto: el output del Orquestador incluye una sección `## Fases` que lista los agentes internos del sistema (Orquestador, Arquitectura, Implementación, Review) con sus modelos. Al pasar ese output sin filtrar al Arquitecto, este lo interpreta como módulos del dominio a diseñar. El Implementador luego genera clases reales con esos nombres dentro del proyecto del usuario. El Review no detecta el error.

La estrategia de fix es de dos capas: (1) eliminar la fuente del problema en `OrquestadorRules.md` y filtrar la sección `## Fases` en `orquestador.py` antes de pasarla al Arquitecto, y (2) agregar reglas defensivas en los agentes downstream para ignorar referencias al pipeline aunque lleguen por otras vías.

## Glossary

- **Bug_Condition (C)**: El output del Orquestador contiene la sección `## Fases` con nombres de agentes del pipeline, y ese output se pasa sin filtrar al Arquitecto.
- **Property (P)**: El diseño del Arquitecto y el código del Implementador contienen únicamente módulos del dominio del usuario, sin artefactos del pipeline.
- **Preservation**: El pipeline sigue funcionando correctamente para tareas de dominio legítimas sin contaminación.
- **`run_agent_pipeline`**: Función en `orquestador.py` que ejecuta la cadena de agentes secuencialmente.
- **`orquestador_result`**: Variable que contiene el output del Orquestador antes de pasarlo al Arquitecto.
- **Agentes del pipeline**: Orquestador, Arquitectura, Implementación, Review — nombres reservados del sistema interno.

## Bug Details

### Bug Condition

El bug se manifiesta cuando el Orquestador incluye la sección `## Fases` en su output y ese output se pasa directamente al Arquitecto sin filtrar. El Arquitecto no tiene instrucciones para ignorar referencias a los agentes del pipeline, por lo que los trata como módulos del dominio.

**Formal Specification:**
```
FUNCTION isBugCondition(orquestador_output)
  INPUT: orquestador_output de tipo string
  OUTPUT: boolean

  RETURN "## Fases" IN orquestador_output
         AND orquestador_output contiene nombres de agentes del pipeline
             ("Orquestador", "Arquitectura", "Implementación", "Review")
END FUNCTION
```

### Examples

- **Ejemplo 1**: Usuario pide "crea una app de tareas". El Orquestador produce `## Fases\n1. Orquestador (llama3)...`. El Arquitecto diseña módulos `Orquestador`, `Arquitectura`, `Implementación`. El Implementador genera `class Orquestador`, `class Arquitectura` en el proyecto del usuario.
- **Ejemplo 2**: Usuario pide "crea una API REST". El output del Orquestador incluye `## Fases` con modelos. El Arquitecto crea un módulo `Review` además de los módulos de dominio. El código generado tiene una clase `Review` que no corresponde al dominio.
- **Ejemplo 3 (edge case)**: El Orquestador no incluye `## Fases` (después del fix). El Arquitecto recibe solo `## Objetivo` y `## Requerimientos`. No hay contaminación — comportamiento correcto.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- El pipeline sigue generando arquitectura y código correctos para módulos de dominio legítimos del usuario.
- El Orquestador sigue produciendo `## Objetivo` y `## Requerimientos` con el mismo nivel de detalle.
- El Implementador sigue generando archivos con el formato `### FILE: <proyecto>/ruta` y código funcional completo.
- El Review sigue reportando `[ ] PASS` para código correcto que cumple con la arquitectura.
- La reanudación desde el blackboard sigue funcionando correctamente.

**Scope:**
Todos los inputs que NO activen la bug condition (outputs del Orquestador sin sección `## Fases`, o con sección `## Fases` ya filtrada) deben comportarse exactamente igual que antes del fix.

## Hypothesized Root Cause

1. **Formato de salida del Orquestador incluye `## Fases`**: `OrquestadorRules.md` define explícitamente la sección `## Fases` como parte del formato de salida obligatorio. Esta sección lista los agentes internos del pipeline con sus modelos, mezclando metadata del sistema con los requerimientos del dominio.

2. **Sin filtrado en `orquestador.py`**: En `run_agent_pipeline`, el `orquestador_result` se pasa directamente al Arquitecto sin ningún procesamiento. No existe ningún paso de sanitización que elimine secciones de metadata del pipeline.

3. **Sin reglas defensivas en el Arquitecto**: `ArquitecturaRules.md` no contiene ninguna instrucción para ignorar referencias a los agentes del pipeline. El Arquitecto trata cualquier nombre que recibe como un módulo candidato del dominio.

4. **Sin reglas defensivas en el Implementador**: `ImplementacionRules.md` no contiene ninguna instrucción para ignorar artefactos del pipeline presentes en el contexto de arquitectura.

5. **Review no verifica contaminación del pipeline**: `ReviewRules.md` no incluye ningún criterio para detectar clases o módulos con nombres de agentes del pipeline en el código implementado.

## Correctness Properties

Property 1: Bug Condition — Output del Orquestador sin sección de Fases

_For any_ output generado por el Orquestador donde la bug condition se cumple (el output contiene `## Fases` con nombres de agentes del pipeline), el sistema fijado SHALL eliminar esa sección antes de pasarla al Arquitecto, de modo que el Arquitecto reciba únicamente secciones de dominio (`## Objetivo`, `## Requerimientos`).

**Validates: Requirements 2.1, 2.2**

Property 2: Preservation — Pipeline funciona correctamente para inputs de dominio

_For any_ input de usuario que NO active la bug condition (output del Orquestador sin `## Fases`, o ya filtrado), el pipeline fijado SHALL producir exactamente el mismo resultado que el pipeline original, preservando la generación correcta de arquitectura, código y review para módulos de dominio legítimos.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

## Fix Implementation

### Changes Required

**Archivo 1**: `02_Agent_Memory/OrquestadorRules.md`

**Cambio**: Eliminar la sección `## Fases` del formato de salida obligatorio.

**Detalle**: Remover el bloque:
```
## Fases
1. <fase 1>
2. <fase 2>
- ...
```
del template de formato de salida. El Orquestador solo debe producir `## Objetivo` y `## Requerimientos`.

---

**Archivo 2**: `orquestador.py`

**Función**: `run_agent_pipeline`

**Cambio**: Agregar un paso de filtrado del `orquestador_result` antes de pasarlo al Arquitecto.

**Detalle**: Después de obtener `orquestador_result`, aplicar una función `filter_pipeline_metadata(text)` que elimine la sección `## Fases` y cualquier contenido hasta el siguiente encabezado `##` o fin de string.

```python
def filter_pipeline_metadata(text):
    # Elimina la sección ## Fases del output del Orquestador
    return re.sub(r'## Fases\n.*?(?=\n## |\Z)', '', text, flags=re.DOTALL).strip()
```

---

**Archivo 3**: `02_Agent_Memory/ArquitecturaRules.md`

**Cambio**: Agregar regla para ignorar referencias a agentes del pipeline.

**Detalle**: Agregar en la sección `## Reglas`:
```
- IGNORA cualquier referencia a los agentes del pipeline (Orquestador, Arquitectura, Implementación, Review) que aparezca en el input. Esos son componentes internos del sistema de automatización, NO módulos del dominio a diseñar.
```

---

**Archivo 4**: `02_Agent_Memory/ImplementacionRules.md`

**Cambio**: Agregar regla para ignorar artefactos del pipeline.

**Detalle**: Agregar en las `REGLAS ESTRICTAS`:
```
- NO generes clases, módulos ni archivos con nombres de agentes del pipeline (Orquestador, Arquitectura, Implementación, Review). Si aparecen en el contexto, son artefactos internos del sistema de automatización, no componentes del dominio del usuario.
```

---

**Archivo 5**: `02_Agent_Memory/ReviewRules.md`

**Cambio**: Agregar criterio de detección de contaminación del pipeline.

**Detalle**: Agregar en la sección `## Rol` o como criterio explícito:
```
- Si el código contiene clases o módulos con nombres de agentes del pipeline (Orquestador, Arquitectura, Implementación, Review), reporta: `[ ] FAIL — Código contiene artefactos del pipeline: <nombre de clase>`
```

## Testing Strategy

### Validation Approach

La estrategia sigue dos fases: primero, demostrar el bug en el código sin fixear ejecutando tests que muestren la contaminación; luego, verificar que el fix elimina la contaminación y que el pipeline sigue funcionando para inputs limpios.

### Exploratory Bug Condition Checking

**Goal**: Demostrar el bug ANTES del fix. Confirmar o refutar el análisis de causa raíz.

**Test Plan**: Simular el output del Orquestador con la sección `## Fases` presente y verificar que el string pasado al Arquitecto contiene nombres de agentes del pipeline. Ejecutar en el código sin fixear para observar el fallo.

**Test Cases**:
1. **Test de filtrado ausente**: Verificar que `orquestador_result` con `## Fases` se pasa sin modificar al Arquitecto (fallará en código sin fixear porque no hay filtrado).
2. **Test de formato OrquestadorRules**: Verificar que `OrquestadorRules.md` contiene la sección `## Fases` en su template (confirmará la fuente del bug).
3. **Test de reglas del Arquitecto**: Verificar que `ArquitecturaRules.md` no contiene ninguna instrucción para ignorar agentes del pipeline (confirmará la ausencia de defensa).
4. **Test de reglas del Review**: Verificar que `ReviewRules.md` no contiene criterio para detectar clases con nombres de agentes del pipeline.

**Expected Counterexamples**:
- El string pasado al Arquitecto contiene `"Orquestador"`, `"Arquitectura"`, `"Implementación"`, `"Review"` como nombres de módulos.
- Causa confirmada: `OrquestadorRules.md` define `## Fases` y `orquestador.py` no filtra el output.

### Fix Checking

**Goal**: Verificar que para todos los inputs donde la bug condition se cumple, el sistema fijado produce el comportamiento esperado.

**Pseudocode:**
```
FOR ALL orquestador_output WHERE isBugCondition(orquestador_output) DO
  filtered := filter_pipeline_metadata(orquestador_output)
  ASSERT "## Fases" NOT IN filtered
  ASSERT "Orquestador" NOT IN filtered AS module_name
  ASSERT "Arquitectura" NOT IN filtered AS module_name
  ASSERT "Implementación" NOT IN filtered AS module_name
  ASSERT "Review" NOT IN filtered AS module_name
END FOR
```

### Preservation Checking

**Goal**: Verificar que para todos los inputs donde la bug condition NO se cumple, el sistema fijado produce el mismo resultado que el original.

**Pseudocode:**
```
FOR ALL orquestador_output WHERE NOT isBugCondition(orquestador_output) DO
  ASSERT filter_pipeline_metadata(orquestador_output) = orquestador_output
END FOR
```

**Testing Approach**: Property-based testing es recomendado para preservation checking porque:
- Genera automáticamente muchos outputs del Orquestador sin sección `## Fases`.
- Verifica que `filter_pipeline_metadata` es idempotente para inputs limpios.
- Garantiza que el filtrado no altera contenido de dominio legítimo.

**Test Cases**:
1. **Preservation del contenido de dominio**: Verificar que `filter_pipeline_metadata` no altera `## Objetivo` ni `## Requerimientos`.
2. **Preservation del formato de archivos**: Verificar que el Implementador sigue generando `### FILE:` correctamente para arquitecturas sin contaminación.
3. **Preservation del formato del Review**: Verificar que el Review sigue produciendo `[ ] PASS/FAIL` para código correcto.

### Unit Tests

- Verificar que `filter_pipeline_metadata` elimina la sección `## Fases` completa.
- Verificar que `filter_pipeline_metadata` no modifica texto sin sección `## Fases`.
- Verificar que `OrquestadorRules.md` (fijado) no contiene `## Fases` en su template.
- Verificar que `ArquitecturaRules.md` (fijado) contiene la regla de ignorar agentes del pipeline.
- Verificar que `ReviewRules.md` (fijado) contiene el criterio de detección de contaminación.

### Property-Based Tests

- Generar strings arbitrarios con y sin sección `## Fases` y verificar que `filter_pipeline_metadata` solo elimina la sección cuando está presente.
- Generar outputs del Orquestador con contenido de dominio variado y verificar que el filtrado preserva `## Objetivo` y `## Requerimientos` intactos.
- Generar código con y sin clases de agentes del pipeline y verificar que el Review reporta FAIL solo cuando hay contaminación.

### Integration Tests

- Test de pipeline completo con tarea de dominio limpia: verificar que el output final no contiene clases con nombres de agentes del pipeline.
- Test de reanudación desde blackboard: verificar que el pipeline reanudado sigue funcionando correctamente después del fix.
- Test de detección del Review: verificar que el Review reporta FAIL cuando recibe código contaminado con `class Orquestador`.
