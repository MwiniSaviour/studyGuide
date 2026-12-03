import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { DEFAULT_POMODORO_SETTINGS, savePomodoroSettings, usePomodoroSettings, type PomodoroSettings } from "./pomodoro";
import { addSong, BUILT_IN_SOUNDS, listSongs, playAlert, primeAudio, removeSong, type SavedSong } from "./sounds";

function NumberRow({ label, hint, value, min, max, onChange }: {
  label: string; hint: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  return (
    <div className="settings-row">
      <div className="settings-label"><span>{label}</span><small>{hint}</small></div>
      <div className="settings-control">
        <input className="settings-number" type="number" min={min} max={max} step={1} aria-label={label} value={value}
          onChange={event => {
            const next = Number(event.target.value);
            if (Number.isFinite(next) && event.target.value !== "") onChange(next);
          }} />
        <span className="settings-unit">min</span>
      </div>
    </div>
  );
}

export function PomodoroSettingsSection() {
  const settings = usePomodoroSettings();
  const [songs, setSongs] = useState<SavedSong[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void listSongs().then(list => { if (active) setSongs(list); });
    return () => { active = false; };
  }, []);

  const update = (change: Partial<PomodoroSettings>) => {
    try { setError(""); savePomodoroSettings(change); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn't save the pomodoro settings."); }
  };

  const refresh = async () => setSongs(await listSongs());

  return (
    <section className="settings-section">
      <h3>Pomodoro timer</h3>
      <p className="settings-hint">Set the lengths of your study sessions and breaks. Changes apply to the timer right away.</p>
      <NumberRow label="Focus session" hint="Time spent studying before a break." value={settings.focusMinutes} min={1} max={180}
        onChange={value => update({ focusMinutes: value })} />
      <NumberRow label="Short break" hint="Break after each focus session." value={settings.shortBreakMinutes} min={1} max={60}
        onChange={value => update({ shortBreakMinutes: value })} />
      <NumberRow label="Long break" hint="Break after the last session in a round." value={settings.longBreakMinutes} min={1} max={90}
        onChange={value => update({ longBreakMinutes: value })} />
      <NumberRow label="Sessions per round" hint="Focus sessions before a long break." value={settings.sessionsBeforeLongBreak} min={1} max={12}
        onChange={value => update({ sessionsBeforeLongBreak: value })} />
      <div className="settings-row">
        <div className="settings-label"><span>Start next phase automatically</span><small>Move into the next focus session or break when time is up.</small></div>
        <div className="settings-control">
          <button type="button" role="switch" aria-checked={settings.autoStartNext} aria-label="Start next phase automatically"
            className={`switch ${settings.autoStartNext ? "on" : ""}`} onClick={() => update({ autoStartNext: !settings.autoStartNext })}><span /></button>
        </div>
      </div>

      <h4 className="settings-subhead">Alert sound</h4>
      <div className="settings-row">
        <div className="settings-label"><span>Sound when time is up</span><small>Choose a built-in tone or one of your favorite songs.</small></div>
        <div className="settings-control">
          <select aria-label="Timer alert sound" className="settings-select" value={settings.soundId}
            onChange={event => update({ soundId: event.target.value })}>
            {BUILT_IN_SOUNDS.map(sound => <option key={sound.id} value={sound.id}>{sound.name}</option>)}
            {songs.length > 0 && <optgroup label="Favorite songs">
              {songs.map(song => <option key={song.id} value={song.id}>{song.name}</option>)}
            </optgroup>}
          </select>
          <button className="btn ghost" onClick={() => { primeAudio(); void playAlert(settings.soundId, settings.volume); }}>
            <Icon name="play" size={13} /> Test
          </button>
        </div>
      </div>
      <div className="settings-row">
        <div className="settings-label"><span>Volume</span><small>How loud the alert or song plays.</small></div>
        <div className="settings-control">
          <input type="range" min={0} max={100} step={1} aria-label="Alert volume" value={Math.round(settings.volume * 100)}
            onChange={event => update({ volume: Number(event.target.value) / 100 })} />
          <span className="settings-unit">{Math.round(settings.volume * 100)}%</span>
        </div>
      </div>

      <h4 className="settings-subhead">Favorite songs</h4>
      <p className="settings-hint">Add audio files from your device to use as a timer alert.</p>
      <input ref={fileRef} hidden type="file" accept="audio/*" aria-label="Add a favorite song" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        setBusy(true);
        setError("");
        void (async () => {
          try {
            const song = await addSong(file);
            await refresh();
            update({ soundId: song.id });
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Couldn't add that song.");
          } finally { setBusy(false); }
        })();
      }} />
      <button className="btn ghost" disabled={busy} onClick={() => fileRef.current?.click()}>
        <Icon name="plus" size={14} /> Add song
      </button>
      {songs.map(song => (
        <div className="settings-row" key={song.id}>
          <div className="settings-label"><span title={song.name}>{song.name}</span><small>{(song.size / 1_048_576).toFixed(1)} MB</small></div>
          <div className="settings-control">
            <button className="btn ghost" disabled={busy} onClick={() => {
              setBusy(true);
              void (async () => {
                try { await removeSong(song.id); await refresh(); if (settings.soundId === song.id) update({ soundId: DEFAULT_POMODORO_SETTINGS.soundId }); }
                catch { setError("Couldn't remove that song. Try again."); }
                finally { setBusy(false); }
              })();
            }}>Remove</button>
          </div>
        </div>
      ))}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
