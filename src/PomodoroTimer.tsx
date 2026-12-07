import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { usePomodoroSettings } from "./pomodoro";
import { playAlert, primeAudio } from "./sounds";

type Phase = "focus" | "short-break" | "long-break";

interface Props {
  active: boolean;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onOpenSettings: () => void;
}

export function PomodoroTimer({ active, focusMode, onToggleFocusMode, onOpenSettings }: Props) {
  const settings = usePomodoroSettings();
  const [phase, setPhase] = useState<Phase>("focus");
  const [session, setSession] = useState(1);
  const [remainingMs, setRemainingMs] = useState(settings.focusMinutes * 60_000);
  const [endAt, setEndAt] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const phaseDuration = (next: Phase) => (next === "focus" ? settings.focusMinutes
    : next === "short-break" ? settings.shortBreakMinutes : settings.longBreakMinutes) * 60_000;
  const sessionsBeforeLong = settings.sessionsBeforeLongBreak;

  useEffect(() => {
    if (!active || endAt === null) return;
    const tick = () => {
      const remaining = endAt - Date.now();
      if (remaining > 0) {
        setRemainingMs(remaining);
        return;
      }

      setRemainingMs(0);
      void playAlert(settings.soundId, settings.volume);
      let nextPhase: Phase;
      let nextSession = session;
      if (phase === "focus") {
        nextSession = session + 1;
        nextPhase = session === sessionsBeforeLong ? "long-break" : "short-break";
        setAnnouncement(nextPhase === "long-break"
          ? "Focus session complete. Start your long break when you're ready."
          : "Focus session complete. Start your short break when you're ready.");
      } else {
        nextPhase = "focus";
        nextSession = phase === "long-break" ? 1 : session;
        setAnnouncement("Break complete. Start your next focus session when you're ready.");
      }
      setPhase(nextPhase);
      setSession(nextSession);
      setStarted(settings.autoStartNext);
      if (settings.autoStartNext) {
        setEndAt(Date.now() + phaseDuration(nextPhase));
        setRemainingMs(phaseDuration(nextPhase));
      } else {
        setEndAt(null);
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [active, endAt, phase, session, settings, sessionsBeforeLong]);

  // A fresh phase picks up changed lengths immediately; a paused mid-phase timer keeps its spot.
  useEffect(() => {
    if (endAt === null && !started) setRemainingMs(phaseDuration(phase));
  }, [settings.focusMinutes, settings.shortBreakMinutes, settings.longBreakMinutes, phase, endAt, started]);

  const minutes = Math.floor(remainingMs / 60_000);
  const seconds = Math.floor((remainingMs % 60_000) / 1000);
  const time = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  const breakCount = Math.max(1, sessionsBeforeLong - 1);
  const breakNumber = phase === "short-break" ? Math.min(breakCount, Math.max(1, session - 1)) : breakCount;
  const cycleLabel = phase === "focus"
    ? `Session ${Math.min(session, sessionsBeforeLong)}/${sessionsBeforeLong}`
    : `Break ${breakNumber}/${breakCount}`;
  const cycleShort = phase === "focus"
    ? `${Math.min(session, sessionsBeforeLong)}/${sessionsBeforeLong}`
    : `${breakNumber}/${breakCount}`;
  const phaseLabel = phase === "focus" ? `Focus session ${session} of ${sessionsBeforeLong}`
    : phase === "short-break" ? `Short break ${breakNumber} of ${breakCount}`
      : `Long break ${breakCount} of ${breakCount}`;

  const startOrPause = () => {
    setAnnouncement("");
    primeAudio();
    if (endAt !== null) {
      setRemainingMs(Math.max(0, endAt - Date.now()));
      setEndAt(null);
    } else {
      setStarted(true);
      setEndAt(Date.now() + remainingMs);
    }
  };

  const reset = () => {
    setEndAt(null);
    setStarted(false);
    setRemainingMs(phaseDuration(phase));
    setAnnouncement("");
  };

  return (
    <div className="pomodoro" role="group" aria-label="Pomodoro timer" title={phaseLabel}>
      <button type="button" className="pomodoro-readout" onClick={onOpenSettings}
        aria-label="Open Pomodoro settings" title="Open Pomodoro settings">
        <span className="pomodoro-time" role="timer" aria-label={`${minutes} minutes ${seconds} seconds remaining`}>
          {time}
        </span>
        <span className="pomodoro-cycle">
          <span className="cycle-full">{cycleLabel}</span>
          <span className="cycle-short">{cycleShort}</span>
        </span>
      </button>
      <button className="pomodoro-control" onClick={startOrPause}
        aria-label={endAt === null ? "Start timer" : "Pause timer"} title={endAt === null ? "Start timer" : "Pause timer"}>
        <Icon name={endAt === null ? "play" : "pause"} size={16} />
      </button>
      <button className="pomodoro-control pomodoro-reset" onClick={reset} aria-label="Reset timer" title="Reset timer">
        <Icon name="rotate" size={15} />
      </button>
      <button className={`pomodoro-focus${focusMode ? " is-active" : ""}`} onClick={onToggleFocusMode}
        aria-pressed={focusMode} aria-label={focusMode ? "Switch to reading mode" : "Switch to focus mode"}
        title={focusMode ? "Switch to reading mode" : "Switch to focus mode"}>
        <Icon name={focusMode ? "book" : "expand"} size={15} />
      </button>
      <span className="pomodoro-announcement" role="status" aria-live="polite">{announcement}</span>
    </div>
  );
}
