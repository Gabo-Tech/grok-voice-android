import { useCallback, useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { api, errorText, type HandoffDraft, type Level, type LogLine, type Phase, type SpendCue, type TranscriptEvent, type UsageStatus } from "@/lib/api";

export interface TranscriptRow {
  id: string;
  role: "user" | "assistant";
  text: string;
  isFinal: boolean;
}

const MAX_ROWS = 40;
const MAX_LOGS = 300;

function previewTalk(): { rows: TranscriptRow[]; error: string | null } {
  if (typeof window === "undefined" || isTauri()) return { rows: [], error: null };
  const params = new URLSearchParams(window.location.search);
  const error =
    params.get("voiceError") === "mic"
      ? "Microphone permission is required for voice. Enable it in Android Settings → Apps → Grok Voice."
      : null;
  const rows =
    params.get("clear") === "1"
      ? [
          { id: "preview-user", role: "user" as const, text: "What is on today?", isFinal: true },
          { id: "preview-grok", role: "assistant" as const, text: "Dentist at 9:30.", isFinal: true },
        ]
      : [];
  return { rows, error };
}

export function useVoice() {
  const preview = previewTalk();
  const [phase, setPhase] = useState<Phase>("idle");
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [rows, setRows] = useState<TranscriptRow[]>(preview.rows);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [lastError, setLastError] = useState<string | null>(preview.error);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState("");
  const [spend, setSpend] = useState<string | null>(null);
  const [provider, setProvider] = useState("");
  const [handoff, setHandoff] = useState<HandoffDraft | null>(null);
  const [usage, setUsage] = useState<UsageStatus | null>(null);
  const levelRef = useRef<Level>({ mic: 0, out: 0 });
  const [level, setLevel] = useState<Level>({ mic: 0, out: 0 });
  const raf = useRef<number | null>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const unsubs: Array<() => void> = [];
    const sub = async <T>(event: string, cb: (payload: T) => void) => {
      const un = await listen<T>(event, (e) => cb(e.payload));
      if (disposed) un();
      else unsubs.push(un);
    };

    void api.recentMemory().then((turns) => {
      if (disposed) return;
      setRows((current) => {
        if (current.length > 0) return current;
        return turns.slice(-MAX_ROWS).map((turn) => ({
          id: `mem-${turn.atMs}`,
          role: turn.role === "assistant" ? "assistant" : "user",
          text: turn.text,
          isFinal: true,
        }));
      });
    });

    void sub<Phase>("voice://phase", setPhase);
    void sub<string>("voice://provider", setProvider);
    void sub<boolean>("voice://wake_enabled", setWakeEnabled);
    void sub<Level>("voice://level", (l) => {
      levelRef.current = l;
      if (raf.current == null) {
        raf.current = requestAnimationFrame(() => {
          raf.current = null;
          setLevel(levelRef.current);
        });
      }
    });
    void sub<LogLine>("voice://log", (line) => {
      setLogs((prev) => {
        const next = prev.length >= MAX_LOGS ? prev.slice(prev.length - MAX_LOGS + 1) : prev.slice();
        next.push(line);
        return next;
      });
      if (line.level === "error") setLastError(line.msg);
    });
    void sub<string>("voice://busy", setBusy);
    void sub<SpendCue>("voice://spend", (cue) => setSpend(cue.message));
    void sub<HandoffDraft | null>("voice://handoff", (draft) => setHandoff(draft && draft.id ? draft : null));
    void sub<TranscriptEvent>("voice://transcript", (t) => {
      setRows((prev) => {
        const idx = prev.findIndex((r) => r.id === t.id && r.role === t.role);
        const next = prev.slice();
        if (idx === -1) {
          next.push({ id: t.id, role: t.role, text: t.text ?? t.delta ?? "", isFinal: t.isFinal });
        } else {
          const row = next[idx];
          next[idx] = {
            ...row,
            text: t.text != null ? t.text : row.text + (t.delta ?? ""),
            isFinal: t.isFinal || row.isFinal,
          };
        }
        return next.slice(-MAX_ROWS);
      });
    });

    void api.debugSnapshot().then((d) => {
      if (disposed) return;
      setPhase(d.phase);
      setWakeEnabled((on) => d.wakeEnabled || on);
      setProvider(d.provider ?? "");
    });
    void api.getSettings().then((settings) => {
      if (!disposed && settings.listenArmed) setWakeEnabled(true);
    });
    void api.debugLogs().then((l) => !disposed && setLogs(l));

    return () => {
      disposed = true;
      unsubs.forEach((u) => u());
      if (raf.current != null) cancelAnimationFrame(raf.current);
    };
  }, []);

  const toggleWake = useCallback(async (enabled: boolean) => {
    setLastError(null);
    try {
      setWakeEnabled(await api.setWakeEnabled(enabled));
    } catch (e) {
      setLastError(errorText(e));
      setWakeEnabled(false);
    }
  }, []);

  const sendText = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sendingRef.current) return false;
    sendingRef.current = true;
    setLastError(null);
    setSending(true);
    try {
      const reply = await api.askText(trimmed);
      if (reply.error) setLastError(reply.error);
      return reply.accepted;
    } catch (e) {
      setLastError(errorText(e));
      return false;
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    const live = ["connecting", "listening", "thinking", "speaking"].includes(phase);
    if (!live) return;
    let stop = false;
    const pull = () => {
      void api.usageStatus().then((next) => {
        if (!stop) setUsage(next);
      });
    };
    pull();
    const id = window.setInterval(pull, 1000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [phase]);

  const toggleSession = useCallback(async () => {
    setLastError(null);
    try {
      if (["connecting", "listening", "thinking", "speaking"].includes(phase)) {
        await api.endSession();
      } else {
        await api.startSession();
      }
    } catch (e) {
      setLastError(errorText(e));
    }
  }, [phase]);

  return {
    phase,
    provider,
    wakeEnabled,
    rows,
    logs,
    level,
    lastError,
    sending,
    busy,
    spend,
    handoff,
    usage,
    confirmHandoff: () => {
      setHandoff(null);
      if (isTauri()) void api.confirmHandoff().catch((e) => setLastError(String(e)));
    },
    dismissHandoff: () => {
      setHandoff(null);
      if (isTauri()) void api.dismissHandoff();
    },
    dismissSpend: () => setSpend(null),
    dismissError: () => setLastError(null),
    sendText,
    clearTranscript: () => {
      setRows([]);
      if (isTauri()) void api.clearMemory();
    },
    clearLogs: () => setLogs([]),
    toggleWake,
    toggleSession,
  };
}

export type VoiceState = ReturnType<typeof useVoice>;
