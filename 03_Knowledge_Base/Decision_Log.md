# Decision Log

Registro oficial de decisiones del sistema. Solo el Orquestador escribe aquí.

---

## 2026-04-10

### Frontend Orquestador System
- Tecnología elegida: React + Vite (frontend) + Express (backend proxy)
- Razón: stack mínimo, sin dependencias pesadas, compatible con Ollama local
- Agente ejecutor: Implementación (Kiro)

### Automatización del Flujo
- Pipeline SDLC automático: Orquestador → Arquitecto → Implementador → Review
- Comunicación en tiempo real vía SSE (`/api/events`)
- Gestión de tareas: cola priorizada persistente en `tasks.json`
- Monitoreo: polling Ollama + detección de cambios en blackboard
- Agente ejecutor: Implementación (Kiro)

### Actualización de Roles
- `ReviewRules.md` actualizado: criterios de validación explícitos alineados con arquitectura
- `OrquestadorRules.md` actualizado: proceso de conflictos formalizado con tabla de asignación
- Agente ejecutor: Orquestador (Kiro)
