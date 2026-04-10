# System Architecture: Multi-Model Local Orchestration

## REGLAS DE ORO (CORE DIRECTIVES)
1. **Un agente, un rol**: Cada fase está estrictamente limitada a su Agente y Modelo correspondiente.
2. **Una tarea = una sesión**: No se acumulan ni mezclan iteraciones. Cuando una sesión termine una tarea, se cierra y se devuelve al orquestador.
3. **Nadie "mejora" decisiones de otro agente**: Queda estrictamente prohibido que un agente de Implementación o Review modifique la decisión arquitectónica o el diseño pensado por el agente "Arquitecto". Solo se ejecuta, no se cuestiona.
4. **El orquestador decide**: El flujo, las asignaciones y los desbloqueos los determina única y exclusivamente el Orquestador (Antigravity actuando bajo lógica `llama3` o el propio usuario).
5. **Obsidian es la memoria oficial**: Cualquier decisión, cambio o código que no esté referenciado en el Vault de Obsidian, NO existe en el sistema.

---

## Logical Roles & Model Routing (Ollama)
We route specific software development life cycle (SDLC) phases to specialized local models in Ollama.

### 1. Orquestador (Orchestrator) -> *El Decisor*
- **Model Engine**: `llama3`
- **Responsibility**: Controla el flujo bajo la regla **"El orquestador decide"**. Genera 1 tarea y espera a que termine para asignar la siguiente. Opera directamente sobre `01_Blackboard/Current_Task.md`.

### 2. Arquitectura -> *El Diseñador* (Rol Claude)
- **Model Engine**: `qwen`
- **Responsibility**: System design, data structures. Sus diseños se asientan sobre `03_Knowledge_Base`. **Ningún otro agente puede alterar estos diseños.**

### 3. Implementación -> *El Obrero* (Kiro/Cursor)
- **Model Engine**: `deepseek`
- **Responsibility**: Acatamiento ciego. Toma las decisiones del rol Arquitectura y las traduce a código exacto. **Regla: Nadie mejora decisiones de otro.** Si algo falta o falla de forma crítica, lo informa, pero no lo reescribe unilateralmente.

### 4. Review -> *El Inspector*
- **Model Engine**: `llama3`
- **Responsibility**: Valida si el código cumple estrictamente con el archivo `Current_Task` y la `System_Architecture`. No sugiere "mejores prácticas" si eso implica cambiar la arquitectura.

## IDE Integration Workflow
- **Cursor / Kiro** operan como herramientas para acceder al modo "Implementación" y "Review" consultando de forma nativa a la base de datos de Obsidian configurando OpenAPI config al `localhost:11434/v1`.
