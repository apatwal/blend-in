import { useState } from 'react';
import { COMPUTER_HIDERS, detectivesFor, TOW_SECONDS, type NumberSetting, type Settings, type SwitchSetting } from '../../shared/constants';
import { MAP_IDS, WORLDS } from '../../shared/maps';
import type { PracticeRole } from '../../shared/protocol';
import { sound } from '../game/sound';
import { actions, inviteLink } from '../net';
import { toast, useApp } from '../store';

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

type Row =
  | { key: NumberSetting; label: string; show: (v: number) => string }
  | { key: SwitchSetting; label: string; needs?: NumberSetting };
const seconds = (off: string) => (v: number) => (v ? `${v}s` : off);
const ROWS: Row[] = [
  { key: 'duration', label: 'Round length', show: clock },
  { key: 'npcCount', label: 'Bots', show: String },
  { key: 'detectives', label: 'Detectives', show: String },
  { key: 'guesses', label: 'Wrong guesses', show: String },
  { key: 'giggles', label: 'Giggles after', show: seconds('Never') },
  { key: 'calm', label: 'Errands calm giggles', needs: 'giggles' },
  { key: 'sprint', label: 'Sprinting' },
  { key: 'minimap', label: 'Minimap' },
  { key: 'camping', label: 'Jail camping limit', show: seconds('None') },
];

function SettingsList({ host }: { host: boolean }) {
  const settings = useApp((s) => s.room!.settings);
  const limits = useApp((s) => s.room!.limits);
  const here = useApp((s) => s.room!.players.filter((p) => p.connected).length);
  const change = (patch: Partial<Settings>) => { sound.click(); actions.settings(patch); };
  const really = detectivesFor(settings.detectives, here);
  return (
    <>
      <div className="maps" role="radiogroup" aria-label="Map">
        {MAP_IDS.filter((id) => host || id === settings.map).map((id) => (
          <button key={id} role="radio" aria-checked={id === settings.map} disabled={!host} onClick={() => change({ map: id })}>{WORLDS[id].name}</button>
        ))}
      </div>
      <dl className="settings">
        {ROWS.map((row) => {
          if ('show' in row) {
            const { min, max, step } = limits[row.key];
            const v = settings[row.key];
            return (
              <div key={row.key}>
                <dt>{row.label}</dt>
                <dd>
                  {host && <button onClick={() => change({ [row.key]: v - step })} disabled={v <= min} aria-label={`Lower: ${row.label}`}>−</button>}
                  <b>{row.show(v)}</b>
                  {host && <button onClick={() => change({ [row.key]: v + step })} disabled={v >= max} aria-label={`Raise: ${row.label}`}>+</button>}
                </dd>
              </div>
            );
          }
          if (row.needs && !settings[row.needs]) return null;
          const on = settings[row.key];
          return (
            <div key={row.key}>
              <dt>{row.label}</dt>
              <dd>
                {host
                  ? <button className="switch" role="switch" aria-checked={on} aria-label={row.label} onClick={() => change({ [row.key]: !on })}><i /></button>
                  : <b>{on ? 'On' : 'Off'}</b>}
              </dd>
            </div>
          );
        })}
      </dl>
      {settings.detectives > 1 && here > 1 && really < settings.detectives && (
        <p className="note">With {here} players there {really === 1 ? 'will be one detective' : `will be ${really} detectives`}, so somebody is left to look for.</p>
      )}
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

/** For whoever is alone in their room: a round without waiting for anybody. */
export function Practice({ missing }: { missing: number }) {
  const [starting, setStarting] = useState(false);
  const go = async (as: PracticeRole) => {
    setStarting(true);
    await actions.practice(as);
    setStarting(false);
  };
  return (
    <div className="practice">
      <h2>Try it on your own</h2>
      <p className="note">The detective gets {COMPUTER_HIDERS} computer players to find. Undercover, nobody hunts you. Points don’t count. A real round needs {missing} more player{missing > 1 ? 's' : ''}.</p>
      <div className="row">
        <button className="btn" disabled={starting} onClick={() => void go('undercover')}>Be undercover</button>
        <button className="btn" disabled={starting} onClick={() => void go('detective')}>Be the detective</button>
      </div>
    </div>
  );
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
  const { settings } = room;
  const { jail } = WORLDS[settings.map];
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

        {host && here.length === 1 && missing ? <Practice missing={missing} /> : host ? (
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
          <p>Get caught and it’s off to {jail.name}. A friend at the door can let everybody out.</p>
          <p>Goof off for points, then run and vanish. {settings.giggles > 0 && <> Hold it in too long and it comes out by itself.{settings.calm && ' Errands calm you down.'}</>}</p>
          {touch
            ? <p className="keys">Drag on the left to walk and on the right to look around. The big button does the errand.</p>
            : <p className="keys"><kbd>WASD</kbd> walk {settings.sprint && <><kbd>Shift</kbd> run </>}<kbd>Mouse</kbd> look around <kbd>E</kbd> do an errand <kbd>Space</kbd> goof off <kbd>V</kbd> first person</p>}
        </div>
        <div>
          <h2>If you’re the detective</h2>
          <p>Somebody out there is walking a little too purposefully. Get close and tag them, but not through a wall. Tag an innocent NPC and you lose a guess.</p>
          <p>Walk your catch to {jail.name} within {TOW_SECONDS} seconds or they slip away. Hold everybody at once to win.{settings.camping > 0 && ` Hang around the door for ${settings.camping} seconds and ${jail.keeper} lets them all out.`}</p>
          <p>NPCs never goof off. When you hear a boing, follow the marker.</p>
          {touch
            ? <p className="keys">Drag on the left to walk and on the right to look around. Tap somebody to mark them, then press Tag.</p>
            : <p className="keys"><kbd>WASD</kbd> walk {settings.sprint && <><kbd>Shift</kbd> run </>}<kbd>Mouse</kbd> look around <kbd>Click</kbd> or <kbd>Space</kbd> tag <kbd>Q</kbd> switch target</p>}
        </div>
      </div>
    </section>
  );
}
