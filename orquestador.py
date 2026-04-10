#!/usr/bin/env python3
import urllib.request
import urllib.error
import json
import os
import sys

OLLAMA_URL = "http://localhost:11434/api/chat"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RULES_PATH = os.path.join(BASE_DIR, "02_Agent_Memory", "OrquestadorRules.md")
BLACKBOARD_PATH = os.path.join(BASE_DIR, "01_Blackboard", "Current_Task.md")

# Default Models
MODEL_ORQUESTADOR = "llama3"
MODEL_ARQUITECTURA = "qwen"
MODEL_IMPLEMENTACION = "deepseek-coder"
MODEL_REVIEW = "llama3"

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
    arq_sys_prompt = "Eres el Agente de Arquitectura. Basado en el plan del Orquestador, diseña la solución técnica, estructura de archivos y patrones de diseño."
    arq_result = query_ollama(MODEL_ARQUITECTURA, arq_sys_prompt, f"Plan del Orquestador:\n{orquestador_result}")
    arq_result = clean_markdown(arq_result)
    
    # 3. IMPLEMENTACIÓN
    print(f"[3/4] Ejecutando Implementación ({MODEL_IMPLEMENTACION})...")
    imp_sys_prompt = "Eres el Agente de Implementación. Dada la arquitectura técnica, escribe el código funcional directo y exacto. No omitas partes importantes."
    imp_result = query_ollama(MODEL_IMPLEMENTACION, imp_sys_prompt, f"Arquitectura:\n{arq_result}\n\nPuedes generar el código correspondiente.")
    imp_result = clean_markdown(imp_result)
    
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
