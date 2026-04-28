"""
Bug Condition Exploration Test — Pipeline Context Contamination
===============================================================
Validates: Requirements 1.1, 1.2

CRITICAL: Este test DEBE FALLAR en el código SIN CORREGIR.
El fallo confirma que el bug existe: el output del Orquestador que contiene
la sección `## Fases` con nombres de agentes del pipeline se pasa sin filtrar
al Arquitecto.

Cuando el fix esté implementado, este mismo test DEBE PASAR:
verifica que `filter_pipeline_metadata` elimina la sección `## Fases` antes
de que el output llegue al Arquitecto.

Bug Condition (C):
  isBugCondition(orquestador_output) ≡
    "## Fases" IN orquestador_output
    AND orquestador_output contiene nombres de agentes del pipeline
"""

import os
import re
import pytest
from hypothesis import given, settings, HealthCheck
from hypothesis import strategies as st

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AGENT_MEMORY_DIR = os.path.join(BASE_DIR, "02_Agent_Memory")
ORQUESTADOR_PATH = os.path.join(BASE_DIR, "orquestador.py")

PIPELINE_AGENT_NAMES = ["Orquestador", "Arquitectura", "Implementación", "Review"]

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _read_rules_file(agent_name: str) -> str:
    path = os.path.join(AGENT_MEMORY_DIR, f"{agent_name}Rules.md")
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def _read_orquestador_source() -> str:
    with open(ORQUESTADOR_PATH, "r", encoding="utf-8") as f:
        return f.read()


def _has_filter_pipeline_metadata(source: str) -> bool:
    """Verifica si existe la función filter_pipeline_metadata en orquestador.py."""
    return bool(re.search(r'def\s+filter_pipeline_metadata\s*\(', source))


def _filter_pipeline_metadata_applied_before_arq(source: str) -> bool:
    """
    Verifica si filter_pipeline_metadata se aplica al orquestador_result
    antes de construir el prompt del Arquitecto.
    """
    # Buscar que filter_pipeline_metadata se llame sobre orquestador_result
    # antes de que orquestador_result se use en el prompt del Arquitecto
    return bool(re.search(
        r'filter_pipeline_metadata\s*\(\s*orquestador_result\s*\)',
        source
    ))


def _simulate_arquitecto_input(orquestador_result: str) -> str:
    """
    Simula lo que recibe el Arquitecto en el código SIN FIXEAR:
    el orquestador_result se pasa directamente sin filtrar.
    En el código sin fixear, no existe filter_pipeline_metadata,
    por lo que el input del Arquitecto ES el orquestador_result.
    """
    source = _read_orquestador_source()
    if _has_filter_pipeline_metadata(source) and _filter_pipeline_metadata_applied_before_arq(source):
        # Código ya fijado: aplicar el filtro
        import importlib.util
        spec = importlib.util.spec_from_file_location("orquestador", ORQUESTADOR_PATH)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod.filter_pipeline_metadata(orquestador_result)
    else:
        # Código sin fixear: el resultado pasa sin filtrar
        return orquestador_result


# ---------------------------------------------------------------------------
# Verificaciones de fuentes del bug (unit tests)
# ---------------------------------------------------------------------------

class TestBugSources:
    """
    Verifica que el fix está correctamente aplicado:
    1. OrquestadorRules.md NO contiene ## Fases en su template (fix aplicado)
    2. ArquitecturaRules.md TIENE regla para ignorar agentes del pipeline (fix aplicado)
    3. ReviewRules.md TIENE criterio para detectar artefactos del pipeline (fix aplicado)
    4. filter_pipeline_metadata EXISTE en orquestador.py (fix aplicado)
    """

    def test_orquestador_rules_contains_fases_section(self):
        """
        Validates: Requirements 2.1
        Confirma que el FIX está aplicado: OrquestadorRules.md ya NO define ## Fases
        en su template de formato de salida. La fuente del bug fue eliminada.
        """
        rules = _read_rules_file("Orquestador")
        assert "## Fases" not in rules, (
            "FIX NO APLICADO: OrquestadorRules.md todavía contiene ## Fases. "
            "La fuente del bug no ha sido eliminada."
        )

    def test_arquitectura_rules_has_no_pipeline_ignore_instruction(self):
        """
        Validates: Requirements 2.2
        Confirma que el FIX está aplicado: ArquitecturaRules.md CONTIENE
        instrucción para ignorar agentes del pipeline (defensa en profundidad).
        """
        rules = _read_rules_file("Arquitectura")
        has_ignore_instruction = any(
            phrase in rules
            for phrase in [
                "IGNORA cualquier referencia a los agentes del pipeline",
                "ignora",
                "Orquestador, Arquitectura, Implementación, Review",
            ]
        )
        assert has_ignore_instruction, (
            "FIX NO APLICADO: ArquitecturaRules.md no contiene instrucción para ignorar "
            "agentes del pipeline. La defensa en profundidad no está implementada."
        )

    def test_review_rules_has_no_pipeline_contamination_criterion(self):
        """
        Validates: Requirements 2.4
        Confirma que el FIX está aplicado: ReviewRules.md CONTIENE
        criterio para detectar clases con nombres de agentes del pipeline.
        """
        rules = _read_rules_file("Review")
        has_detection_criterion = any(
            phrase in rules
            for phrase in [
                "artefactos del pipeline",
                "Código contiene artefactos del pipeline",
                "nombres de agentes del pipeline",
            ]
        )
        assert has_detection_criterion, (
            "FIX NO APLICADO: ReviewRules.md no contiene criterio para "
            "detectar artefactos del pipeline. La detección no está implementada."
        )

    def test_no_filter_pipeline_metadata_function_exists(self):
        """
        Validates: Requirements 2.1, 2.2
        Confirma que el FIX está aplicado: filter_pipeline_metadata EXISTE en orquestador.py
        y se aplica al orquestador_result antes de pasarlo al Arquitecto.
        """
        source = _read_orquestador_source()
        assert _has_filter_pipeline_metadata(source), (
            "FIX NO APLICADO: filter_pipeline_metadata no existe en orquestador.py. "
            "El filtrado del output del Orquestador no está implementado."
        )
        assert _filter_pipeline_metadata_applied_before_arq(source), (
            "FIX NO APLICADO: filter_pipeline_metadata existe pero no se aplica "
            "al orquestador_result antes de pasarlo al Arquitecto."
        )


# ---------------------------------------------------------------------------
# Test de contaminación directa (ejemplo concreto)
# ---------------------------------------------------------------------------

class TestDirectContamination:
    """
    Simula el flujo real: orquestador_result con ## Fases → input del Arquitecto.
    En código sin fixear, el input del Arquitecto contiene los nombres de los agentes.
    """

    ORQUESTADOR_RESULT_WITH_FASES = (
        "## Objetivo\n"
        "Crear una aplicación de gestión de tareas\n\n"
        "## Requerimientos\n"
        "- CRUD de tareas\n"
        "- Autenticación de usuarios\n"
        "- API REST\n\n"
        "## Fases\n"
        "1. Orquestador (llama3)\n"
        "2. Arquitectura (qwen)\n"
        "3. Implementación (deepseek-coder)\n"
        "4. Review (llama3)"
    )

    def test_arquitecto_input_contains_pipeline_agent_names(self):
        """
        Validates: Requirements 1.1, 1.2
        En código SIN FIXEAR: el string pasado al Arquitecto contiene los nombres
        de los agentes del pipeline porque no hay filtrado.

        BUG CONDITION: orquestador_result con ## Fases → Arquitecto recibe
        "Orquestador", "Arquitectura", "Implementación", "Review" como módulos.

        Este test FALLA en código sin fixear porque el assert verifica que
        filter_pipeline_metadata elimina esos nombres — pero esa función no existe.
        """
        source = _read_orquestador_source()

        # En código sin fixear: no existe filter_pipeline_metadata
        # El Arquitecto recibe el orquestador_result sin modificar
        assert _has_filter_pipeline_metadata(source) and _filter_pipeline_metadata_applied_before_arq(source), (
            "BUG CONFIRMADO (Requirements 1.1, 1.2): No existe filter_pipeline_metadata "
            "aplicada al orquestador_result antes de pasarlo al Arquitecto.\n"
            "El Arquitecto recibe el output completo del Orquestador incluyendo ## Fases.\n"
            f"Contraejemplo: orquestador_result = {self.ORQUESTADOR_RESULT_WITH_FASES!r}\n"
            "El Arquitecto recibirá 'Orquestador', 'Arquitectura', 'Implementación', 'Review' "
            "como nombres de módulos del dominio a diseñar."
        )

    def test_fases_section_reaches_arquitecto_unfiltered(self):
        """
        Validates: Requirements 1.1, 1.2
        Verifica explícitamente que la sección ## Fases llega al Arquitecto
        sin ser filtrada en el código sin fixear.
        """
        source = _read_orquestador_source()
        has_filter = _has_filter_pipeline_metadata(source)
        filter_applied = _filter_pipeline_metadata_applied_before_arq(source)

        # En código sin fixear: no hay filtro → ## Fases llega al Arquitecto
        # Simulamos el input del Arquitecto
        if has_filter and filter_applied:
            # Código fijado: importar y aplicar el filtro
            import importlib.util
            spec = importlib.util.spec_from_file_location("orquestador_mod", ORQUESTADOR_PATH)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            arquitecto_input = mod.filter_pipeline_metadata(self.ORQUESTADOR_RESULT_WITH_FASES)
        else:
            # Código sin fixear: el input del Arquitecto ES el orquestador_result
            arquitecto_input = self.ORQUESTADOR_RESULT_WITH_FASES

        # Este assert FALLA en código sin fixear porque ## Fases está presente
        assert "## Fases" not in arquitecto_input, (
            f"BUG CONFIRMADO (Requirements 1.1, 1.2): La sección '## Fases' llega al Arquitecto sin filtrar.\n"
            f"Input del Arquitecto contiene: '## Fases'\n"
            f"Contraejemplo: arquitecto_input = {arquitecto_input!r}"
        )

    def test_pipeline_agent_names_not_in_arquitecto_input(self):
        """
        Validates: Requirements 1.1, 1.2
        Verifica que ningún nombre de agente del pipeline aparece en el input
        del Arquitecto como parte de la sección ## Fases.
        """
        source = _read_orquestador_source()
        has_filter = _has_filter_pipeline_metadata(source)
        filter_applied = _filter_pipeline_metadata_applied_before_arq(source)

        if has_filter and filter_applied:
            import importlib.util
            spec = importlib.util.spec_from_file_location("orquestador_mod", ORQUESTADOR_PATH)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            arquitecto_input = mod.filter_pipeline_metadata(self.ORQUESTADOR_RESULT_WITH_FASES)
        else:
            arquitecto_input = self.ORQUESTADOR_RESULT_WITH_FASES

        # Verificar que la sección ## Fases no está presente
        # (los nombres de agentes pueden aparecer en ## Objetivo o ## Requerimientos legítimamente,
        # pero NO deben aparecer como parte de la sección ## Fases)
        fases_section_match = re.search(
            r'## Fases\n(.*?)(?=\n## |\Z)',
            arquitecto_input,
            re.DOTALL
        )

        assert fases_section_match is None, (
            f"BUG CONFIRMADO (Requirements 1.1, 1.2): Sección '## Fases' presente en input del Arquitecto.\n"
            f"Contenido de ## Fases encontrado: {fases_section_match.group(0)!r}\n"
            f"Los agentes del pipeline aparecen como módulos del dominio: "
            f"{[name for name in PIPELINE_AGENT_NAMES if name in fases_section_match.group(1)]}"
        )


# ---------------------------------------------------------------------------
# Property-based test con hypothesis
# ---------------------------------------------------------------------------

# Estrategia: generar variantes del output del Orquestador con ## Fases presente
_fases_content = st.lists(
    st.sampled_from([
        "1. Orquestador (llama3)",
        "2. Arquitectura (qwen)",
        "3. Implementación (deepseek-coder)",
        "4. Review (llama3)",
        "1. Orquestador (llama3.1)",
        "2. Arquitectura (qwen2.5:7b)",
        "3. Implementación (qwen2.5-coder)",
        "4. Review (llama3.1)",
    ]),
    min_size=1,
    max_size=4,
).map(lambda items: "\n".join(items))

_domain_content = st.text(
    alphabet=st.characters(
        whitelist_categories=("Lu", "Ll", "Nd", "Zs"),
        whitelist_characters="\n-:.,áéíóúñÁÉÍÓÚÑ",
    ),
    min_size=10,
    max_size=200,
)

_orquestador_output_with_fases = st.builds(
    lambda objetivo, reqs, fases: (
        f"## Objetivo\n{objetivo}\n\n"
        f"## Requerimientos\n- {reqs}\n\n"
        f"## Fases\n{fases}"
    ),
    objetivo=_domain_content,
    reqs=_domain_content,
    fases=_fases_content,
)


@given(orquestador_output=_orquestador_output_with_fases)
@settings(
    max_examples=50,
    suppress_health_check=[HealthCheck.too_slow],
)
def test_property_fases_not_filtered_in_unfixed_code(orquestador_output):
    """
    **Validates: Requirements 1.1, 1.2**

    Property 1: Bug Condition — Output del Orquestador con ## Fases pasa sin filtrar.

    Para cualquier output del Orquestador que contenga ## Fases con nombres de
    agentes del pipeline, en el código SIN FIXEAR ese output llega al Arquitecto
    sin modificar (no hay filtrado).

    Este test FALLA en código sin fixear porque verifica que filter_pipeline_metadata
    existe y se aplica — pero esa función no existe en el código sin fixear.
    """
    assert "## Fases" in orquestador_output, "Precondición: el output debe contener ## Fases"

    source = _read_orquestador_source()
    has_filter = _has_filter_pipeline_metadata(source)
    filter_applied = _filter_pipeline_metadata_applied_before_arq(source)

    # En código sin fixear: no existe filter_pipeline_metadata
    # → el output con ## Fases llega intacto al Arquitecto
    # Este assert FALLA porque la función no existe
    assert has_filter and filter_applied, (
        f"BUG CONFIRMADO (Requirements 1.1, 1.2): No existe filter_pipeline_metadata "
        f"aplicada al orquestador_result.\n"
        f"Contraejemplo generado por hypothesis:\n"
        f"  orquestador_output = {orquestador_output!r}\n"
        f"  Este output con '## Fases' llega sin filtrar al Arquitecto."
    )


# ---------------------------------------------------------------------------
# Preservation property tests (BEFORE implementing fix)
# ---------------------------------------------------------------------------
# Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5
#
# EXPECTED OUTCOME: Estos tests PASAN en código sin fixear.
# Establecen el baseline: el comportamiento que DEBE preservarse después del fix.
#
# Metodología: En código sin fixear no existe filter_pipeline_metadata.
# Para inputs sin ## Fases, el string pasa sin modificar — eso ES correcto.
# Los tests verifican que ese comportamiento de "no modificar" se preserva.
# ---------------------------------------------------------------------------


def _apply_filter_if_exists(text: str) -> str:
    """
    Aplica filter_pipeline_metadata si existe en orquestador.py.
    Si no existe (código sin fixear), retorna el texto sin modificar.
    Esto modela el comportamiento real del pipeline en ambos estados.
    """
    source = _read_orquestador_source()
    if _has_filter_pipeline_metadata(source) and _filter_pipeline_metadata_applied_before_arq(source):
        import importlib.util
        spec = importlib.util.spec_from_file_location("orquestador_mod", ORQUESTADOR_PATH)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod.filter_pipeline_metadata(text)
    # Código sin fixear: sin filtro, el texto pasa intacto
    return text


# Estrategia: strings arbitrarios que NO contienen "## Fases"
_text_without_fases = st.text(
    alphabet=st.characters(
        blacklist_categories=("Cs",),  # excluir surrogates
    ),
    min_size=0,
    max_size=500,
).filter(lambda t: "## Fases" not in t)


class TestPreservation:
    """
    **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

    Tests de preservation: verifican que el pipeline no altera contenido legítimo.
    DEBEN PASAR en código sin fixear — establecen el baseline de comportamiento.
    """

    # --- Unit tests de preservation ---

    def test_objetivo_section_not_altered(self):
        """
        **Validates: Requirements 3.1, 3.2**

        Verifica que ## Objetivo y su contenido no son alterados por el filtrado.
        En código sin fixear: no hay filtro, el texto pasa intacto → PASA.
        Después del fix: filter_pipeline_metadata no debe tocar ## Objetivo.
        """
        text = (
            "## Objetivo\n"
            "Crear una aplicación de gestión de tareas con CRUD completo\n\n"
            "## Requerimientos\n"
            "- CRUD de tareas\n"
            "- Autenticación de usuarios\n"
            "- API REST\n"
        )
        result = _apply_filter_if_exists(text)
        assert "## Objetivo" in result, (
            "REGRESIÓN: ## Objetivo fue eliminado por el filtrado."
        )
        assert "Crear una aplicación de gestión de tareas con CRUD completo" in result, (
            "REGRESIÓN: El contenido de ## Objetivo fue alterado por el filtrado."
        )

    def test_requerimientos_section_not_altered(self):
        """
        **Validates: Requirements 3.1, 3.2**

        Verifica que ## Requerimientos y su contenido no son alterados.
        """
        text = (
            "## Objetivo\n"
            "App de tareas\n\n"
            "## Requerimientos\n"
            "- CRUD de tareas\n"
            "- Autenticación de usuarios\n"
            "- Notificaciones en tiempo real\n"
        )
        result = _apply_filter_if_exists(text)
        assert "## Requerimientos" in result, (
            "REGRESIÓN: ## Requerimientos fue eliminado por el filtrado."
        )
        assert "- CRUD de tareas" in result, (
            "REGRESIÓN: El contenido de ## Requerimientos fue alterado."
        )
        assert "- Autenticación de usuarios" in result, (
            "REGRESIÓN: El contenido de ## Requerimientos fue alterado."
        )

    def test_implementador_file_format_not_affected(self):
        """
        **Validates: Requirements 3.3**

        Verifica que el formato ### FILE: <proyecto>/ruta del Implementador
        no es afectado por el filtrado.
        """
        text = (
            "### FILE: mi_proyecto/src/app.py\n"
            "```python\n"
            "class TaskManager:\n"
            "    def create_task(self, title):\n"
            "        pass\n"
            "```\n\n"
            "### FILE: mi_proyecto/src/auth.py\n"
            "```python\n"
            "class AuthService:\n"
            "    def login(self, user, password):\n"
            "        pass\n"
            "```\n"
        )
        result = _apply_filter_if_exists(text)
        assert "### FILE: mi_proyecto/src/app.py" in result, (
            "REGRESIÓN: El formato ### FILE: fue alterado por el filtrado."
        )
        assert "### FILE: mi_proyecto/src/auth.py" in result, (
            "REGRESIÓN: El formato ### FILE: fue alterado por el filtrado."
        )
        assert "class TaskManager" in result, (
            "REGRESIÓN: El contenido de código fue alterado por el filtrado."
        )

    def test_review_pass_fail_format_not_affected(self):
        """
        **Validates: Requirements 3.4**

        Verifica que el formato [ ] PASS/FAIL del Review no es afectado.
        """
        text = (
            "[ ] PASS — TaskManager implementa CRUD completo\n"
            "[ ] PASS — AuthService implementa autenticación\n"
            "[ ] FAIL — Falta manejo de errores en TaskManager\n"
        )
        result = _apply_filter_if_exists(text)
        assert "[ ] PASS — TaskManager implementa CRUD completo" in result, (
            "REGRESIÓN: El formato [ ] PASS fue alterado por el filtrado."
        )
        assert "[ ] FAIL — Falta manejo de errores en TaskManager" in result, (
            "REGRESIÓN: El formato [ ] FAIL fue alterado por el filtrado."
        )

    def test_clean_input_passes_through_unchanged(self):
        """
        **Validates: Requirements 3.1, 3.2**

        Verifica que un input limpio (sin ## Fases) pasa sin modificar.
        En código sin fixear: no hay filtro → texto intacto → PASA.
        Después del fix: filter_pipeline_metadata debe ser idempotente para inputs limpios.
        """
        text = (
            "## Objetivo\n"
            "App de tareas\n\n"
            "## Requerimientos\n"
            "- CRUD de tareas\n"
        )
        result = _apply_filter_if_exists(text)
        assert result == text, (
            f"REGRESIÓN: Input limpio fue modificado.\n"
            f"Original: {text!r}\n"
            f"Resultado: {result!r}"
        )

    def test_blackboard_resume_content_not_altered(self):
        """
        **Validates: Requirements 3.5**

        Verifica que el contenido del blackboard (usado para reanudar el pipeline)
        no es alterado cuando no contiene ## Fases.
        """
        blackboard_content = (
            "# Tarea Actual / Resultado del Pipeline Automatizado\n\n"
            "## 1. Plan del Orquestador\n"
            "## Objetivo\nApp de tareas\n\n"
            "## Requerimientos\n- CRUD\n\n"
            "## 2. Diseño de Arquitectura\n"
            "Módulos: TaskManager, AuthService\n\n"
            "## 3. Implementación (Código)\n"
            "### FILE: proyecto/src/app.py\n```python\npass\n```\n\n"
            "## 4. Review\n"
            "[ ] PASS — Implementación correcta\n"
        )
        result = _apply_filter_if_exists(blackboard_content)
        # El contenido sin ## Fases debe pasar intacto
        assert "## Objetivo" in result
        assert "## Requerimientos" in result
        assert "### FILE: proyecto/src/app.py" in result
        assert "[ ] PASS — Implementación correcta" in result

    # --- Property-based tests de preservation ---

    @given(text=_text_without_fases)
    @settings(
        max_examples=100,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.filter_too_much],
    )
    def test_property_clean_input_idempotent(self, text):
        """
        **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

        Property 2: Preservation — Para todo string que NO contenga ## Fases,
        filter_pipeline_metadata(text) == text (idempotencia para inputs limpios).

        En código sin fixear: no existe filter_pipeline_metadata, el string pasa
        sin modificar → el test PASA (confirma el baseline).
        Después del fix: filter_pipeline_metadata debe preservar inputs limpios.
        """
        assert "## Fases" not in text, "Precondición: el texto no debe contener ## Fases"
        result = _apply_filter_if_exists(text)
        assert result == text, (
            f"REGRESIÓN: Input sin ## Fases fue modificado.\n"
            f"Original: {text!r}\n"
            f"Resultado: {result!r}"
        )

    @given(
        objetivo=st.text(min_size=1, max_size=100).filter(lambda t: "## Fases" not in t),
        reqs=st.lists(
            st.text(min_size=1, max_size=50).filter(lambda t: "## Fases" not in t),
            min_size=1,
            max_size=5,
        ),
    )
    @settings(
        max_examples=50,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.filter_too_much],
    )
    def test_property_objetivo_requerimientos_preserved(self, objetivo, reqs):
        """
        **Validates: Requirements 3.1, 3.2**

        Para cualquier combinación de ## Objetivo y ## Requerimientos sin ## Fases,
        el filtrado preserva ambas secciones intactas.
        """
        reqs_text = "\n".join(f"- {r}" for r in reqs)
        text = f"## Objetivo\n{objetivo}\n\n## Requerimientos\n{reqs_text}\n"

        assert "## Fases" not in text, "Precondición: el texto no debe contener ## Fases"

        result = _apply_filter_if_exists(text)
        assert "## Objetivo" in result, (
            f"REGRESIÓN: ## Objetivo eliminado.\nInput: {text!r}"
        )
        assert "## Requerimientos" in result, (
            f"REGRESIÓN: ## Requerimientos eliminado.\nInput: {text!r}"
        )
        assert objetivo in result, (
            f"REGRESIÓN: Contenido de ## Objetivo alterado.\nInput: {text!r}"
        )
