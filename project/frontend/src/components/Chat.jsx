import React, { useState, useRef, useEffect, useImperativeHandle, forwardRef, createContext, useContext } from "react";
import Markdown from "react-markdown";
import AgentBubble from "./AgentBubble.jsx";
import "./Chat.css";

// Contexto para inyectar errores desde componentes externos
export const ChatErrorContext = createContext(null);

let msgIdCounter = 0;
const uid = () => ++msgIdCounter;

const STEP_ORDER = ["orquestador", "arquitectura", "implementacion", "review"];

const ARQ_MODES = [
  {
    id: "light",
    label: "Ligero",
    model: "qwen2.5:7b",
    desc: "qwen2.5:7b · rápido",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
      </svg>
    ),
  },
  {
    id: "heavy",
    label: "Pesado",
    model: "qwen2.5:32b",
    desc: "qwen2.5:32b · profundo",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.46 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-1.14"/>
        <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.46 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-1.14"/>
      </svg>
    ),
  },
];

export default function Chat() {
  const [messages, setMessages]       = useState([]);
  const [goal, setGoal]               = useState("");
  const [projectName, setProjectName] = useState("");
  const [phase, setPhase]             = useState("idle"); // idle | ask_project | ask_arq_mode | running
  const [running, setRunning]         = useState(false);
  const [paused, setPaused]           = useState(false);
  const [pendingGoal, setPendingGoal] = useState("");
  const [activeAgentIdState, setActiveAgentIdState] = useState(null);
  const bottomRef      = useRef(null);
  const messagesRef    = useRef(null);
  const userScrolled   = useRef(false);
  const abortRef       = useRef(null);
  const activeAgentId  = useRef(null);
  const lastCompletedStep = useRef(-1);
  const currentGoalRef = useRef({ goal: "", projectName: "", fromStep: 0, arqModel: ARQ_MODES[0].model });
  // Resolver la promesa de selección de modo
  const arqModeResolve = useRef(null);
  const lastAgentContentByRole = useRef({});
  const lastSavedFilesByRole = useRef({});
  const activeAgentRole = useRef(null);

  const injectError = useContext(ChatErrorContext);

  // Registrar la función de inyección en el contexto
  useEffect(() => {
    if (injectError) {
      injectError.current = (errorMsg, project) => {
        console.log("[chat] injectRunError llamado:", errorMsg, project);
        setMessages((m) => [...m, { id: uid(), type: "run_error", error: errorMsg, project }]);
      };
      console.log("[chat] función de inyección registrada");
    }
  }, [injectError]);

  // Al montar: sincronizar con el backend. Si el pipeline quedó bloqueado
  // por un refresh anterior, resetear el lock para que el usuario pueda continuar.
  useEffect(() => {
    fetch("/api/pipeline/state")
      .then((r) => r.json())
      .then((data) => {
        if (data.pipelineRunning) {
          // El backend cree que hay un pipeline corriendo pero el frontend acaba de montar
          // → el usuario hizo refresh durante una ejecución. Resetear el lock.
          fetch("/api/pipeline/reset-lock", { method: "POST" })
            .then(() => console.log("[chat] Pipeline lock reseteado tras refresh"))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []); // solo al montar

  useEffect(() => {
    if (!userScrolled.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  // Una vez que el usuario toca el scroll, desactivar auto-scroll permanentemente
  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;

    const onScroll = () => {
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      userScrolled.current = !atBottom;
    };

    // También detectar wheel/touch para pausar antes de que el scroll se mueva
    const onWheel = () => { userScrolled.current = true; };
    const onTouchStart = () => { userScrolled.current = true; };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });

    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
    };
  }, []);

  // Al montar, verificar si hay una tarea pendiente en el blackboard
  useEffect(() => {
    fetch("/api/pipeline/state")
      .then((r) => r.json())
      .then((state) => {
        if (state.hasPending) {
          setMessages([{
            id: uid(),
            type: "resume_prompt",
            completed: state.completed,
            projectName: state.projectName,
            nextStep: state.nextStep,
            goal: state.goal || null,
          }]);
          setPhase("ask_resume");
        }
      })
      .catch(() => {});
  }, []);

  function pushUser(text) {
    setMessages((m) => [...m, { id: uid(), type: "user", content: text }]);
  }
  function pushInfo(text) {
    setMessages((m) => [...m, { id: uid(), type: "info", content: text }]);
  }
  function pushAgent(label, model, color, role, initialContent = "") {
    const id = uid();
    activeAgentId.current = id;
    activeAgentRole.current = role;
    setActiveAgentIdState(id);
    const content = initialContent || "";
    lastAgentContentByRole.current[role] = content;
    const savedFiles = lastSavedFilesByRole.current[role] || [];
    setMessages((m) => [...m, { id, type: "agent", label, model, color, role, content, savedFiles }]);
  }
  function appendToken(token) {
    const targetId = activeAgentId.current;
    const role = activeAgentRole.current;
    if (role) {
      lastAgentContentByRole.current[role] = (lastAgentContentByRole.current[role] || "") + token;
    }
    setMessages((m) =>
      m.map((msg) => msg.id === targetId ? { ...msg, content: msg.content + token } : msg)
    );
  }

  // Muestra la burbuja de selección y espera a que el usuario elija
  function askArqMode() {
    return new Promise((resolve) => {
      arqModeResolve.current = resolve;
      setMessages((m) => [...m, { id: uid(), type: "arq_select" }]);
      setPhase("ask_arq_mode");
    });
  }

  function handleArqSelect(mode) {
    pushUser(`${mode.label} · ${mode.desc}`);
    setPhase("running");
    // Marcar la burbuja de selección como resuelta (ocultarla)
    setMessages((m) => m.map((msg) => msg.type === "arq_select" ? { ...msg, resolved: true } : msg));
    if (arqModeResolve.current) {
      arqModeResolve.current(mode.model);
      arqModeResolve.current = null;
    }
  }

  function handleResumeAccept(msg) {
    if (running) return;
    // Si hay un nextStep definido, reanudar directo; si es "Iterar", mostrar selector de paso
    if (msg.nextStep != null) {
      setMessages((m) => m.map((m2) => m2.type === "resume_prompt" ? { ...m2, resolved: true } : m2));
      const proj = msg.projectName || "project";
      const recoveredGoal = msg.goal || "(reanudando)";
      pushUser(`▶ Reanudar tarea anterior desde paso ${msg.nextStep + 1}/4`);
      setPhase("running");
      currentGoalRef.current = { goal: recoveredGoal, projectName: proj, fromStep: msg.nextStep, arqModel: ARQ_MODES[0].model };
      runPipeline(recoveredGoal, proj, msg.nextStep, ARQ_MODES[0].model);
    } else {
      // Iterar: mostrar selector de paso
      lastCompletedStep.current = STEP_ORDER.length - 1;
      currentGoalRef.current = { goal: msg.goal || "(reanudando)", projectName: msg.projectName || "project", fromStep: 0, arqModel: ARQ_MODES[0].model };
      pushStepSelect(msg.id);
    }
  }

  function handleResumeDecline() {
    setMessages((m) => m.map((m2) => m2.type === "resume_prompt" ? { ...m2, resolved: true } : m2));
    pushInfo("Nueva tarea iniciada.");
    setPhase("idle");
  }

  async function runPipeline(userGoal, projName, fromStep = 0, arqModel = null) {
    setRunning(true);
    setPaused(false);
    lastCompletedStep.current = fromStep - 1;
    if (fromStep === 0) {
      lastAgentContentByRole.current = {};
      lastSavedFilesByRole.current = {};
    }

    if (fromStep === 0) pushInfo("Iniciando pipeline · 4 agentes en secuencia");
    else pushInfo(`▶ Reanudando desde paso ${fromStep + 1}/4 · ${STEP_ORDER[fromStep]}`);

    try {
      const abort = new AbortController();
      abortRef.current = abort;

      // Si vamos a pasar por arquitectura y no tenemos modelo, preguntar
      let resolvedArqModel = arqModel;
      if (fromStep <= 1 && !resolvedArqModel) {
        setRunning(false); // pausar visualmente mientras elige
        resolvedArqModel = await askArqMode();
        setRunning(true);
      }

      currentGoalRef.current = { goal: userGoal, projectName: projName, fromStep, arqModel: resolvedArqModel };

      const res = await fetch("/api/pipeline/run-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: userGoal, projectName: projName, fromStep, arqModel: resolvedArqModel }),
        signal: abort.signal,
      });

      if (res.status === 409) {
        // Lock activo — resetear y mostrar mensaje claro para que el usuario reintente
        try { await fetch("/api/pipeline/reset-lock", { method: "POST" }); } catch {}
        pushInfo("⚠ Pipeline desbloqueado. Vuelve a enviar tu mensaje.");
        setRunning(false);
        setPhase("idle");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            if (event.type === "step_start") {
              pushAgent(event.label, event.model, event.color, event.role);
            } else if (event.type === "token") {
              appendToken(event.token);
            } else if (event.type === "step_done") {
              lastCompletedStep.current = STEP_ORDER.indexOf(event.role);
            } else if (event.type === "files_saved") {
              // Marcar archivos guardados en el mensaje del agente activo
              const savedId = activeAgentId.current;
              const role = activeAgentRole.current;
              if (savedId && event.files?.length) {
                // Acumular en la ref para persistir entre burbujas
                if (role) {
                  lastSavedFilesByRole.current[role] = [
                    ...(lastSavedFilesByRole.current[role] || []),
                    ...event.files,
                  ];
                }
                setMessages((m) => m.map((msg) =>
                  msg.id === savedId
                    ? { ...msg, savedFiles: [...(msg.savedFiles || []), ...event.files] }
                    : msg
                ));
              }
              pushInfo(event.files?.length
                ? `Archivos guardados (${event.files.length}): ${event.files.join(", ")}`
                : event.note || "Sin archivos detectados");
            } else if (event.type === "done") {
              pushInfo(`✓ Pipeline completado · ${event.projectPath || projName}`);
            } else if (event.type === "error") {
              pushInfo(`✗ Error: ${event.message}`);
            }
          } catch {}
        }
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        pushInfo(`✗ ${err.message}`);
        const nextStep = lastCompletedStep.current + 1;
        if (nextStep < STEP_ORDER.length) {
          currentGoalRef.current = { ...currentGoalRef.current, fromStep: nextStep };
          setPaused(true);
        }
      }
    } finally {
      activeAgentId.current = null;
      setActiveAgentIdState(null);
      setRunning(false);
      setPhase("idle");
    }
  }

  function pushExecStopPrompt(goal, projName) {
    setMessages((m) => [...m, {
      id: uid(),
      type: "exec_stop",
      goal,
      projectName: projName,
    }]);
    setPhase("ask_exec_stop");
  }

  async function runExecutor(userGoal, projName) {
    const EXEC_COLOR = "#f97316";
    setRunning(true);

    pushAgent("⚙ Ejecutador", "llama3.1", EXEC_COLOR);

    try {
      const abort = new AbortController();
      abortRef.current = abort;

      const res = await fetch("/api/executor/run-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: userGoal, projectName: projName }),
        signal: abort.signal,
      });

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let commands = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            if (event.type === "token") {
              appendToken(event.token);
            } else if (event.type === "commands_ready") {
              commands = event.commands;
            } else if (event.type === "error") {
              appendToken(`\n\n✗ Error: ${event.message}`);
            }
          } catch {}
        }
      }

      activeAgentId.current = null;
      setActiveAgentIdState(null);

      if (commands.length > 0) {
        setMessages((m) => [...m, {
          id: uid(),
          type: "exec_confirm",
          commands,
          projectName: projName,
          goal: userGoal,
          color: EXEC_COLOR,
        }]);
        setPhase("ask_exec_confirm");
      } else {
        pushInfo("✗ El ejecutador no pudo determinar comandos.");
        pushExecStopPrompt(userGoal, projName);
      }
    } catch (err) {
      activeAgentId.current = null;
      setActiveAgentIdState(null);
      if (err.name !== "AbortError") {
        appendToken(`\n\n✗ ${err.message}`);
      }
      pushExecStopPrompt(userGoal, projName);
    } finally {
      setRunning(false);
    }
  }

  async function handleExecConfirm(msg) {
    const EXEC_COLOR = "#f97316";
    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));

    pushAgent("⚙ Ejecutador · ejecutando", "shell", EXEC_COLOR);

    try {
      const r = await fetch("/api/executor/exec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commands: msg.commands, projectName: msg.projectName }),
      });
      const { results } = await r.json();
      const output = results.map((res) =>
        res.ok
          ? `✓ \`${res.cmd}\`${res.output ? `\n\`\`\`\n${res.output}\n\`\`\`` : ""}`
          : `✗ \`${res.cmd}\`\n\`\`\`\n${res.error}\n\`\`\``
      ).join("\n\n");
      appendToken(output || "Sin output.");
    } catch (err) {
      appendToken(`✗ ${err.message}`);
    } finally {
      activeAgentId.current = null;
      setActiveAgentIdState(null);
    }
    pushExecStopPrompt(msg.goal || "", msg.projectName);
  }

  function handleExecCancel(msg) {
    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
    pushExecStopPrompt(msg.goal || "", msg.projectName);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const text = (phase === "ask_project" || phase === "ask_project_exec") ? projectName : goal;
    const trimmed = text.trim();
    if ((running || phase === "ask_arq_mode") && phase !== "ask_project" && phase !== "ask_project_exec") return;

    if (phase === "idle") {
      if (!trimmed) return;
      pushUser(trimmed);
      setPendingGoal(trimmed);
      setGoal("");

      // Detección de intención de ejecución — desvinculado temporalmente
      // try {
      //   const r = await fetch("/api/intent", { ... });
      //   if (isExecution) { ... }
      // } catch {}

      pushInfo("Nombre de la carpeta del proyecto destino (ej: mi_app)");
      setPhase("ask_project");
      setProjectName("");
    } else if (phase === "ask_project") {
      const projName = trimmed || "project";
      pushUser(projName);
      setProjectName("");
      setPhase("running");
      await runPipeline(pendingGoal, projName, 0, null);
    } else if (phase === "ask_project_exec") {
      const projName = trimmed || "project";
      pushUser(projName);
      setProjectName("");
      setPhase("running");
      await runExecutor(pendingGoal, projName);
    }
  }

  function pushStopPrompt(nextStep) {
    const id = uid();
    setMessages((m) => [...m, {
      id,
      type: "stop_prompt",
      nextStep,
      projectName: currentGoalRef.current.projectName,
    }]);
  }

  function handlePause() {
    abortRef.current?.abort();
    activeAgentId.current = null;
    activeAgentRole.current = null;
    setActiveAgentIdState(null);
    const nextStep = lastCompletedStep.current + 1;
    setRunning(false);
    setPhase("idle");
    if (nextStep < STEP_ORDER.length) {
      currentGoalRef.current = { ...currentGoalRef.current, fromStep: nextStep };
      pushInfo(`⏸ Pausado · paso ${nextStep + 1}/4 · ${STEP_ORDER[nextStep]}`);
      pushStopPrompt(nextStep);
    }
  }

  function handleStop() {
    abortRef.current?.abort();
    activeAgentId.current = null;
    activeAgentRole.current = null;
    setActiveAgentIdState(null);
    arqModeResolve.current = null;
    const nextStep = lastCompletedStep.current + 1;
    setRunning(false);
    setPhase("idle");
    pushInfo("■ Pipeline detenido.");
    if (nextStep < STEP_ORDER.length) {
      currentGoalRef.current = { ...currentGoalRef.current, fromStep: nextStep };
      pushStopPrompt(nextStep);
    } else {
      setPaused(false);
    }
  }

  // Muestra la burbuja de selección de paso y espera elección
  function pushStepSelect(originMsgId) {
    const { goal: g, projectName: p, arqModel: am } = currentGoalRef.current;
    const completedIdx = lastCompletedStep.current;
    setMessages((m) => [
      ...m.map((m2) => m2.id === originMsgId ? { ...m2, resolved: true } : m2),
      {
        id: uid(),
        type: "step_select",
        goal: g,
        projectName: p,
        arqModel: am,
        completedIdx,
        originMsgId,
      },
    ]);
    setPhase("ask_step");
  }

  function handleStepSelectBack(msg) {
    // Eliminar el step_select y restaurar el mensaje origen
    setMessages((m) =>
      m
        .filter((m2) => m2.id !== msg.id)
        .map((m2) => m2.id === msg.originMsgId ? { ...m2, resolved: false } : m2)
    );
    setPhase("ask_step"); // el origen es stop_prompt o resume_prompt, ambos bloquean input igual
    // Determinar la fase correcta según el tipo del mensaje origen
    setMessages((m) => {
      const origin = m.find((m2) => m2.id === msg.originMsgId);
      if (origin?.type === "resume_prompt") setPhase("ask_resume");
      else setPhase("idle");
      return m;
    });
  }

  function handleStepSelect(msg, stepIdx) {
    if (running) return;
    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
    const { goal: g, projectName: p, arqModel: am } = msg;
    pushUser(`↺ Iterar desde paso ${stepIdx + 1}/4 · ${STEP_ORDER[stepIdx]}`);
    currentGoalRef.current = { goal: g, projectName: p, fromStep: stepIdx, arqModel: am };
    setPhase("running");
    runPipeline(g, p, stepIdx, am);
  }

  function handleStopPromptResume(msg) {
    if (running) return;
    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
    const { goal: g, projectName: p, fromStep: s, arqModel: am } = currentGoalRef.current;
    pushUser(`▶ Reanudar desde paso ${s + 1}/4 · ${STEP_ORDER[s]}`);
    runPipeline(g, p, s, am);
  }

  function handleStopPromptIterate(msg) {
    // Mostrar selector de paso para iterar
    pushStepSelect(msg.id);
  }

  function handleStopPromptRestart(msg) {
    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
    setPaused(false);
    pushInfo("Nueva tarea · escribe tu objetivo.");
    setPhase("idle");
  }

  function handleResume() {
    if (running) return;
    const { goal: g, projectName: p, fromStep: s, arqModel: m } = currentGoalRef.current;
    runPipeline(g, p, s ?? 0, m);
  }

  const hasActivePrompt = messages.some(
    (m) => (m.type === "stop_prompt" || m.type === "resume_prompt") && !m.resolved
  );

  const inputValue   = (phase === "ask_project" || phase === "ask_project_exec") ? projectName : goal;
  const setInputValue = (phase === "ask_project" || phase === "ask_project_exec") ? setProjectName : setGoal;
  const placeholder  = phase === "ask_project" || phase === "ask_project_exec"
    ? "Nombre de carpeta (vacío = 'project')..."
    : "Escribe tu objetivo para el pipeline...";

  return (
    <div className="chat">
      <div className="chat-header">
        <span className="chat-title">⬡ ORQUESTADOR</span>
        <span className="chat-sub">Pipeline secuencial · 4 agentes</span>
      </div>

      <div className="messages" ref={messagesRef}>
        {messages.length === 0 && (
          <p className="hint">Escribe un objetivo y los 4 agentes lo procesarán en secuencia.</p>
        )}
        {messages.map((msg) => {
          if (msg.type === "info") return (
            <div key={msg.id} className="msg info">
              <div className="msg-body">{msg.content}</div>
            </div>
          );
          if (msg.type === "user") return (
            <div key={msg.id} className="msg user">
              <span className="msg-who">tú (CEO)</span>
              <div className="msg-body">{msg.content}</div>
            </div>
          );
          if (msg.type === "agent") {
            const isStreaming = activeAgentIdState === msg.id;
            const archMsg = messages.findLast
              ? messages.findLast((m) => m.type === "agent" && m.role === "arquitectura")
              : [...messages].reverse().find((m) => m.type === "agent" && m.role === "arquitectura");
            return (
              <AgentBubble
                key={msg.id}
                label={msg.label}
                model={msg.model}
                color={msg.color}
                content={msg.content}
                isStreaming={isStreaming}
                role={msg.role}
                architectureContent={archMsg?.content ?? ""}
                hasError={msg.hasError ?? false}
                savedFiles={msg.savedFiles ?? []}
              />
            );
          }
          if (msg.type === "stop_prompt" && !msg.resolved) return (
            <div key={msg.id} className="msg agent">
              <span className="msg-who" style={{ color: "#f97316" }}>
                ⬡ Orquestador · pipeline interrumpido
              </span>
              <div className="msg-body arq-select" style={{ borderLeftColor: "#f97316" }}>
                <p className="arq-select-label">
                  El pipeline fue detenido.
                  {msg.nextStep < STEP_ORDER.length && <> Siguiente paso pendiente: <strong>{STEP_ORDER[msg.nextStep]}</strong> ({msg.nextStep + 1}/4)</>}
                  {msg.projectName && <> · proyecto: <strong>{msg.projectName}</strong></>}
                </p>
                <div className="arq-select-options">
                  <button className="arq-option" onClick={() => handleStopPromptResume(msg)}>
                    <span className="arq-option-icon">▶</span>
                    <span className="arq-option-label">Reanudar</span>
                    <span className="arq-option-desc">continuar desde paso {msg.nextStep + 1}/4</span>
                  </button>
                  <button className="arq-option" onClick={() => handleStopPromptIterate(msg)}>
                    <span className="arq-option-icon">↺</span>
                    <span className="arq-option-label">Iterar</span>
                    <span className="arq-option-desc">elegir desde qué paso</span>
                  </button>
                  <button className="arq-option" onClick={() => handleStopPromptRestart(msg)}>
                    <span className="arq-option-icon">✕</span>
                    <span className="arq-option-label">Nueva tarea</span>
                    <span className="arq-option-desc">volver al orquestador</span>
                  </button>
                </div>
              </div>
            </div>
          );
          if (msg.type === "resume_prompt" && !msg.resolved) return (
            <div key={msg.id} className="msg agent">
              <span className="msg-who" style={{ color: "#7c3aed" }}>
                ⬡ Orquestador · tarea pendiente detectada
              </span>
              <div className="msg-body arq-select" style={{ borderLeftColor: "#7c3aed" }}>
                <p className="arq-select-label">
                  Hay una tarea previa en el blackboard.
                  Fases completadas: <strong>{msg.completed.join(", ")}</strong>
                  {msg.projectName && <> · proyecto: <strong>{msg.projectName}</strong></>}
                </p>
                <div className="arq-select-options">
                  {msg.nextStep != null && (
                    <button className="arq-option" onClick={() => handleResumeAccept(msg)}>
                      <span className="arq-option-icon">▶</span>
                      <span className="arq-option-label">Reanudar</span>
                      <span className="arq-option-desc">continuar desde paso {msg.nextStep + 1}/4</span>
                    </button>
                  )}
                  <button className="arq-option" onClick={() => handleResumeAccept({ ...msg, nextStep: null })}>
                    <span className="arq-option-icon">↺</span>
                    <span className="arq-option-label">Iterar</span>
                    <span className="arq-option-desc">elegir desde qué paso</span>
                  </button>
                  <button className="arq-option" onClick={handleResumeDecline}>
                    <span className="arq-option-icon">✕</span>
                    <span className="arq-option-label">Nueva tarea</span>
                    <span className="arq-option-desc">ignorar y empezar de cero</span>
                  </button>
                </div>
              </div>
            </div>
          );
          if (msg.type === "step_select" && !msg.resolved) {
            const STEP_COLORS_MAP = ["#7c3aed", "#0ea5e9", "#22c55e", "#eab308"];
            const STEP_ICONS = ["①", "②", "③", "④"];
            const STEP_NAMES = ["Orquestador", "Arquitecto", "Implementador", "Review"];
            return (
              <div key={msg.id} className="msg agent">
                <span className="msg-who" style={{ color: "#f97316" }}>
                  ⬡ Orquestador · elige desde dónde iterar
                </span>
                <div className="msg-body arq-select" style={{ borderLeftColor: "#f97316" }}>
                  <p className="arq-select-label">
                    ¿Desde qué paso quieres reanudar el pipeline?
                    {msg.projectName && <> · proyecto: <strong>{msg.projectName}</strong></>}
                  </p>
                  <div className="arq-select-options step-select-options">
                    {STEP_ORDER.map((role, idx) => {
                      const done = idx <= msg.completedIdx;
                      return (
                        <button
                          key={role}
                          className={`arq-option step-option${done ? " step-done" : ""}`}
                          onClick={() => handleStepSelect(msg, idx)}
                          style={{ borderColor: done ? STEP_COLORS_MAP[idx] : undefined }}
                        >
                          <span className="arq-option-icon" style={{ color: STEP_COLORS_MAP[idx] }}>{STEP_ICONS[idx]}</span>
                          <span className="arq-option-label">{STEP_NAMES[idx]}</span>
                          <span className="arq-option-desc">{done ? "✓ completado" : "pendiente"}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button className="step-back-btn" onClick={() => handleStepSelectBack(msg)}>
                    ← volver
                  </button>
                </div>
              </div>
            );
          }
          if (msg.type === "arq_select" && !msg.resolved) return (
            <div key={msg.id} className="msg agent">
              <span className="msg-who" style={{ color: "#0ea5e9" }}>
                2/4 Arquitecto · elige modo de razonamiento
              </span>
              <div className="msg-body arq-select" style={{ borderLeftColor: "#0ea5e9" }}>
                <p className="arq-select-label">¿Qué tipo de razonamiento necesita este proyecto?</p>
                <div className="arq-select-options">
                  {ARQ_MODES.map((mode) => (
                    <button
                      key={mode.id}
                      className="arq-option"
                      onClick={() => handleArqSelect(mode)}
                    >
                      <span className="arq-option-icon">{mode.icon}</span>
                      <span className="arq-option-label">{mode.label}</span>
                      <span className="arq-option-desc">{mode.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
          if (msg.type === "run_error" && !msg.resolved) return (
            <div key={msg.id} className="msg agent">
              <span className="msg-who" style={{ color: "#ef4444" }}>
                ⚠ Preview · error al levantar {msg.project}
              </span>
              <div className="msg-body arq-select" style={{ borderLeftColor: "#ef4444" }}>
                <p className="arq-select-label" style={{ fontFamily: "monospace", fontSize: "11px", color: "#fca5a5" }}>
                  {msg.error}
                </p>
                <p className="arq-select-label">¿Enviar este error al Orquestador?</p>
                <div className="arq-select-options">
                  <button className="arq-option" onClick={() => {
                    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
                    // Resolver también cualquier burbuja de tarea pendiente activa
                    setMessages((m) => m.map((m2) => m2.type === "resume_prompt" ? { ...m2, resolved: true } : m2));
                    const errorGoal = `El proyecto '${msg.project}' falló al levantarse con el siguiente error:\n\n${msg.error}\n\nAnaliza el error y corrígelo.`;
                    const projName = msg.project || "project";
                    pushUser(`Corregir error en '${projName}'`);
                    setPhase("running");
                    runPipeline(errorGoal, projName, 0, null);
                  }}>
                    <span className="arq-option-icon">↵</span>
                    <span className="arq-option-label">Enviar al Orquestador</span>
                    <span className="arq-option-desc">iniciar pipeline de corrección</span>
                  </button>
                  <button className="arq-option" onClick={() => {
                    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
                  }}>
                    <span className="arq-option-icon">✕</span>
                    <span className="arq-option-label">Ignorar</span>
                    <span className="arq-option-desc">descartar el error</span>
                  </button>
                </div>
              </div>
            </div>
          );
          if (msg.type === "exec_stop" && !msg.resolved) return (
            <div key={msg.id} className="msg agent">
              <span className="msg-who" style={{ color: "#f97316" }}>
                ⚙ Ejecutador · detenido
              </span>
              <div className="msg-body arq-select" style={{ borderLeftColor: "#f97316" }}>
                <p className="arq-select-label">¿Qué hacemos ahora?</p>
                <div className="arq-select-options">
                  <button className="arq-option" onClick={() => {
                    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
                    pushInfo("Nombre de la carpeta del proyecto (ej: eduardo)");
                    setPendingGoal(msg.goal || "");
                    setPhase("ask_project_exec");
                    setProjectName("");
                  }}>
                    <span className="arq-option-icon">↺</span>
                    <span className="arq-option-label">Iterar</span>
                    <span className="arq-option-desc">reintentar con el ejecutador</span>
                  </button>
                  <button className="arq-option" onClick={() => {
                    setMessages((m) => m.map((m2) => m2.id === msg.id ? { ...m2, resolved: true } : m2));
                    pushInfo("Nueva tarea · escribe tu objetivo.");
                    setPhase("idle");
                  }}>
                    <span className="arq-option-icon">✕</span>
                    <span className="arq-option-label">Nueva tarea</span>
                    <span className="arq-option-desc">volver al inicio</span>
                  </button>
                </div>
              </div>
            </div>
          );
          if (msg.type === "exec_confirm" && !msg.resolved) return (
            <div key={msg.id} className="msg agent">
              <span className="msg-who" style={{ color: msg.color || "#f97316" }}>
                ⚙ Ejecutador · comandos listos
              </span>
              <div className="msg-body arq-select" style={{ borderLeftColor: msg.color || "#f97316" }}>
                <p className="arq-select-label">
                  Se ejecutarán los siguientes comandos en <strong>{msg.projectName}</strong>:
                </p>
                <pre style={{ fontSize: "11px", color: "#e2e8f0", margin: "6px 0", lineHeight: 1.6 }}>
                  {msg.commands.join("\n")}
                </pre>
                <div className="arq-select-options">
                  <button className="arq-option" onClick={() => handleExecConfirm(msg)}>
                    <span className="arq-option-icon">▶</span>
                    <span className="arq-option-label">Ejecutar</span>
                    <span className="arq-option-desc">correr los comandos</span>
                  </button>
                  <button className="arq-option" onClick={() => handleExecCancel(msg)}>
                    <span className="arq-option-icon">✕</span>
                    <span className="arq-option-label">Cancelar</span>
                    <span className="arq-option-desc">no ejecutar nada</span>
                  </button>
                </div>
              </div>
            </div>
          );
          return null;
        })}
        <div ref={bottomRef} />
      </div>

      <form className="input-row" onSubmit={handleSubmit}>
        <textarea
          className="input"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(e); }
          }}
          placeholder={placeholder}
          rows={2}
          disabled={running || phase === "ask_arq_mode" || phase === "ask_resume" || phase === "ask_step" || phase === "ask_exec_confirm" || phase === "ask_exec_stop"}
        />
        <div className="btn-group">
          {running && <>
            <button type="button" className="btn pause" onClick={handlePause} title="Pausar">⏸</button>
            <button type="button" className="btn stop"  onClick={handleStop}  title="Detener">■</button>
          </>}
          {!running && paused && (
            <button type="button" className="btn resume" onClick={handleResume} title="Continuar">▶</button>
          )}
          {!running && phase !== "ask_arq_mode" && phase !== "ask_resume" && phase !== "ask_step" && phase !== "ask_exec_confirm" && phase !== "ask_exec_stop" && (
            <button className="btn send" type="submit">↵</button>
          )}
        </div>
      </form>
    </div>
  );
}
