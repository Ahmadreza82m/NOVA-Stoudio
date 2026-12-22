import type { LogicExecutionSession } from "@nova/project-core";

export interface DebuggerControlState {
  stepDisabled: boolean;
  continueDisabled: boolean;
  /** Status line shown next to the debugger buttons. */
  label: string;
}

/**
 * Rules for the Logic Studio debugger buttons.
 *
 * A freshly created session reports `status: "stopped"` because nothing has
 * executed yet — the same value a run that never matched an event returns. The
 * UI must not treat "nothing executed yet" as "the run is over", otherwise Step
 * and Continue are disabled before the designer can ever press them.
 */
export function debuggerControlState(session: LogicExecutionSession): DebuggerControlState {
  const finished = session.stepBudget > 0 &&
    (session.result.status === "completed" || session.result.status === "stopped");
  const exhausted = session.stepBudget >= session.maxSteps;
  return {
    stepDisabled: session.paused || finished || exhausted,
    continueDisabled: finished || exhausted,
    label: session.paused
      ? "Paused at breakpoint"
      : session.stepBudget === 0
        ? "Ready · no nodes executed"
        : session.result.status === "completed"
          ? "Execution completed"
          // `stopped` with a spent budget means the run really ended (for
          // example no event node matched) — not that it is still in progress.
          : session.result.status === "stopped"
            ? "Execution stopped"
            : session.stepBudget >= session.maxSteps
              ? "Execution limit reached · Reset to run again"
              : "Step-by-step session"
  };
}
