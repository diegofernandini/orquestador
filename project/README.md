# Orquestador System — Frontend

## Requisitos
- Node.js 18+
- Ollama corriendo en `localhost:11434`
- Modelos: `ollama pull llama3`, `ollama pull qwen`, `ollama pull deepseek`

## Arranque

### 1. Backend
```bash
cd project/backend
npm install
node server.js
```

### 2. Frontend
```bash
cd project/frontend
npm install
npm run dev
```

Abre `http://localhost:5173`

## Estructura
```
project/
  backend/    Express proxy → Ollama + lectura/escritura de Obsidian vault
  frontend/   Vite + React UI
```

## Pruebas

```bash
# Frontend (Vitest + Testing Library)
cd project/frontend && npm run test:run

# Backend (Node test + supertest; no levanta puerto)
cd project/backend && npm test
```

## Lanzamiento

```bash
# 1) Instalar dependencias
cd project/backend && npm install
cd ../frontend && npm install

# 2) Validación previa
cd ../frontend && npm run test:run && npm run build
cd ../backend && npm test

# 3) Ejecutar en modo release
cd ../backend && npm run start
cd ../frontend && npm run preview
```

Frontend de release: `http://localhost:4173`  
Backend API: `http://localhost:3001`

## Uso
1. Selecciona el rol/agente en el header (Orquestador, Arquitecto, Implementador, Review)
2. Escribe tu objetivo en el chat
3. El agente responde y escribe automáticamente en `01_Blackboard/Current_Task.md`
4. El panel izquierdo muestra el blackboard en tiempo real
