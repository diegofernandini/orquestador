# Orquestador — Local Development

## Requisitos
- Node.js 18 or newer and npm
- Ollama running at `http://localhost:11434` for agent features

## Environment setup

Copy `backend/.env.sample` to `backend/.env` and set a private `JWT_SECRET`.
Use a random value of at least 32 characters. On first launch, create the
administrator account in the sign-in screen; there are no default accounts.
Passwords are stored as salted scrypt hashes. The setup endpoint is available
only while the local user store is empty and is restricted by the local-origin
allowlist.
The backend binds only to loopback; executor, pipeline-write, and app-runner
actions require administrator authentication. The executor accepts only a
small allowlist of npm commands and confines project paths to `proyectos/`.
The backend defaults to `127.0.0.1:3001` and Ollama at
`http://localhost:11434`. Optional MCP integrations can be configured in the
same file; leave them unset when they are not needed.

Copy `frontend/.env.example` to `frontend/.env.local` only if you need to change
the default Vite port or backend proxy target. Local `.env` files are ignored by
Git.

## Install

Run these commands in the corresponding folders:

```bash
cd backend
npm install
```

```bash
cd frontend
npm install
```

## Start development servers

Open two terminals in `project/`:

Terminal 1 (backend):
```bash
cd backend
npm run dev
```

Terminal 2 (frontend):
```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the backend.

## Estructura
```
project/
  backend/    Express API, MCP server, and Ollama integration
  frontend/   Vite + React UI
```

## Tests and production build

```bash
cd backend
npm test
cd ..\frontend
npm run test:run
npm run build
```

## Uso
1. Selecciona el rol/agente en el header (Orquestador, Arquitecto, Implementador, Review)
2. Escribe tu objetivo en el chat
3. El agente responde y escribe automáticamente en `01_Blackboard/Current_Task.md`
4. El panel izquierdo muestra el blackboard en tiempo real
