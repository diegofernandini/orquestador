import React, { useEffect, useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import "./Login.css";

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/status")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "No se pudo consultar la configuración");
        if (active) setSetupRequired(data.setupRequired);
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setCheckingSetup(false); });
    return () => { active = false; };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const r = await fetch(setupRequired ? "/api/auth/setup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const d = await r.json();
      if (!r.ok) { setError(d.error || "Error al iniciar sesión"); return; }
      login(d.user, d.token);
    } catch {
      setError("No se pudo conectar al servidor");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={handleSubmit}>
        <span className="login-logo">⬡</span>
        <h1 className="login-title">ORQUESTADOR</h1>
        <p className="login-sub">{setupRequired ? "Crear administrador inicial" : "Sistema multi-agente"}</p>

        <div className="login-field">
          <label>Usuario</label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="username"
            autoFocus
            disabled={loading}
          />
        </div>
        <div className="login-field">
          <label>Contraseña</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={setupRequired ? "Mínimo 12 caracteres" : "••••••••"}
            minLength={setupRequired ? 12 : undefined}
            autoComplete={setupRequired ? "new-password" : "current-password"}
            disabled={loading}
          />
        </div>

        {error && <p className="login-error">{error}</p>}

        <button className="login-btn" type="submit" disabled={loading || checkingSetup || !username || !password || (setupRequired && password.length < 12)}>
          {loading ? "Procesando..." : checkingSetup ? "Verificando..." : setupRequired ? "Crear administrador" : "Entrar"}
        </button>
      </form>
    </div>
  );
}
