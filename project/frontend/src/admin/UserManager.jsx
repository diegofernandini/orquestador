import React, { useState, useEffect } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import "./UserManager.css";

export default function UserManager() {
  const { authFetch } = useAuth();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ username: "", password: "", role: "viewer" });
  const [error, setError] = useState("");

  useEffect(() => { loadUsers(); }, []);

  async function loadUsers() {
    const r = await authFetch("/api/users");
    setUsers(await r.json());
  }

  async function createUser(e) {
    e.preventDefault();
    setError("");
    const r = await authFetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const d = await r.json();
    if (!r.ok) { setError(d.error); return; }
    setForm({ username: "", password: "", role: "viewer" });
    loadUsers();
  }

  async function changeRole(id, role) {
    await authFetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    loadUsers();
  }

  async function deleteUser(id) {
    if (!confirm("¿Eliminar usuario?")) return;
    await authFetch(`/api/users/${id}`, { method: "DELETE" });
    loadUsers();
  }

  return (
    <div className="um">
      <h2 className="um-title">Gestión de Usuarios</h2>

      {/* Crear usuario */}
      <form className="um-form" onSubmit={createUser}>
        <input
          className="um-input"
          placeholder="Username"
          value={form.username}
          onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
        />
        <input
          className="um-input"
          type="password"
          placeholder="Contraseña"
          minLength={12}
          value={form.password}
          onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
        />
        <select
          className="um-select"
          value={form.role}
          onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
        >
          <option value="viewer">viewer</option>
          <option value="admin">admin</option>
        </select>
        <button className="um-btn create" type="submit">+ Crear</button>
      </form>
      {error && <p className="um-error">{error}</p>}

      {/* Lista */}
      <div className="um-list">
        {users.map((u) => (
          <div key={u.id} className="um-row">
            <span className="um-username">{u.username}</span>
            <span className={`um-role role-${u.role}`}>{u.role}</span>
            <select
              className="um-select small"
              value={u.role}
              onChange={(e) => changeRole(u.id, e.target.value)}
            >
              <option value="viewer">viewer</option>
              <option value="admin">admin</option>
            </select>
            <button className="um-btn delete" onClick={() => deleteUser(u.id)}>✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}
