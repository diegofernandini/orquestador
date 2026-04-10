import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChatPanel from "./ChatPanel.jsx";

const activeRole = {
  id: "implementacion",
  label: "Implementador",
  model: "deepseek",
  color: "#22c55e",
};

describe("ChatPanel", () => {
  it("shows empty state and sends message via onSend", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue("Respuesta");
    render(
      <ChatPanel activeRole={activeRole} onSend={onSend} loading={false} />
    );
    expect(
      screen.getByText(/Envía un objetivo al agente Implementador/i)
    ).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Implementador/i);
    await user.type(input, "Hola");
    await user.click(screen.getByRole("button", { name: /Enviar/i }));

    expect(onSend).toHaveBeenCalledWith("Hola");
    expect(await screen.findByText("Respuesta")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Limpiar/i }));
    expect(screen.getByText(/Envía un objetivo al agente Implementador/i)).toBeInTheDocument();
  });
});
