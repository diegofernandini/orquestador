#!/usr/bin/env python3
import urllib.request
import urllib.error
import json
import os
import sys
import re
import subprocess

OLLAMA_URL = "http://localhost:11434/api/chat"

BASE_DIR = os.path.dirname(os.path.realpath(__file__))  # realpath resuelve symlinks
PROJECTS_DIR = os.path.join(BASE_DIR, "proyectos")
os.makedirs(PROJECTS_DIR, exist_ok=True)
RULES_PATH = os.path.join(BASE_DIR, "02_Agent_Memory", "OrquestadorRules.md")
BLACKBOARD_PATH = os.path.join(BASE_DIR, "01_Blackboard", "Current_Task.md")

# Sanity check: asegurar que PROJECTS_DIR es absoluto y existe
assert os.path.isabs(PROJECTS_DIR), f"PROJECTS_DIR debe ser absoluto: {PROJECTS_DIR}"
print(f"[config] BASE_DIR     = {BASE_DIR}")
print(f"[config] PROJECTS_DIR = {PROJECTS_DIR}")

# Default Models
MODEL_ORQUESTADOR = "llama3.1"
MODEL_ARQUITECTURA = "qwen2.5:7b"
MODEL_IMPLEMENTACION = "qwen2.5:14b"
MODEL_REVIEW = "llama3.1"
MODEL_EJECUTADOR = "llama3.1"

# Palabras clave que activan el agente ejecutador (sin pasar por el pipeline)
EXECUTION_KEYWORDS = [
    "levanta", "levantar", "lanza", "lanzar", "inicia", "iniciar", "arranca", "arrancar",
    "corre", "correr", "ejecuta", "ejecutar", "run", "start", "deploy", "preview",
    "instala", "instalar", "install", "build", "compila", "compilar", "detén", "detener",
    "para", "stop", "reinicia", "reiniciar", "restart", "abre", "abrir", "open"
]

def load_system_prompt():
    try:
        with open(RULES_PATH, "r", encoding="utf-8") as f:
            return f.read()
    except FileNotFoundError:
        print(f"Error: No se encontró el system prompt en {RULES_PATH}")
        sys.exit(1)


def load_agent_rules(agent_name):
    rules_path = os.path.join(BASE_DIR, "02_Agent_Memory", f"{agent_name}Rules.md")
    try:
        with open(rules_path, "r", encoding="utf-8") as f:
            return f.read()
    except FileNotFoundError:
        print(f"Error: No se encontró el archivo de reglas en {rules_path}")
        sys.exit(1)

def query_ollama(model, system_prompt, user_input):
    payload = {
        "model": model,
        "messages": [
            {
                "role": "system", 
                "content": system_prompt
            },
            {
                "role": "user", 
                "content": user_input
            }
        ],
        "stream": True,
        "options": {
            "temperature": 0.2,
            "num_predict": 4096
        }
    }
    
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(OLLAMA_URL, data=data, headers={"Content-Type": "application/json"})
    
    try:
        full_response = ""
        # Sangría visual para indicar que es la salida de Ollama
        print("    > ", end="", flush=True)
        with urllib.request.urlopen(req) as response:
            for line in response:
                if line:
                    decoded_line = line.decode("utf-8")
                    try:
                        json_line = json.loads(decoded_line)
                        content = json_line.get("message", {}).get("content", "")
                        print(content, end="", flush=True)
                        full_response += content
                    except json.JSONDecodeError:
                        pass
        print() # salto de línea al final
        return full_response
    except urllib.error.URLError as e:
        print(f"\n[!] Error conectando a Ollama: {e.reason}")
        print(f"[!] Asegúrate de que Ollama está escuchando en 11434 y tienes descargado el modelo '{model}'.")
        sys.exit(1)

def clean_markdown(response):
    if response.startswith("```markdown") or response.startswith("```"):
        lines = response.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return response.strip()

def filter_pipeline_metadata(text):
    """Elimina la sección ## Fases del output del Orquestador para evitar
    que los nombres de agentes del pipeline sean interpretados como módulos del dominio."""
    if "## Fases" not in text:
        return text
    return re.sub(r'## Fases\n.*?(?=\n## |\Z)', '', text, flags=re.DOTALL).strip()

def write_blackboard(content):
    os.makedirs(os.path.dirname(BLACKBOARD_PATH), exist_ok=True)
    with open(BLACKBOARD_PATH, "w", encoding="utf-8") as f:
        f.write(content)

def load_blackboard_state():
    """
    Lee el blackboard y extrae el contenido de cada fase completada.
    Retorna un dict con las claves: orquestador, arquitectura, implementacion, review (o None si no existe).
    También retorna project_name si puede inferirlo del contenido.
    """
    if not os.path.exists(BLACKBOARD_PATH):
        return None

    with open(BLACKBOARD_PATH, "r", encoding="utf-8") as f:
        content = f.read()

    state = {}

    # Extraer cada sección por encabezado ##
    sections = re.split(r'\n## \d+\.', content)
    headers = re.findall(r'\n## \d+\.\s*(.*)', content)

    for i, header in enumerate(headers):
        body = sections[i + 1].strip() if i + 1 < len(sections) else ""
        h = header.lower()
        if "orquestador" in h or "plan" in h:
            state["orquestador"] = body
        elif "arquitectura" in h or "diseño" in h:
            state["arquitectura"] = body
        elif "implementaci" in h or "código" in h or "codigo" in h:
            state["implementacion"] = body
        elif "review" in h:
            state["review"] = body

    # Inferir project_name buscando "### FILE: <nombre>/" — solo como sugerencia,
    # el nombre real siempre lo confirma el usuario en main()
    project_name = None
    match = re.search(r'###\s*FILE:\s*([^/\n]+)/', content)
    if match:
        candidate = match.group(1).strip()
        # Ignorar prefijos genéricos que el modelo inventa
        if candidate.lower() not in ("project", "app", "src", "myapp"):
            project_name = candidate

    return state, project_name

def read_project_contents(project_path):
    """
    Extrae solo lo indispensable para entender el contexto de un proyecto existente:
    - README (completo, es documentación intencional)
    - Archivos de configuración raíz (package.json, pyproject.toml, etc.) sin lock files
    - Primeras 40 líneas de cada archivo de código fuente (para entender propósito y estructura)
    """
    SKIP_DIRS = {"node_modules", ".git", "__pycache__", "dist", ".venv", "venv", ".pytest_cache", ".next", "build"}
    SKIP_EXTS = {".lock", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                 ".woff", ".woff2", ".ttf", ".eot", ".gz", ".zip", ".bin", ".pyc", ".map"}
    # Archivos de config raíz que se leen completos (son cortos y muy informativos)
    CONFIG_FILES = {"package.json", "pyproject.toml", "requirements.txt", "setup.py",
                    "setup.cfg", "Makefile", "docker-compose.yml", "Dockerfile", ".env.example"}
    PREVIEW_LINES = 40

    sections = []

    def read_file(fpath):
        try:
            with open(fpath, "r", encoding="utf-8", errors="ignore") as f:
                return f.read()
        except Exception:
            return None

    # 1. README (completo)
    for name in ["README.md", "README.txt", "README"]:
        readme_path = os.path.join(project_path, name)
        if os.path.exists(readme_path):
            content = read_file(readme_path)
            if content and content.strip():
                sections.append(f"--- {name} ---\n{content.strip()}")
            break

    # 2. Configs raíz (completos, sin lock files)
    for fname in sorted(CONFIG_FILES):
        fpath = os.path.join(project_path, fname)
        if os.path.exists(fpath):
            content = read_file(fpath)
            if content and content.strip():
                sections.append(f"--- {fname} ---\n{content.strip()}")

    # 3. Preview de archivos de código fuente (primeras N líneas)
    for root, dirs, files in os.walk(project_path):
        dirs[:] = sorted([d for d in dirs if d not in SKIP_DIRS])
        for fname in sorted(files):
            if any(fname.endswith(ext) for ext in SKIP_EXTS):
                continue
            if fname in CONFIG_FILES or fname.lower().startswith("readme"):
                continue  # ya procesados arriba
            fpath = os.path.join(root, fname)
            rel_path = os.path.relpath(fpath, project_path)
            content = read_file(fpath)
            if not content or not content.strip():
                continue
            lines = content.splitlines()
            preview = "\n".join(lines[:PREVIEW_LINES])
            truncated = f"\n[... +{len(lines) - PREVIEW_LINES} líneas]" if len(lines) > PREVIEW_LINES else ""
            sections.append(f"--- {rel_path} (preview) ---\n{preview}{truncated}")

    return "\n\n".join(sections) if sections else "(Proyecto vacío o sin archivos legibles)"


def extract_and_save_files(response, project_name):
    pattern = r"###\s*FILE:\s*([^\n]+)\n.*?```(?:\w+)?\n(.*?)```"
    matches = re.finditer(pattern, response, re.DOTALL)
    saved_files = []

    # Ancla absoluta: SIEMPRE dentro de PROJECTS_DIR/<project_name>
    project_root = os.path.realpath(os.path.join(PROJECTS_DIR, project_name))
    # Garantía extra: project_root debe estar dentro de PROJECTS_DIR
    if not project_root.startswith(os.path.realpath(PROJECTS_DIR) + os.sep):
        print(f"[!] project_root inseguro: {project_root}. Abortando escritura.")
        return

    for match in matches:
        raw_path = match.group(1).strip()
        content = match.group(2)

        relative = raw_path.replace("\\", "/").lstrip("/")

        # Normalizar el nombre del proyecto para comparación (minúsculas, sin guiones/espacios)
        def normalize(s):
            return s.lower().replace("-", "_").replace(" ", "_")

        # Quitar el primer segmento SOLO si coincide con el nombre del proyecto
        # (en cualquier variación de capitalización/separadores).
        # Si el LLM genera "researchbot/src/main.py" → queda "src/main.py"
        # Si el LLM genera "src/main.py" directamente → se conserva "src/main.py"
        if "/" in relative:
            first_seg, rest = relative.split("/", 1)
            if normalize(first_seg) == normalize(project_name):
                relative = rest

        # Limpiar y normalizar — elimina //, ./, y colapsa separadores
        relative = os.path.normpath(relative.lstrip("/").lstrip(os.sep))

        # Rechazar path traversal
        if relative.startswith(".."):
            print(f"\n[!] Path inseguro ignorado: {raw_path}")
            continue

        # Resolver y validar que el destino final esté DENTRO de project_root
        full_path = os.path.realpath(os.path.join(project_root, relative))
        if not full_path.startswith(project_root + os.sep) and full_path != project_root:
            print(f"\n[!] Path fuera de proyectos/ bloqueado: {raw_path} → {full_path}")
            continue

        os.makedirs(os.path.dirname(full_path), exist_ok=True)
        try:
            with open(full_path, "w", encoding="utf-8") as f:
                f.write(content)
            print(f"    [write] {full_path}")
            saved_files.append(os.path.join(project_name, relative))
        except OSError as e:
            print(f"\n[!] Error escribiendo {full_path}: {e}")

    if saved_files:
        print(f"\n[+] Archivos guardados en proyectos/{project_name}/ ({len(saved_files)}):\n    - " + "\n    - ".join(saved_files))
    else:
        print("\n[-] No se detectaron archivos con el formato esperado para autoguardado.")

ERROR_KEYWORDS = [
    "error", "bug", "falla", "fallo", "crash", "exception", "traceback",
    "undefined", "cannot", "cannot read", "is not", "failed", "arregla",
    "corrige", "fix", "no funciona", "no carga", "no abre"
]

def is_execution_intent(user_input):
    """Detecta si el usuario quiere ejecutar algo en vez de desarrollar.
    Si el mensaje contiene indicadores de error/bug, se prioriza el pipeline."""
    lower = user_input.lower()
    if any(kw in lower for kw in ERROR_KEYWORDS):
        return False
    return any(kw in lower for kw in EXECUTION_KEYWORDS)

def run_executor_agent(user_goal, project_name):
    """
    Agente Ejecutador: interpreta la intención del usuario y ejecuta comandos de shell.
    No genera código, solo corre comandos sobre el proyecto.
    """
    print("\n" + "="*40)
    print(" AGENTE EJECUTADOR ")
    print("="*40)

    project_dir = os.path.join(PROJECTS_DIR, project_name)
    exec_sys_prompt = """Eres el Agente Ejecutador. Tu único rol es traducir la intención del usuario a comandos de shell concretos.
REGLAS:
- Solo devuelves comandos de shell, uno por línea, sin explicaciones ni texto adicional.
- Cada comando debe estar en una línea separada, sin numeración ni viñetas.
- No escribes código fuente. Solo comandos para ejecutar en terminal.
- Si necesitas instalar dependencias antes de levantar, inclúyelo.
- Usa rutas relativas al directorio del proyecto.
- Ejemplo de salida válida:
npm install
npm run dev"""

    exec_user_prompt = f"Directorio del proyecto: {project_dir}\nIntención del usuario: {user_goal}\n\nDevuelve solo los comandos necesarios."

    print(f"\n[Ejecutador] Interpretando intención con {MODEL_EJECUTADOR}...")
    raw_commands = query_ollama(MODEL_EJECUTADOR, exec_sys_prompt, exec_user_prompt)
    raw_commands = clean_markdown(raw_commands)

    # Extraer líneas que parezcan comandos (ignorar líneas vacías o de texto)
    commands = [
        line.strip() for line in raw_commands.splitlines()
        if line.strip() and not line.strip().startswith("#") and not line.strip().startswith("//")
    ]

    if not commands:
        print("\n[-] El ejecutador no pudo determinar qué comandos correr.")
        return

    print(f"\n[Ejecutador] Comandos a ejecutar en '{project_dir}':")
    for cmd in commands:
        print(f"    $ {cmd}")

    confirm = input("\n[?] ¿Ejecutar estos comandos? (s/n) >> ").strip().lower()
    if confirm not in ['s', 'si', 'y', 'yes', 'sí']:
        print("[-] Ejecución cancelada.")
        return

    for cmd in commands:
        print(f"\n[>] Ejecutando: {cmd}")
        result = subprocess.run(cmd, shell=True, cwd=project_dir, text=True, capture_output=False)
        if result.returncode != 0:
            print(f"[!] El comando terminó con código de error {result.returncode}. Continuando...")

    print("\n[+] Agente Ejecutador completado.")


def run_agent_pipeline(user_goal, project_name, resume_state=None):
    """Ejecuta la cadena de 4 agentes: Orquestador → Arquitectura → Implementación → Review."""
    system_prompt = load_system_prompt()
    
    print("\n" + "="*40)
    if resume_state:
        print(" REANUDANDO PIPELINE DE AGENTES ")
    else:
        print(" INICIANDO PIPELINE DE AGENTES ")
    print("="*40)

    # Preparar árbol de directorios (necesario para arquitectura)
    project_dir_path = os.path.join(PROJECTS_DIR, project_name)
    os.makedirs(project_dir_path, exist_ok=True)

    tree_context = f"\nEstructura actual del directorio '{project_name}/':\n"
    files_found = False
    for root, dirs, files in os.walk(project_dir_path):
        if "node_modules" in dirs: dirs.remove("node_modules")
        if ".git" in dirs: dirs.remove(".git")
        level = root.replace(project_dir_path, "").count(os.sep)
        indent = " " * 4 * level
        tree_context += f"{indent}{os.path.basename(root)}/\n"
        subindent = " " * 4 * (level + 1)
        for f in files:
            files_found = True
            tree_context += f"{subindent}{f}\n"
    if not files_found:
        tree_context += "    (Directorio completamente nuevo o vacío. Crea toda la estructura necesaria.)\n"

    # 1. ORQUESTADOR
    if resume_state and resume_state.get("orquestador"):
        print(f"\n[1/4] Orquestador: reutilizando resultado previo.")
        orquestador_result = resume_state["orquestador"]
    else:
        print(f"\n[1/4] Ejecutando Orquestador ({MODEL_ORQUESTADOR})...")
        orquestador_prompt = system_prompt
        orquestador_result = query_ollama(MODEL_ORQUESTADOR, orquestador_prompt, user_goal)
        orquestador_result = clean_markdown(orquestador_result)

    # 2. ARQUITECTURA
    if resume_state and resume_state.get("arquitectura"):
        print(f"[2/4] Arquitectura: reutilizando resultado previo.")
        arq_result = resume_state["arquitectura"]
    else:
        print(f"[2/4] Ejecutando Arquitectura ({MODEL_ARQUITECTURA})...")
        arq_sys_prompt = load_agent_rules("Arquitectura")
        filtered_orquestador_result = filter_pipeline_metadata(orquestador_result)
        arq_result = query_ollama(MODEL_ARQUITECTURA, arq_sys_prompt, f"Plan del Orquestador:\n{filtered_orquestador_result}\n{tree_context}")
        arq_result = clean_markdown(arq_result)

    # 3. IMPLEMENTACIÓN
    if resume_state and resume_state.get("implementacion"):
        print(f"[3/4] Implementación: reutilizando resultado previo.")
        imp_result = resume_state["implementacion"]
        # Re-guardar archivos solo si el directorio del proyecto está vacío
        project_files = [f for _, _, files in os.walk(project_dir_path) for f in files]
        if not project_files:
            print(f"    [!] Directorio vacío, re-guardando archivos desde blackboard...")
            extract_and_save_files(imp_result, project_name)
    else:
        print(f"[3/4] Ejecutando Implementación ({MODEL_IMPLEMENTACION})...")
        imp_sys_prompt = load_agent_rules("Implementacion").replace("<proyecto>", project_name)
        imp_result = query_ollama(MODEL_IMPLEMENTACION, imp_sys_prompt, f"Arquitectura a implementar:\n{arq_result}")
        imp_result = clean_markdown(imp_result)
        # Verificar que el implementador produjo archivos con el formato correcto
        if "### FILE:" not in imp_result:
            print(f"\n[!] ADVERTENCIA: El implementador no generó archivos con formato ### FILE:")
            print(f"    Verifica que ImplementacionRules.md esté siendo respetado.")
            print(f"    El output del implementador fue guardado en el blackboard para revisión.")
        else:
            extract_and_save_files(imp_result, project_name)

    # 4. REVIEW
    if resume_state and resume_state.get("review"):
        print(f"[4/4] Review: reutilizando resultado previo.")
        rev_result = resume_state["review"]
    else:
        print(f"[4/4] Ejecutando Review ({MODEL_REVIEW})...")
        rev_sys_prompt = load_agent_rules("Review")
        rev_result = query_ollama(MODEL_REVIEW, rev_sys_prompt, f"Arquitectura original:\n{arq_result}\n\nCódigo implementado:\n{imp_result}")
        rev_result = clean_markdown(rev_result)
    
    # OUTPUTS — los bloques ### FILE: del implementador se escapan para que
    # ningún agente externo (Kiro u otro) los interprete como archivos a crear.
    imp_result_escaped = imp_result.replace("### FILE:", "~~~ FILE:")

    final_output = f"""# Tarea Actual / Resultado del Pipeline Automatizado

## 1. Plan del Orquestador
{orquestador_result}

## 2. Diseño de Arquitectura
{arq_result}

## 3. Implementación (Código)
{imp_result_escaped}

## 4. Review
{rev_result}
"""
    write_blackboard(final_output)
    print(f"\n[+] Proceso secuencial completado. El resultado detallado fue escrito en: {BLACKBOARD_PATH}")

def main():
    print("========================================")
    print(" ORQUESTADOR SECUENCIAL AUTOMATIZADO ")
    print("========================================")
    print("Escribe tu objetivo para que la cadena de agentes lo procese.")
    print("Escribe 'salir' para terminar.\n")

    # Verificar si hay una tarea previa para reanudar
    blackboard_data = load_blackboard_state()
    if blackboard_data:
        prev_state, prev_project = blackboard_data
        completed = [k for k in ["orquestador", "arquitectura", "implementacion", "review"] if prev_state.get(k)]
        if completed:
            print(f"[!] Se encontró una tarea previa en el blackboard.")
            print(f"    Fases completadas: {', '.join(completed)}")
            if prev_project:
                print(f"    Proyecto detectado: {prev_project}")
            ans = input("[?] ¿Deseas reanudar desde donde se quedó? (s/n) >> ").strip().lower()
            if ans in ['s', 'si', 'y', 'yes', 'sí']:
                project_name = prev_project or input("Nombre de la carpeta del proyecto >> ").strip() or "project"
                run_agent_pipeline("(reanudando tarea previa)", project_name, resume_state=prev_state)
                print("\n[+] Reanudación completada.")
                print("-" * 40)
    
    while True:
        try:
            print("-" * 40)
            user_input = input("Tú (CEO) >> ")
            if user_input.lower() in ["exit", "quit", "salir", "q"]:
                break
            if not user_input.strip():
                continue
            
            # ROUTING: detectar si es tarea de ejecución o de desarrollo
            if is_execution_intent(user_input):
                print("\n[Orquestador] Intención de ejecución detectada → derivando al Agente Ejecutador.")
                project_name = input("Nombre de la carpeta del proyecto >> ").strip() or "project"
                run_executor_agent(user_input, project_name)
                continue
            
            project_name = None
            mode = "nuevo"
            project_contents = ""
            while True:
                candidate_name = input("Nombre de la carpeta del proyecto destino (ej: mi_app) >> ").strip()
                if not candidate_name:
                    candidate_name = "project"

                candidate_path = os.path.join(PROJECTS_DIR, candidate_name)
                if os.path.exists(candidate_path) and os.path.isdir(candidate_path):
                    print(f"\n[!] El proyecto '{candidate_name}' ya existe → leyendo contenido para análisis...")
                    project_contents = read_project_contents(candidate_path)
                    print(f"[+] Contenido del proyecto cargado en contexto.")
                    project_name = candidate_name
                    mode = "optimizar"
                    break
                else:
                    project_name = candidate_name
                    mode = "nuevo"
                    break

            if project_name:
                if mode == "optimizar":
                    enriched_goal = (
                        f"MODO OPTIMIZACIÓN — Proyecto existente: {candidate_name}\n"
                        f"Tarea del usuario: {user_input}\n\n"
                        f"=== CONTENIDO ACTUAL DEL PROYECTO ===\n{project_contents}\n"
                        f"=== FIN DEL CONTENIDO ===\n\n"
                        f"Analiza el proyecto existente, entiende su estructura y lógica, "
                        f"y determina cómo la tarea del usuario se correlaciona e integra con él."
                    )
                    run_agent_pipeline(enriched_goal, project_name)
                else:
                    run_agent_pipeline(user_input, project_name)
            
        except KeyboardInterrupt:
            print("\nSaliendo...")
            break

if __name__ == "__main__":
    main()
