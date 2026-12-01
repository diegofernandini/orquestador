import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

export const HOST = process.env.HOST || "127.0.0.1";
if (HOST !== "127.0.0.1") {
  throw new Error("HOST must remain 127.0.0.1; network binding is disabled for security.");
}

export const PORT = Number(process.env.PORT) || 3001;
export const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/+$/, "");
export const JWT_SECRET = process.env.JWT_SECRET?.trim();
if (!JWT_SECRET || JWT_SECRET.length < 32 || /^(change|replace|your)[-_ ]/i.test(JWT_SECRET)) {
  throw new Error("Set JWT_SECRET in project/backend/.env to a random value of at least 32 characters.");
}

export const FRONTEND_ORIGINS = (process.env.FRONTEND_ORIGINS
  || "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
