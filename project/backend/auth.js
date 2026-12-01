/**
 * auth.js — JWT auth middleware + helpers
 * Sin dependencias externas: usa crypto nativo de Node para firmar tokens.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { JWT_SECRET } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_PATH = path.join(__dirname, "users.json");
const USERS_SETUP_LOCK = `${USERS_PATH}.setup-lock`;
const PASSWORD_HASH_BYTES = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, PASSWORD_HASH_BYTES);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function verifyPassword(password, encodedHash) {
  const [algorithm, saltHex, hashHex] = String(encodedHash || "").split("$");
  if (algorithm !== "scrypt" || !/^[0-9a-f]{32}$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(hashHex)) {
    return false;
  }
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), PASSWORD_HASH_BYTES);
  return crypto.timingSafeEqual(actual, expected);
}

// ── Minimal JWT (HS256) ───────────────────────────────────────────────

function b64url(str) {
  return Buffer.from(str).toString("base64url");
}

function sign(payload) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body   = b64url(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8 }));
  const sig    = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verify(token) {
  try {
    const [header, body, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
    if (sig !== expected) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

// ── Users ─────────────────────────────────────────────────────────────

export function loadUsers() {
  try {
    const users = JSON.parse(fs.readFileSync(USERS_PATH, "utf-8"));
    if (!Array.isArray(users)) throw new Error("users.json must contain an array");
    return users;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export function saveUsers(users) {
  const tempPath = `${USERS_PATH}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tempPath, JSON.stringify(users, null, 2), { encoding: "utf-8", mode: 0o600, flag: "wx" });
    fs.renameSync(tempPath, USERS_PATH);
  } finally {
    if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
  }
}

export function createInitialAdmin(username, password) {
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(username || "")) {
    return { ok: false, error: "El usuario debe tener 3-32 caracteres alfanuméricos, puntos, guiones o guiones bajos." };
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 256) {
    return { ok: false, error: "La contraseña debe tener entre 12 y 256 caracteres." };
  }

  let lock;
  try {
    lock = fs.openSync(USERS_SETUP_LOCK, "wx", 0o600);
    if (loadUsers().length > 0) return { ok: false, error: "La configuración inicial ya se completó." };
    const user = { id: crypto.randomUUID(), username, password: hashPassword(password), role: "admin" };
    saveUsers([user]);
    return { ok: true, user: { id: user.id, username: user.username, role: user.role } };
  } catch (error) {
    if (error.code === "EEXIST") return { ok: false, error: "La configuración inicial ya está en curso o se completó." };
    throw error;
  } finally {
    if (lock !== undefined) {
      fs.closeSync(lock);
      fs.rmSync(USERS_SETUP_LOCK, { force: true });
    }
  }
}

export function loginUser(username, password) {
  const users = loadUsers();
  const user = users.find((u) => u.username === username && verifyPassword(password, u.password));
  if (!user) return null;
  const token = sign({ id: user.id, username: user.username, role: user.role });
  return { token, user: { id: user.id, username: user.username, role: user.role } };
}

// ── Middleware ────────────────────────────────────────────────────────

export function requireAuth(req, res, next) {
  const auth = req.headers.authorization || "";
  const headerToken = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  const token = headerToken || (typeof req.query?.token === "string" ? req.query.token : null);
  if (!token) return res.status(401).json({ error: "No autenticado" });
  const payload = verify(token);
  if (!payload) return res.status(401).json({ error: "Token inválido o expirado" });
  const user = loadUsers().find((entry) => entry.id === payload.id);
  if (!user) return res.status(401).json({ error: "La cuenta asociada al token ya no existe" });
  req.user = { ...payload, username: user.username, role: user.role };
  next();
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "admin") return res.status(403).json({ error: "Solo admin" });
    next();
  });
}
