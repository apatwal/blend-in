import { useState } from 'react';
import { ASSASSIN_NPC_HIT_COOLDOWN, ASSASSIN_POINTS, ASSASSIN_RESPAWN, CAMP_RANGE, COMPUTER_FRIENDS, COMPUTER_HIDERS, detectiveGuessBudget, detectivesFor, OBJECTIVES_PER_PLAYER, POINTS, TOW_SECONDS, type NumberSetting, type Settings, type SwitchSetting } from '../../shared/constants';
import { MAP_IDS, WORLDS } from '../../shared/maps';
import type { PracticeRole } from '../../shared/protocol';
import { sound } from '../game/sound';
import { actions, inviteLink } from '../net';
import { toast, useApp } from '../store';
import { Fold, useSmall } from './Fold';

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

type Row =
  | { key: NumberSetting; label: string; show: (v: number) => string }
  | { key: SwitchSetting; label: string; needs?: NumberSetting; groups?: boolean };
const seconds = (off: string) => (v: number) => (v ? `${v}s` : off);
const ROWS: Row[] = [
  { key: 'duration', label: 'Round length', show: clock },
  { key: 'npcCount', label: 'Bots', show: String },
  { key: 'detectives', label: 'Detectives', show: String },
  { key: 'computer', label: 'Computer detective', groups: true },
  { key: 'guesses', label: 'Wrong guesses', show: String },
  { key: 'giggles', label: 'Giggles after', show: seconds('Never') },
  { key: 'calm', label: 'Errands calm giggles', needs: 'giggles' },
  { key: 'sprint', label: 'Sprinting' },
  { key: 'minimap', label: 'Minimap' },
  { key: 'throwing', label: 'Throwing people' },
  { key: 'camping', label: 'Jail camping limit', show: seconds('None') },
];
const ASSASSIN_SETTINGS: Row['key'][] = ['duration', 'npcCount', 'giggles', 'calm', 'sprint'];

function SettingsList({ host }: { host: boolean }) {
  const settings = useApp((s) => s.room!.settings);
  const limits = useApp((s) => s.room!.limits);
  const here = useApp((s) => s.room!.players.filter((p) => p.connected).length);
  const change = (patch: Partial<Settings>) => { sound.click(); actions.settings(patch); };
  const really = detectivesFor(settings.detectives, here);
  const assassin = useApp((s) => s.room!.mode === 'assassin');
  const detectiveCount = settings.computer ? settings.detectives : really;
  const rows = ROWS.filter(({ key }) => !assassin || ASSASSIN_SETTINGS.includes(key));
  const small = useSmall();
  const row = (row: Row) => {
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
    // On your own, you say so when you start.
    if ((row.needs && !settings[row.needs]) || (row.groups && here < 2)) return null;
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
  };
  return (
    <>
      <div className="maps" role="radiogroup" aria-label="Map">
        {MAP_IDS.filter((id) => host || id === settings.map).map((id) => (
          <button key={id} role="radio" aria-checked={id === settings.map} disabled={!host} onClick={() => change({ map: id })}>{WORLDS[id].name}</button>
        ))}
      </div>
      {small ? (
        <>
          {!assassin && here > 1 && <dl className="settings">{ROWS.filter((r) => r.key === 'computer').map(row)}</dl>}
          <Fold title="Settings" note={`${clock(settings.duration)} · ${settings.npcCount} bots${assassin ? '' : ` · ${settings.guesses} wrong guess${settings.guesses > 1 ? 'es' : ''}`}`}>
            <dl className="settings">{rows.filter((r) => r.key !== 'computer').map(row)}</dl>
          </Fold>
        </>
      ) : <dl className="settings">{rows.map(row)}</dl>}
      {!assassin && detectiveCount > 1 && <p className="note">{detectiveGuessBudget(settings.guesses, detectiveCount)} total guesses split as evenly as possible between {detectiveCount} detectives.</p>}
      {!assassin && !settings.computer && settings.detectives > 1 && here > 1 && really < settings.detectives && (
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
  const small = useSmall();
  const go = async (as: PracticeRole) => {
    setStarting(true);
    await actions.practice(as);
    setStarting(false);
  };
  return (
    <div className="practice">
      <h2>Play on your own</h2>
      {!small && <p className="note">Undercover, you and {COMPUTER_FRIENDS} computer friends hide from a computer detective. As the detective, you look for {COMPUTER_HIDERS} computer players. Exploring, nobody is after you. Points don’t count. To play with people, you need {missing} more.</p>}
      <div className="row">
        <button className="btn" disabled={starting} onClick={() => void go('undercover')}>Undercover{small && <small>Hide</small>}</button>
        <button className="btn" disabled={starting} onClick={() => void go('detective')}>Detective{small && <small>Seek</small>}</button>
        <button className="btn plain" disabled={starting} onClick={() => void go('explore')}>Explore{small && <small>Look around</small>}</button>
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
  const assassin = room.mode === 'assassin';
  const { jail } = WORLDS[settings.map];
  const played = room.players.some((p) => p.score !== 0);
  const small = useSmall();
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

        {host && here.length > 1 && missing > 0 && !settings.computer && <p className="note">Can’t wait? Switch on the computer detective, and two can hide together.</p>}
        {small && host && here.length === 1 && missing > 0 && <p className="note">Send the invite to play with friends. You need {missing} more.</p>}
        <div className="foot">
          {host && here.length === 1 && missing ? <Practice missing={missing} /> : host ? (
            <button className="btn big" onClick={() => void start()} disabled={starting || missing > 0 || waiting.length > 0}>
              {missing ? `Waiting for ${missing} more player${missing > 1 ? 's' : ''}` : waiting.length ? `Waiting for ${waiting.length} to ready up` : assassin && here.length === 1 ? 'Play against bots' : 'Start the round'}
            </button>
          ) : (
            <button className={`btn big ${self?.ready ? 'plain' : ''}`} onClick={() => { sound.click(); actions.ready(!self?.ready); }}>
              {self?.ready ? 'Ready. Waiting for the host' : 'I’m ready'}
            </button>
          )}
        </div>
      </div>

      {assassin ? <div className="rules">
        <Fold title="Assassin">
          <p>Everyone looks like the crowd. Find your opponents and aim with the crosshair in the over-the-shoulder view. You get {ASSASSIN_POINTS.elimination} points per elimination and lose {Math.abs(ASSASSIN_POINTS.miss)} for a miss or an NPC hit.</p>
          <p>Hit an NPC and nearby rivals get a clue to where you fired. You have to wait {ASSASSIN_NPC_HIT_COOLDOWN} seconds to shoot again.</p>
          <p>Blend in by doing {OBJECTIVES_PER_PLAYER} errands for {POINTS.objective} points each. Goof off for {POINTS.goof} points, or {POINTS.goofClose} near an opponent. Nearby players hear it and get a marker where it happened.{settings.giggles > 0 && <> Hold it in too long and you’ll crack up for no points.{settings.calm && ' Errands calm your giggles.'}</>}</p>
          <p>You respawn after {ASSASSIN_RESPAWN} seconds. Highest score when time runs out wins. On your own, you face {COMPUTER_HIDERS} computer rivals.</p>
          {touch
            ? <p className="keys">Drag left to walk and right to aim. Tap Do it for an errand, Goof to pull a face, or Shoot to fire.</p>
            : <p className="keys"><kbd>WASD</kbd> walk · <kbd>Mouse</kbd> aim · <kbd>E</kbd> interact · <kbd>G</kbd> goof · <kbd>Click</kbd> or <kbd>Space</kbd> shoot</p>}
        </Fold>
      </div> : <div className="rules">
        <Fold title="If you’re undercover">
          <p>You look exactly like every NPC. Run your four errands, dawdle, look bored. Last until the clock runs out.</p>
          <p>Get caught and it’s off to {jail.name}. A friend at the door can let everybody out.{settings.minimap && ' Your friends are green on your map.'}</p>
          <p>Goof off for points, then run and vanish. {settings.giggles > 0 && <> Hold it in too long and it comes out by itself.{settings.calm && ' Errands calm you down.'}</>}</p>
          {settings.throwing && <p>Pick up whoever is next to you and throw them, over a railing if there is one. NPCs never do that, so check who’s watching.</p>}
          {touch
            ? <p className="keys">Drag on the left to walk and on the right to look around. The big button does the errand.{settings.throwing && ' Tap somebody next to you to pick them up.'} Hold Run and slide to look while running.</p>
            : <p className="keys"><kbd>WASD</kbd> walk {settings.sprint && <><kbd>Shift</kbd> run </>}<kbd>Mouse</kbd> look around <kbd>E</kbd> do an errand {settings.throwing && <><kbd>F</kbd> pick up, hold to throw </>}<kbd>Space</kbd> goof off <kbd>V</kbd> first person</p>}
        </Fold>
        <Fold title="If you’re the detective">
          <p>You see it all from above, and somebody out there is walking a little too purposefully. Get close and tag them, but not through a wall. Tag an innocent NPC and you lose a guess.</p>
          <p>Walk your catch to {jail.name} within {TOW_SECONDS} seconds or they slip away. Hold everybody at once to win.{settings.camping > 0 && ` Stay within ${CAMP_RANGE} metres of the door for ${settings.camping} seconds and ${jail.keeper} lets everyone out.`}</p>
          <p>NPCs never goof off. When you hear a boing, follow the marker.{settings.throwing && ' They never throw anybody either, but you can.'}</p>
          <p>Floor vents take you across the map in a second. Stand on one, {touch ? 'face another and press Vent' : <>point at another and press <kbd>E</kbd></>}. Not with a prisoner.</p>
          {touch
            ? <p className="keys">Drag on the left to walk. Tap somebody to mark them, then press Tag.</p>
            : <p className="keys"><kbd>WASD</kbd> walk {settings.sprint && <><kbd>Shift</kbd> run </>}<kbd>Click</kbd> somebody to tag them <kbd>Space</kbd> tag the marked one <kbd>Q</kbd> switch <kbd>E</kbd> vent {settings.throwing && <><kbd>F</kbd> pick up, hold to throw </>}<kbd>Wheel</kbd> zoom</p>}
        </Fold>
      </div>}
    </section>
  );
}
