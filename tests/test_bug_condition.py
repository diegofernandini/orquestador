"""
Bug Condition Exploration Test — Property 1
===========================================
Validates: Requirements 1.5, 2.5

CRITICAL: Este test DEBE FALLAR en el código SIN CORREGIR.
El fallo confirma que el bug existe: los system prompts hardcodeados en
orquestador.py divergen de los archivos 02_Agent_Memory/*Rules.md.

Cuando el fix esté implementado, este mismo test DEBE PASAR:
verifica que se usa load_agent_rules() en lugar de strings inline.
"""

import os
import re
import ast
import pytest

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORQUESTADOR_PATH = os.path.join(BASE_DIR, "orquestador.py")
AGENT_MEMORY_DIR = os.path.join(BASE_DIR, "02_Agent_Memory")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _read_orquestador_source() -> str:
    with open(ORQUESTADOR_PATH, "r", encoding="utf-8") as f:
        return f.read()


def _read_rules_file(agent_name: str) -> str:
    path = os.path.join(AGENT_MEMORY_DIR, f"{agent_name}Rules.md")
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def _extract_arq_sys_prompt(source: str):
    match = re.search(
        r'arq_sys_prompt\s*=\s*(""".*?"""|\'\'\'.*?\'\'\')',
        source, re.DOTALL,
    )
    return ast.literal_eval(match.group(1)) if match else None


def _extract_imp_sys_prompt(source: str, project_name: str = "myproject"):
    match = re.search(
        r'imp_sys_prompt\s*=\s*f(""".*?"""|\'\'\'.*?\'\'\')',
        source, re.DOTALL,
    )
    if not match:
        return None
    return ast.literal_eval(match.group(1)).replace("{project_name}", project_name)


def _extract_rev_sys_prompt(source: str):
    match = re.search(
        r'rev_sys_prompt\s*=\s*("(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\')',
        source, re.DOTALL,
    )
    return ast.literal_eval(match.group(1)) if match else None


def _extract_orquestador_inline_concat(source: str):
    match = re.search(
        r'orquestador_prompt\s*=\s*system_prompt\s*\+\s*("(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\')',
        source, re.DOTALL,
    )
    return ast.literal_eval(match.group(1)) if match else None


def _uses_load_agent_rules(source: str, agent_name: str) -> bool:
    pattern = rf'load_agent_rules\s*\(\s*["\']({re.escape(agent_name)})["\']'
    return bool(re.search(pattern, source))


# ---------------------------------------------------------------------------
# Tests de condición de bug
# ---------------------------------------------------------------------------

class TestBugCondition:
    """
    Property 1: Bug Condition — System Prompts Divergen de Rules.md

    En código SIN CORREGIR: prompts hardcodeados → tests FALLAN (confirma bug).
    En código CORREGIDO: se usa load_agent_rules() → tests PASAN.
    """

    def setup_method(self):
        self.source = _read_orquestador_source()

    def test_arquitectura_sys_prompt_equals_rules_md(self):
        """Validates: Requirements 1.5, 2.5 — Arquitectura usa load_agent_rules()"""
        uses_dynamic = _uses_load_agent_rules(self.source, "Arquitectura")
        hardcoded = _extract_arq_sys_prompt(self.source)

        assert uses_dynamic and hardcoded is None, (
            "BUG CONFIRMADO: arq_sys_prompt hardcodeado diverge de ArquitecturaRules.md\n"
            "El fix requiere reemplazar el string inline por load_agent_rules('Arquitectura')"
        )

    def test_implementacion_sys_prompt_equals_rules_md(self):
        """Validates: Requirements 1.5, 2.5 — Implementación usa load_agent_rules()"""
        uses_dynamic = _uses_load_agent_rules(self.source, "Implementacion")
        hardcoded = _extract_imp_sys_prompt(self.source)

        assert uses_dynamic and hardcoded is None, (
            "BUG CONFIRMADO: imp_sys_prompt hardcodeado diverge de ImplementacionRules.md\n"
            "El fix requiere reemplazar el string inline por load_agent_rules('Implementacion')"
        )

    def test_review_sys_prompt_equals_rules_md(self):
        """Validates: Requirements 1.5, 2.5 — Review usa load_agent_rules()"""
        uses_dynamic = _uses_load_agent_rules(self.source, "Review")
        hardcoded = _extract_rev_sys_prompt(self.source)

        assert uses_dynamic and hardcoded is None, (
            "BUG CONFIRMADO: rev_sys_prompt hardcodeado diverge de ReviewRules.md\n"
            "El fix requiere reemplazar el string inline por load_agent_rules('Review')"
        )

    def test_orquestador_prompt_has_no_inline_concatenation(self):
        """Validates: Requirements 1.5, 2.5 — Orquestador no concatena inline"""
        inline_concat = _extract_orquestador_inline_concat(self.source)

        assert inline_concat is None, (
            f"BUG CONFIRMADO: El prompt del Orquestador se construye con concatenación inline.\n"
            f"Fragmento concatenado encontrado: {inline_concat!r}\n"
            f"Este string debe moverse a OrquestadorRules.md y eliminarse del código."
        )
