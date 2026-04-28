/**
 * auth.js — JWT auth middleware + helpers
 * Sin dependencias externas: usa crypto nativo de Node para firmar tokens.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_PATH = path.join(__dirname, "users.json");
const SECRET = process.env.JWT_SECRET || "orquestador-secret-local";

// ── Minimal JWT (HS256) ───────────────────────────────────────────────

function b64url(str) {
  return Buffer.from(str).toString("base64url");
}

function sign(payload) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body   = b64url(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8 }));
  const sig    = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verify(token) {
  try {
    const [header, body, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
    if (sig !== expected) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

// ── Users ─────────────────────────────────────────────────────────────

export function loadUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_PATH, "utf-8")); }
  catch { return []; }
}

export function saveUsers(users) {
  fs.writeFileSync(USERS_PATH, JSON.stringify(users, null, 2), "utf-8");
}

export function loginUser(username, password) {
  const users = loadUsers();
  const user = users.find((u) => u.username === username && u.password === password);
  if (!user) return null;
  const token = sign({ id: user.id, username: user.username, role: user.role });
  return { token, user: { id: user.id, username: user.username, role: user.role } };
}

// ── Middleware ────────────────────────────────────────────────────────

export function requireAuth(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: "No autenticado" });
  const payload = verify(token);
  if (!payload) return res.status(401).json({ error: "Token inválido o expirado" });
  req.user = payload;
  next();
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "admin") return res.status(403).json({ error: "Solo admin" });
    next();
  });
}
