"""
Preservation Property Tests — Property 2
=========================================
Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5

Estos tests verifican que el comportamiento del pipeline que NO está
relacionado con el bug (system prompts inline) se preserva intacto.

Metodología observation-first:
- Se observa el comportamiento en código SIN CORREGIR para inputs no
  relacionados con la construcción del system prompt.
- Los tests deben PASAR en código sin corregir (confirma baseline behavior).

EXPECTED OUTCOME: Tests PASS
"""

import os
import sys
import tempfile
import textwrap

import pytest
from hypothesis import given, settings, assume
from hypothesis import strategies as st

# Asegurar que el módulo orquestador es importable desde la raíz del proyecto
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)

from orquestador import extract_and_save_files, load_blackboard_state, is_execution_intent

# ---------------------------------------------------------------------------
# Estrategias de generación
# ---------------------------------------------------------------------------

# Nombres de archivo válidos para rutas de proyecto
_safe_filename = st.text(
    alphabet=st.characters(whitelist_categories=("Ll", "Lu", "Nd"), whitelist_characters="_-."),
    min_size=1,
    max_size=20,
).filter(lambda s: s.strip() and not s.startswith("."))

_safe_extension = st.sampled_from([".py", ".js", ".ts", ".html", ".css", ".json", ".md", ".txt"])

_safe_subpath = st.lists(_safe_filename, min_size=0, max_size=2).map(lambda parts: "/".join(parts))

_safe_project_name = st.text(
    alphabet=st.characters(whitelist_categories=("Ll", "Lu", "Nd"), whitelist_characters="_-"),
    min_size=1,
    max_size=15,
).filter(lambda s: s.strip() and s[0].isalpha())

_code_content = st.text(
    alphabet=st.characters(blacklist_characters="`"),
    min_size=0,
    max_size=200,
)

_language = st.sampled_from(["python", "javascript", "typescript", "html", "css", "json", ""])


def _build_file_block(project_name: str, subpath: str, filename: str, ext: str, lang: str, code: str) -> str:
    """Construye un bloque ### FILE: válido."""
    if subpath:
        filepath = f"{project_name}/{subpath}/{filename}{ext}"
    else:
        filepath = f"{project_name}/{filename}{ext}"
    lang_tag = lang if lang else ""
    return f"### FILE: {filepath}\n```{lang_tag}\n{code}\n```"


def _build_output_with_n_files(project_name: str, file_specs: list) -> str:
    """Construye un output de Implementación con N bloques FILE."""
    blocks = []
    for subpath, filename, ext, lang, code in file_specs:
        blocks.append(_build_file_block(project_name, subpath, filename, ext, lang, code))
    return "\n\n".join(blocks)


# ---------------------------------------------------------------------------
# Property 4: extract_and_save_files crea exactamente N archivos
# ---------------------------------------------------------------------------

class TestExtractAndSaveFiles:
    """
    **Validates: Requirements 3.2**

    Para cualquier output de Implementación con N bloques `### FILE:`,
    `extract_and_save_files` crea exactamente N archivos en disco.
    """

    @given(
        project_name=_safe_project_name,
        file_specs=st.lists(
            st.tuples(_safe_subpath, _safe_filename, _safe_extension, _language, _code_content),
            min_size=1,
            max_size=5,
        ),
    )
    @settings(max_examples=10)
    def test_creates_exactly_n_files(self, project_name, file_specs):
        """
        **Validates: Requirements 3.2**

        Para cualquier output con N bloques `### FILE:`, extract_and_save_files
        crea exactamente N archivos en disco.
        """
        # Construir rutas únicas para evitar colisiones dentro del mismo ejemplo
        seen_paths = set()
        unique_specs = []
        for subpath, filename, ext, lang, code in file_specs:
            key = (subpath, filename, ext)
            if key not in seen_paths:
                seen_paths.add(key)
                unique_specs.append((subpath, filename, ext, lang, code))

        n = len(unique_specs)
        assume(n > 0)

        output = _build_output_with_n_files(project_name, unique_specs)

        with tempfile.TemporaryDirectory() as tmpdir:
            # Parchear PROJECTS_DIR temporalmente para que los archivos se creen en tmpdir
            import orquestador
            original_projects = orquestador.PROJECTS_DIR
            orquestador.PROJECTS_DIR = tmpdir
            try:
                extract_and_save_files(output, project_name)
            finally:
                orquestador.PROJECTS_DIR = original_projects

            # Contar archivos creados dentro del directorio del proyecto
            project_dir = os.path.join(tmpdir, project_name)
            created_files = []
            if os.path.exists(project_dir):
                for root, dirs, files in os.walk(project_dir):
                    for f in files:
                        created_files.append(os.path.join(root, f))

        assert len(created_files) == n, (
            f"Se esperaban {n} archivos pero se crearon {len(created_files)}.\n"
            f"Output usado:\n{output}\n"
            f"Archivos creados: {created_files}"
        )

    def test_zero_file_blocks_creates_no_files(self):
        """
        **Validates: Requirements 3.2**

        Un output sin bloques ### FILE: no crea ningún archivo.
        """
        output = "Este es un output sin ningún bloque FILE.\nSolo texto libre."
        with tempfile.TemporaryDirectory() as tmpdir:
            import orquestador
            original_projects = orquestador.PROJECTS_DIR
            orquestador.PROJECTS_DIR = tmpdir
            try:
                extract_and_save_files(output, "myproject")
            finally:
                orquestador.PROJECTS_DIR = original_projects

            project_dir = os.path.join(tmpdir, "myproject")
            created_files = []
            if os.path.exists(project_dir):
                for root, dirs, files in os.walk(project_dir):
                    for f in files:
                        created_files.append(f)

        assert len(created_files) == 0


# ---------------------------------------------------------------------------
# Property 5: load_blackboard_state parsea las 4 secciones correctamente
# ---------------------------------------------------------------------------

_section_body = st.text(
    alphabet=st.characters(blacklist_characters="\x00"),
    min_size=1,
    max_size=300,
).filter(lambda s: not re.search(r'\n## \d+\.', s) if True else True)

import re as _re

_section_body_safe = st.text(
    min_size=1,
    max_size=200,
).filter(lambda s: not _re.search(r'\n## \d+\.', s))


class TestLoadBlackboardState:
    """
    **Validates: Requirements 3.3, 3.5**

    Para cualquier blackboard con las 4 secciones `## 1.`–`## 4.`,
    `load_blackboard_state` retorna un dict con las 4 claves no nulas.
    """

    @given(
        orq_body=_section_body_safe,
        arq_body=_section_body_safe,
        imp_body=_section_body_safe,
        rev_body=_section_body_safe,
    )
    @settings(max_examples=10)
    def test_four_sections_returns_four_keys(self, orq_body, arq_body, imp_body, rev_body):
        """
        **Validates: Requirements 3.3, 3.5**

        Para cualquier blackboard con las 4 secciones ## 1.–## 4.,
        load_blackboard_state retorna un dict con las 4 claves no nulas.
        """
        blackboard_content = textwrap.dedent(f"""\
            # Tarea Actual / Resultado del Pipeline Automatizado

            ## 1. Plan del Orquestador
            {orq_body}

            ## 2. Diseño de Arquitectura
            {arq_body}

            ## 3. Implementación (Código)
            {imp_body}

            ## 4. Review
            {rev_body}
        """)

        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".md", encoding="utf-8", delete=False
        ) as tmp:
            tmp.write(blackboard_content)
            tmp_path = tmp.name

        try:
            import orquestador
            original_path = orquestador.BLACKBOARD_PATH
            orquestador.BLACKBOARD_PATH = tmp_path
            try:
                result = load_blackboard_state()
            finally:
                orquestador.BLACKBOARD_PATH = original_path
        finally:
            os.unlink(tmp_path)

        assert result is not None, "load_blackboard_state retornó None para un blackboard válido"

        state, project_name = result

        assert state.get("orquestador") is not None, "Clave 'orquestador' es None"
        assert state.get("arquitectura") is not None, "Clave 'arquitectura' es None"
        assert state.get("implementacion") is not None, "Clave 'implementacion' es None"
        assert state.get("review") is not None, "Clave 'review' es None"

    def test_missing_blackboard_returns_none(self):
        """
        **Validates: Requirements 3.3**

        Si el blackboard no existe, load_blackboard_state retorna None.
        """
        import orquestador
        original_path = orquestador.BLACKBOARD_PATH
        orquestador.BLACKBOARD_PATH = "/tmp/nonexistent_blackboard_xyz_12345.md"
        try:
            result = load_blackboard_state()
        finally:
            orquestador.BLACKBOARD_PATH = original_path

        assert result is None


# ---------------------------------------------------------------------------
# Property 6 & 7: is_execution_intent routing
# ---------------------------------------------------------------------------

class TestIsExecutionIntent:
    """
    **Validates: Requirements 3.4**

    Para cualquier input con keyword de ejecución, is_execution_intent retorna True.
    Para cualquier input sin keyword de ejecución, is_execution_intent retorna False.
    """

    # Keywords definidas en orquestador.py
    EXECUTION_KEYWORDS = [
        "levanta", "levantar", "lanza", "lanzar", "inicia", "iniciar",
        "arranca", "arrancar", "corre", "correr", "ejecuta", "ejecutar",
        "run", "start", "deploy", "preview", "instala", "instalar",
        "install", "build", "compila", "compilar", "detén", "detener",
        "para", "stop", "reinicia", "reiniciar", "restart", "abre",
        "abrir", "open",
    ]

    # Prefijos/sufijos de texto inocuo para rodear la keyword
    _surrounding_text = st.text(
        alphabet=st.characters(whitelist_categories=("Ll", "Lu", "Zs")),
        min_size=0,
        max_size=30,
    ).filter(lambda s: not any(kw in s.lower() for kw in [
        "levanta", "levantar", "lanza", "lanzar", "inicia", "iniciar",
        "arranca", "arrancar", "corre", "correr", "ejecuta", "ejecutar",
        "run", "start", "deploy", "preview", "instala", "instalar",
        "install", "build", "compila", "compilar", "detén", "detener",
        "para", "stop", "reinicia", "reiniciar", "restart", "abre",
        "abrir", "open",
    ]))

    @given(
        keyword=st.sampled_from(EXECUTION_KEYWORDS),
        prefix=_surrounding_text,
        suffix=_surrounding_text,
    )
    @settings(max_examples=15)
    def test_input_with_execution_keyword_returns_true(self, keyword, prefix, suffix):
        """
        **Validates: Requirements 3.4**

        Para cualquier input que contenga una keyword de ejecución,
        is_execution_intent retorna True.
        """
        user_input = f"{prefix} {keyword} {suffix}".strip()
        result = is_execution_intent(user_input)
        assert result is True, (
            f"is_execution_intent('{user_input}') retornó False, "
            f"pero contiene la keyword '{keyword}'"
        )

    @given(
        text=st.text(
            alphabet=st.characters(whitelist_categories=("Ll", "Lu", "Zs", "Nd")),
            min_size=3,
            max_size=80,
        ).filter(lambda s: not any(
            kw in s.lower() for kw in [
                "levanta", "levantar", "lanza", "lanzar", "inicia", "iniciar",
                "arranca", "arrancar", "corre", "correr", "ejecuta", "ejecutar",
                "run", "start", "deploy", "preview", "instala", "instalar",
                "install", "build", "compila", "compilar", "detén", "detener",
                "para", "stop", "reinicia", "reiniciar", "restart", "abre",
                "abrir", "open",
            ]
        )),
    )
    @settings(max_examples=15)
    def test_input_without_execution_keyword_returns_false(self, text):
        """
        **Validates: Requirements 3.4**

        Para cualquier input sin keyword de ejecución,
        is_execution_intent retorna False.
        """
        result = is_execution_intent(text)
        assert result is False, (
            f"is_execution_intent('{text}') retornó True inesperadamente. "
            f"El texto no debería contener ninguna keyword de ejecución."
        )

    # Ejemplos concretos observados (observation-first)
    def test_levanta_el_servidor_returns_true(self):
        assert is_execution_intent("levanta el servidor") is True

    def test_crea_una_app_returns_false(self):
        assert is_execution_intent("crea una app") is False

    def test_run_the_project_returns_true(self):
        assert is_execution_intent("run the project") is True

    def test_diseña_la_arquitectura_returns_false(self):
        assert is_execution_intent("diseña la arquitectura del sistema") is False
