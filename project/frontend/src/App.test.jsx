import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App.jsx";

describe("App", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url) => {
        const u = String(url);
        if (u.includes("/api/blackboard")) {
          return Promise.resolve({
            json: () => Promise.resolve({ content: "# Blackboard" }),
          });
        }
        if (u.includes("/api/models")) {
          return Promise.resolve({
            json: () => Promise.resolve({ models: [{ name: "llama3" }] }),
          });
        }
        return Promise.reject(new Error("unmocked fetch"));
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders header and role buttons", async () => {
    const { container } = render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Ollama online/i)).toBeInTheDocument();
    });
    expect(container.querySelector(".logo")).toHaveTextContent(/ORQUESTADOR/i);
    expect(screen.getByRole("button", { name: /Orquestador/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Arquitecto/i })).toBeInTheDocument();
  });

  it("switches active role when clicking another role", async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Ollama online/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Implementador/i }));
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText(/Implementador/i)).toBeInTheDocument();
  });
});
