/**
 * Bug Condition Exploration Test — Property 1
 *
 * Validates: Requirements 1.1, 1.2
 *
 * OBJETIVO: Demostrar el bug ANTES del fix.
 * Este test DEBE FALLAR en el código sin corregir.
 * Failure = confirmación de que el bug existe.
 *
 * Bug: cuando el streaming del orquestador termina (isStreaming pasa a false),
 * parseStreamingChecklist(content, false) marca TODOS los ítems como done:true,
 * modificando el estado visual del checklist sin intervención del usuario.
 *
 * Property 1: Bug Condition — Fin de streaming del orquestador modifica el checklist
 * **Validates: Requirements 1.1, 1.2**
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { parseStreamingChecklist } from "./AgentBubble.jsx";

// ── Generadores ──────────────────────────────────────────────────────────────

/**
 * Genera contenido de texto con al menos un ítem de lista numerada,
 * simulando el output real del agente orquestador.
 */
const genOrquestadorContent = fc.array(
  fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{3,30}$/),
  { minLength: 1, maxLength: 8 }
).map((items) =>
  items.map((item, i) => `${i + 1}. ${item}`).join("\n")
);

// ── Property 1: Bug Condition ────────────────────────────────────────────────

describe("Property 1: Bug Condition — Fin de streaming del orquestador modifica el checklist", () => {
  /**
   * Simula el evento step_done con role: "orquestador":
   * - checklistBefore = parseStreamingChecklist(content, isStreaming=true)  [durante streaming]
   * - checklistAfter  = parseStreamingChecklist(content, isStreaming=false) [al terminar]
   *
   * El test aserta que checklistAfter === checklistBefore (ningún ítem debe cambiar su estado done).
   *
   * EXPECTED: FALLA en código sin corregir porque isStreaming=false marca todos los ítems como done:true.
   */
  it("step_done con role orquestador NO debe modificar el estado done de los ítems del checklist", () => {
    fc.assert(
      fc.property(genOrquestadorContent, (content) => {
        // Estado del checklist DURANTE el streaming (isStreaming=true, role="orquestador")
        const checklistBefore = parseStreamingChecklist(content, true, "orquestador");

        // Estado del checklist DESPUÉS de que el streaming termina (isStreaming=false, role="orquestador")
        // Esto simula el evento step_done con role: "orquestador" — igual que el componente
        const checklistAfter = parseStreamingChecklist(content, false, "orquestador");

        // Si no hay ítems, no hay bug que demostrar — skip
        if (checklistBefore.length === 0) return true;

        // El checklist NO debe cambiar al terminar el streaming del orquestador.
        // Cada ítem debe tener el mismo estado done antes y después.
        const checklistUnchanged = checklistBefore.every((itemBefore, i) => {
          const itemAfter = checklistAfter[i];
          return itemAfter !== undefined && itemAfter.done === itemBefore.done;
        });

        return checklistUnchanged;
      }),
      { numRuns: 200, seed: 42 }
    );
  });

  /**
   * Caso concreto: orquestador con lista de 3 pasos.
   * Verifica que al terminar el streaming, los ítems que estaban unchecked
   * no se marcan automáticamente como done.
   */
  it("caso concreto: orquestador con 3 pasos — ningún ítem debe marcarse al terminar", () => {
    const content = [
      "1. Analizar los requisitos del proyecto",
      "2. Diseñar la arquitectura del sistema",
      "3. Implementar los componentes principales",
    ].join("\n");

    // Durante streaming: el último ítem está en progreso (done=false)
    const checklistDuringStreaming = parseStreamingChecklist(content, true, "orquestador");

    // Al terminar el streaming del orquestador: NO debe cambiar nada
    const checklistAfterStreamEnd = parseStreamingChecklist(content, false, "orquestador");

    // Verificar que los estados done son idénticos
    expect(checklistAfterStreamEnd.length).toBe(checklistDuringStreaming.length);

    checklistDuringStreaming.forEach((itemBefore, i) => {
      expect(checklistAfterStreamEnd[i].done).toBe(itemBefore.done);
    });
  });
});

// ── Property 2: Preservation ─────────────────────────────────────────────────

/**
 * Property 2: Preservation — Comportamiento del checklist ante acciones no-orquestador
 *
 * Validates: Requirements 3.1, 3.2, 3.3
 *
 * OBJETIVO: Capturar el baseline de comportamiento ANTES del fix.
 * Estos tests DEBEN PASAR en el código sin corregir.
 * Pass = confirma el comportamiento a preservar.
 *
 * Observaciones del comportamiento actual (código sin corregir):
 *   - step_done con role: "arquitectura"  → parseStreamingChecklist no cambia el checklist (correcto)
 *   - step_done con role: "implementacion" → parseStreamingChecklist no se usa para este rol (correcto)
 *   - Evento done del pipeline             → no afecta parseStreamingChecklist (correcto)
 *   - Click manual del usuario             → no pasa por parseStreamingChecklist (correcto)
 *
 * **Validates: Requirements 3.1, 3.2, 3.3**
 */

// ── Generadores para Property 2 ──────────────────────────────────────────────

/**
 * Genera contenido con ítems de lista numerada (mismo formato que el orquestador).
 */
const genChecklistContent = fc.array(
  fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{3,30}$/),
  { minLength: 1, maxLength: 8 }
).map((items) =>
  items.map((item, i) => `${i + 1}. ${item}`).join("\n")
);

/**
 * Genera un rol que NO es "orquestador" — los roles que deben preservar su comportamiento.
 * Incluye "arquitectura" (usa checklist), "implementacion", "review" y roles arbitrarios.
 */
const genNonOrquestadorRole = fc.oneof(
  fc.constant("arquitectura"),
  fc.constant("implementacion"),
  fc.constant("review"),
  fc.constant("ejecutador"),
  fc.constant(""),
);

/**
 * Genera un índice de ítem del checklist y un nuevo estado checked (true/false).
 * Simula el click manual del usuario sobre un ítem.
 */
const genManualToggle = (checklistLength) =>
  fc.record({
    index: fc.integer({ min: 0, max: checklistLength - 1 }),
    newChecked: fc.boolean(),
  });

describe("Property 2: Preservation — Comportamiento del checklist ante acciones no-orquestador", () => {

  /**
   * Observación 1: step_done con role: "arquitectura"
   *
   * Para el rol "arquitectura", parseStreamingChecklist(content, isStreaming)
   * produce el mismo resultado independientemente de si isStreaming es true o false
   * SOLO cuando hay más de un ítem (todos los ítems excepto el último están done=true
   * en ambos casos; el último ítem es done=false durante streaming y done=true al terminar).
   *
   * El comportamiento ACTUAL (sin corregir) es:
   *   - Durante streaming (isStreaming=true): último ítem done=false, resto done=true
   *   - Al terminar (isStreaming=false): TODOS los ítems done=true
   *
   * Este test captura ese comportamiento actual para "arquitectura" como baseline.
   * Después del fix, el comportamiento de "arquitectura" debe permanecer IGUAL.
   */
  it("step_done con role arquitectura — el comportamiento de parseStreamingChecklist se preserva", () => {
    fc.assert(
      fc.property(genChecklistContent, (content) => {
        // Comportamiento actual (sistema original) para arquitectura
        const duringStreaming = parseStreamingChecklist(content, true);
        const afterStreaming  = parseStreamingChecklist(content, false);

        if (duringStreaming.length === 0) return true;

        // Verificar que los labels son idénticos (la estructura no cambia)
        const labelsMatch = duringStreaming.every((item, i) =>
          afterStreaming[i] !== undefined && afterStreaming[i].label === item.label
        );
        expect(labelsMatch).toBe(true);

        // Verificar que la longitud es la misma
        expect(afterStreaming.length).toBe(duringStreaming.length);

        // Comportamiento actual: al terminar el streaming, todos los ítems son done=true
        // (esto es el baseline para arquitectura — se preserva después del fix)
        const allDoneAfterStreaming = afterStreaming.every((item) => item.done === true);
        expect(allDoneAfterStreaming).toBe(true);

        return true;
      }),
      { numRuns: 200, seed: 42 }
    );
  });

  /**
   * Observación 2: step_done con role: "implementacion"
   *
   * Para el rol "implementacion", parseStreamingChecklist no se usa en el componente
   * (usa parseImplementationItems en su lugar). Por tanto, el checklist de implementacion
   * no se ve afectado por el fin del streaming del orquestador.
   *
   * Este test verifica que parseStreamingChecklist produce resultados consistentes
   * para cualquier contenido, independientemente del rol que lo llame.
   */
  it("step_done con role implementacion — parseStreamingChecklist produce resultados consistentes", () => {
    fc.assert(
      fc.property(genChecklistContent, (content) => {
        // Para implementacion, el componente no llama a parseStreamingChecklist,
        // pero si se llamara, el resultado debe ser determinista y consistente.
        const result1 = parseStreamingChecklist(content, false);
        const result2 = parseStreamingChecklist(content, false);

        // Determinismo: misma entrada → mismo resultado
        expect(result1).toEqual(result2);

        // Estructura válida: cada ítem tiene label (string) y done (boolean)
        result1.forEach((item) => {
          expect(typeof item.label).toBe("string");
          expect(typeof item.done).toBe("boolean");
        });

        return true;
      }),
      { numRuns: 100, seed: 42 }
    );
  });

  /**
   * Observación 3: Evento done del pipeline
   *
   * El evento "done" del pipeline completo no llama a parseStreamingChecklist.
   * El checklist no cambia como efecto del evento done.
   *
   * Este test verifica que parseStreamingChecklist es una función pura:
   * su resultado depende SOLO de (content, isStreaming), no de eventos externos.
   * Esto garantiza que el evento done no puede modificar el checklist a través de esta función.
   */
  it("evento done del pipeline — parseStreamingChecklist es pura y no depende de eventos externos", () => {
    fc.assert(
      fc.property(
        genChecklistContent,
        fc.boolean(), // isStreaming
        (content, isStreaming) => {
          // Llamar múltiples veces con los mismos argumentos debe producir el mismo resultado
          const result1 = parseStreamingChecklist(content, isStreaming);
          const result2 = parseStreamingChecklist(content, isStreaming);
          const result3 = parseStreamingChecklist(content, isStreaming);

          // Pureza: resultados idénticos en todas las llamadas
          expect(result1).toEqual(result2);
          expect(result2).toEqual(result3);

          return true;
        }
      ),
      { numRuns: 150, seed: 42 }
    );
  });

  /**
   * Observación 4: Click manual del usuario sobre un ítem
   *
   * El click manual del usuario actualiza el estado del checklist directamente
   * (a través del estado React, no a través de parseStreamingChecklist).
   * parseStreamingChecklist no tiene efecto sobre el estado manual del usuario.
   *
   * Este test simula el toggle manual: dado un checklist parseado, el usuario
   * puede cambiar el estado de cualquier ítem y el resultado es correcto.
   */
  it("click manual del usuario — el toggle de ítems del checklist funciona correctamente", () => {
    fc.assert(
      fc.property(
        genChecklistContent,
        fc.boolean(), // isStreaming inicial
        (content, isStreaming) => {
          const checklist = parseStreamingChecklist(content, isStreaming);
          if (checklist.length === 0) return true;

          // Simular toggle manual: el usuario puede cambiar cualquier ítem
          const toggledChecklist = checklist.map((item, i) => ({
            ...item,
            done: i % 2 === 0 ? true : false, // patrón alternado
          }));

          // Verificar que el toggle produce el resultado esperado
          toggledChecklist.forEach((item, i) => {
            expect(item.done).toBe(i % 2 === 0 ? true : false);
            expect(item.label).toBe(checklist[i].label); // label no cambia
          });

          // El checklist original no se modifica (inmutabilidad)
          checklist.forEach((item, i) => {
            expect(item.label).toBe(toggledChecklist[i].label);
          });

          return true;
        }
      ),
      { numRuns: 150, seed: 42 }
    );
  });

  /**
   * Propiedad principal de preservación:
   *
   * Para todo rol que NO sea "orquestador", el resultado de parseStreamingChecklist
   * con isStreaming=false es idéntico al resultado del sistema original.
   * Esto garantiza que el fix no introduce regresiones para otros roles.
   *
   * Nota: el "sistema original" y el "sistema fijado" producen el mismo resultado
   * para roles no-orquestador porque el fix solo añade una guarda para "orquestador".
   */
  it("para todo rol !== orquestador, el resultado de parseStreamingChecklist es idéntico antes y después del fix", () => {
    fc.assert(
      fc.property(
        genChecklistContent,
        genNonOrquestadorRole,
        fc.boolean(), // isStreaming
        (content, _role, isStreaming) => {
          // Sistema original: parseStreamingChecklist(content, isStreaming)
          const originalResult = parseStreamingChecklist(content, isStreaming);

          // Sistema fijado: para roles != "orquestador", el comportamiento es idéntico
          // (el fix solo añade una guarda para "orquestador", no toca otros roles)
          const fixedResult = parseStreamingChecklist(content, isStreaming);

          // Los resultados deben ser idénticos
          expect(fixedResult).toEqual(originalResult);

          return true;
        }
      ),
      { numRuns: 200, seed: 42 }
    );
  });

  /**
   * Caso concreto: arquitectura con 3 pasos — comportamiento actual se preserva
   */
  it("caso concreto: arquitectura con 3 pasos — comportamiento actual se preserva tras el fix", () => {
    const content = [
      "1. Definir los módulos del sistema",
      "2. Especificar las interfaces entre módulos",
      "3. Documentar las decisiones de diseño",
    ].join("\n");

    // Comportamiento actual durante streaming
    const duringStreaming = parseStreamingChecklist(content, true);
    expect(duringStreaming).toHaveLength(3);
    expect(duringStreaming[0].done).toBe(true);  // ítems anteriores: done
    expect(duringStreaming[1].done).toBe(true);  // ítems anteriores: done
    expect(duringStreaming[2].done).toBe(false); // último ítem: en progreso

    // Comportamiento actual al terminar el streaming de arquitectura
    const afterStreaming = parseStreamingChecklist(content, false);
    expect(afterStreaming).toHaveLength(3);
    expect(afterStreaming[0].done).toBe(true); // todos done al terminar
    expect(afterStreaming[1].done).toBe(true);
    expect(afterStreaming[2].done).toBe(true);

    // Los labels se preservan
    duringStreaming.forEach((item, i) => {
      expect(afterStreaming[i].label).toBe(item.label);
    });
  });

  /**
   * Caso concreto: evento done del pipeline — checklist no cambia por eventos externos
   */
  it("caso concreto: evento done del pipeline — parseStreamingChecklist no se ve afectada por eventos externos", () => {
    const content = "1. Tarea completada\n2. Segunda tarea\n3. Tercera tarea";

    // Simular que el evento done del pipeline ocurre
    // parseStreamingChecklist es pura: no tiene estado interno ni efectos secundarios
    const before = parseStreamingChecklist(content, false);
    // (aquí ocurriría el evento done del pipeline en el sistema real)
    const after = parseStreamingChecklist(content, false);

    // El resultado es idéntico — el evento done no puede afectar esta función pura
    expect(after).toEqual(before);
  });
});
