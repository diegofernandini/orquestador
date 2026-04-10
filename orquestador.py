#!/usr/bin/env python3
import urllib.request
import urllib.error
import json
import os
import sys
import re

OLLAMA_URL = "http://localhost:11434/api/chat"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.join(BASE_DIR, "project")
RULES_PATH = os.path.join(BASE_DIR, "02_Agent_Memory", "OrquestadorRules.md")
BLACKBOARD_PATH = os.path.join(BASE_DIR, "01_Blackboard", "Current_Task.md")

# Default Models
MODEL_ORQUESTADOR = "llama3.1"
MODEL_ARQUITECTURA = "qwen2.5:32b"
MODEL_IMPLEMENTACION = "qwen2.5-coder"
MODEL_REVIEW = "llama3.1"

def load_system_prompt():
    try:
        with open(RULES_PATH, "r", encoding="utf-8") as f:
            return f.read()
    except FileNotFoundError:
        print(f"Error: No se encontró el system prompt en {RULES_PATH}")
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
            "temperature": 0.2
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

def write_blackboard(content):
    os.makedirs(os.path.dirname(BLACKBOARD_PATH), exist_ok=True)
    with open(BLACKBOARD_PATH, "w", encoding="utf-8") as f:
        f.write(content)

def extract_and_save_files(response):
    pattern = r"###\s*FILE:\s*([^\n]+)\n.*?```(?:\w+)?\n(.*?)```"
    matches = re.finditer(pattern, response, re.DOTALL)
    saved_files = []
    
    for match in matches:
        filepath = match.group(1).strip()
        content = match.group(2)
        
        if not filepath.startswith("project/") and not filepath.startswith("project"):
            filepath = os.path.join("project", filepath.lstrip("/"))
            
        full_path = os.path.join(BASE_DIR, filepath)
        os.makedirs(os.path.dirname(full_path), exist_ok=True)
        
        with open(full_path, "w", encoding="utf-8") as f:
            f.write(content)
            
        saved_files.append(filepath)
        
    if saved_files:
        print(f"\n[+] Archivos creados/actualizados en disco ({len(saved_files)}):\n    - " + "\n    - ".join(saved_files))
    else:
        print("\n[-] No se detectaron archivos con el formato esperado para autoguardado.")

def run_agent_pipeline(user_goal):
    system_prompt = load_system_prompt()
    
    print("\n" + "="*40)
    print(" INICIANDO PIPELINE DE AGENTES ")
    print("="*40)
    
    # 1. ORQUESTADOR
    print(f"\n[1/4] Ejecutando Orquestador ({MODEL_ORQUESTADOR})...")
    orquestador_prompt = system_prompt + "\n\nINSTRUCCIÓN: Descompón la siguiente tarea del usuario en requerimientos claros. Sé directo."
    orquestador_result = query_ollama(MODEL_ORQUESTADOR, orquestador_prompt, user_goal)
    orquestador_result = clean_markdown(orquestador_result)
    
    # 2. ARQUITECTURA
    print(f"[2/4] Ejecutando Arquitectura ({MODEL_ARQUITECTURA})...")
    
    # Proveer contexto del directorio al arquitecto
    tree_context = ""
    if os.path.exists(PROJECT_DIR):
        tree_context = "\nEstructura actual del directorio 'project/':\n"
        for root, dirs, files in os.walk(PROJECT_DIR):
            # Ignorar node_modules y .git para no saturar al modelo
            if "node_modules" in dirs: dirs.remove("node_modules")
            if ".git" in dirs: dirs.remove(".git")
            level = root.replace(PROJECT_DIR, "").count(os.sep)
            indent = " " * 4 * (level)
            tree_context += f"{indent}{os.path.basename(root)}/\n"
            subindent = " " * 4 * (level + 1)
            for f in files:
                tree_context += f"{subindent}{f}\n"
    
    arq_sys_prompt = "Eres el Agente de Arquitectura. Basado en el plan del Orquestador, diseña la solución técnica, estructura de archivos y patrones de diseño. Debes respetar y usar la estructura de directorios existente si aplica."
    arq_result = query_ollama(MODEL_ARQUITECTURA, arq_sys_prompt, f"Plan del Orquestador:\n{orquestador_result}\n{tree_context}")
    arq_result = clean_markdown(arq_result)
    
    # 3. IMPLEMENTACIÓN
    print(f"[3/4] Ejecutando Implementación ({MODEL_IMPLEMENTACION})...")
    imp_sys_prompt = """Eres el Agente de Implementación. Dada la arquitectura técnica, escribe el código funcional directo y exacto. No omitas partes importantes.
IMPORTANTE: Para cada archivo de código que generes, DEBES usar exactamente el siguiente formato para que el sistema pueda guardarlo automáticamente en disco:

### FILE: project/ruta/al/archivo.ext
```lenguaje
[código del archivo completo aquí]
```"""
    imp_result = query_ollama(MODEL_IMPLEMENTACION, imp_sys_prompt, f"Arquitectura:\n{arq_result}\n\nPuedes generar el código correspondiente.")
    imp_result = clean_markdown(imp_result)
    
    # Extraer y guardar archivos en el directorio del proyecto
    extract_and_save_files(imp_result)
    
    # 4. REVIEW
    print(f"[4/4] Ejecutando Review ({MODEL_REVIEW})...")
    rev_sys_prompt = "Eres el Agente de Review. Valida que el código cumpla con la arquitectura. Da un resumen final indicando si está listo o qué correcciones hacer."
    review_input = f"Arquitectura original:\n{arq_result}\n\nCódigo implementado:\n{imp_result}"
    rev_result = query_ollama(MODEL_REVIEW, rev_sys_prompt, review_input)
    rev_result = clean_markdown(rev_result)
    
    # OUTPUTS
    final_output = f"""# Tarea Actual / Resultado del Pipeline Automatizado

## 1. Plan del Orquestador
{orquestador_result}

## 2. Diseño de Arquitectura
{arq_result}

## 3. Implementación (Código)
{imp_result}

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
    
    while True:
        try:
            print("-" * 40)
            user_input = input("Tú (CEO) >> ")
            if user_input.lower() in ["exit", "quit", "salir", "q"]:
                break
            if not user_input.strip():
                continue
            
            run_agent_pipeline(user_input)
            
        except KeyboardInterrupt:
            print("\nSaliendo...")
            break

if __name__ == "__main__":
    main()
