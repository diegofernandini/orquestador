import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import StatusBar from "./StatusBar.jsx";

const role = { id: "orquestador", label: "Orquestador", model: "llama3", color: "#7c3aed" };

describe("StatusBar", () => {
  it("shows Ollama online when models exist", () => {
    render(<StatusBar ollamaStatus="online" activeRole={role} />);
    expect(screen.getByText(/Ollama online/i)).toBeInTheDocument();
    expect(screen.getByText(/Orquestador/i)).toBeInTheDocument();
  });

  it("shows offline label when Ollama is unreachable", () => {
    render(<StatusBar ollamaStatus="offline" activeRole={role} />);
    expect(screen.getByText(/Ollama offline/i)).toBeInTheDocument();
  });
});
