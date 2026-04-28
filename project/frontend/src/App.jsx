import React from "react";
import { AuthProvider, useAuth } from "./auth/AuthContext.jsx";
import Login from "./auth/Login.jsx";
import AdminLayout from "./admin/AdminLayout.jsx";
import ViewerLayout from "./viewer/ViewerLayout.jsx";

function AppRouter() {
  const { user, loading } = useAuth();

  if (loading) return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh", background: "#0d1117", color: "#484f58", fontFamily: "monospace" }}>
      Cargando...
    </div>
  );

  if (!user) return <Login />;
  if (user.role === "admin") return <AdminLayout />;
  return <ViewerLayout />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
