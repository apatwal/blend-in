import { useState } from 'react';
import { TOW_SECONDS, type Settings } from '../../shared/constants';
import { MAP_IDS, WORLDS } from '../../shared/maps';
import { sound } from '../game/sound';
import { actions, inviteLink } from '../net';
import { toast, useApp } from '../store';

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

const ROWS: { key: Exclude<keyof Settings, 'map'>; label: string; show: (v: number) => string }[] = [
  { key: 'duration', label: 'Round length', show: clock },
  { key: 'npcCount', label: 'NPCs in the square', show: String },
  { key: 'guesses', label: 'Wrong guesses allowed', show: String },
  { key: 'giggles', label: 'Giggles get you after', show: (v) => (v ? `${v}s` : 'Never') },
];

function SettingsList({ host }: { host: boolean }) {
  const settings = useApp((s) => s.room!.settings);
  const limits = useApp((s) => s.room!.limits);
  return (
    <>
      <div className="maps" role="radiogroup" aria-label="Map">
        {MAP_IDS.filter((id) => host || id === settings.map).map((id) => (
          <button key={id} role="radio" aria-checked={id === settings.map} disabled={!host} onClick={() => { sound.click(); actions.settings({ map: id }); }}>{WORLDS[id].name}</button>
        ))}
      </div>
      <dl className="settings">
      {ROWS.map(({ key, label, show }) => {
        const { min, max, step } = limits[key];
        const v = settings[key];
        const set = (n: number) => { sound.click(); actions.settings({ [key]: n }); };
        return (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {host && <button onClick={() => set(v - step)} disabled={v <= min} aria-label={`Lower: ${label}`}>−</button>}
              <b>{show(v)}</b>
              {host && <button onClick={() => set(v + step)} disabled={v >= max} aria-label={`Raise: ${label}`}>+</button>}
            </dd>
          </div>
        );
      })}
      </dl>
    </>
  );
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done, 'good');
  } catch {
    // Clipboard access needs HTTPS or localhost.
    window.prompt('Copy this:', text);
  }
}

/** Phones get their own share sheet; everything else copies the link. */
async function invite(code: string, touch: boolean) {
  const url = inviteLink(code);
  if (touch && navigator.share) {
    try {
      return await navigator.share({ title: 'Blend In', text: `Join my Blend In room ${code}`, url });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  await copy(url, 'Invite link copied');
}

export function Lobby() {
  const room = useApp((s) => s.room!);
  const me = useApp((s) => s.seat?.playerId);
  const touch = useApp((s) => s.touch);
  const [starting, setStarting] = useState(false);
  const host = room.hostId === me;
  const self = room.players.find((p) => p.id === me);
  const here = room.players.filter((p) => p.connected);
  const missing = Math.max(0, room.minPlayers - here.length);
  const waiting = here.filter((p) => !p.ready && p.id !== room.hostId);
  const jail = WORLDS[room.settings.map].jail;
  const played = room.players.some((p) => p.score > 0);
  const start = async () => {
    setStarting(true);
    await actions.start();
    setStarting(false);
  };

  return (
    <section className="lobby">
      <div className="sign">
        <div className="roomcode">
          <span>Room code</span>
          <button onClick={() => void copy(room.code, 'Code copied')} title="Copy the code">{room.code}</button>
          <button className="btn plain" onClick={() => void invite(room.code, touch)}>{touch ? 'Send invite' : 'Copy invite link'}</button>
        </div>

        <ul className="players">
          {room.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'away'}>
              <span className="who">{p.name}{p.id === me && <i> (you)</i>}</span>
              {played && <span className="pts">{p.score} pts</span>}
              <span className={`state ${p.ready || p.id === room.hostId ? 'yes' : ''}`}>
                {!p.connected ? 'Offline' : p.id === room.hostId ? 'Host' : p.ready ? 'Ready' : 'Not ready'}
              </span>
              {host && p.id !== me && <button className="kick" onClick={() => actions.kick(p.id)} aria-label={`Remove ${p.name}`}>×</button>}
            </li>
          ))}
        </ul>

        <SettingsList host={host} />

        {host ? (
          <button className="btn big" onClick={() => void start()} disabled={starting || missing > 0 || waiting.length > 0}>
            {missing ? `Waiting for ${missing} more player${missing > 1 ? 's' : ''}` : waiting.length ? `Waiting for ${waiting.length} to ready up` : 'Start the round'}
          </button>
        ) : (
          <button className={`btn big ${self?.ready ? 'plain' : ''}`} onClick={() => { sound.click(); actions.ready(!self?.ready); }}>
            {self?.ready ? 'Ready. Waiting for the host' : 'I’m ready'}
          </button>
        )}
      </div>

      <div className="rules">
        <div>
          <h2>If you’re undercover</h2>
          <p>You look exactly like every NPC. Run your four errands, dawdle, look bored. Last until the clock runs out.</p>
          {jail && <p>Get caught and it’s off to {jail.name}. A friend at the door can let everybody out.</p>}
          <p>Goof off for points, then run and vanish. Hold it in too long and it comes out by itself.</p>
          {touch
            ? <p className="keys">Drag on the left to walk. The button on the right does the errand.</p>
            : <p className="keys"><kbd>WASD</kbd> walk <kbd>E</kbd> do an errand <kbd>Space</kbd> goof off</p>}
        </div>
        <div>
          <h2>If you’re the detective</h2>
          <p>Somebody out there is walking a little too purposefully. Get close and tag them. Tag an innocent NPC and you lose a guess.</p>
          {jail && <p>Walk your catch to {jail.name} within {TOW_SECONDS} seconds or they slip away. Hold everybody at once to win.</p>}
          <p>NPCs never goof off. When you hear a boing, follow the marker.</p>
          {touch
            ? <p className="keys">Drag on the left to walk. Tap somebody to mark them, then press Tag.</p>
            : <p className="keys"><kbd>WASD</kbd> walk <kbd>Click</kbd> or <kbd>Space</kbd> tag <kbd>Q</kbd> switch target</p>}
        </div>
      </div>
    </section>
  );
}
