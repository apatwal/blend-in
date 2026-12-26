import type { MouseEvent, PointerEvent } from 'react';
import { kindInfo } from '../../shared/map';
import { controls } from '../game/controls';
import { useApp } from '../store';
import { clock } from './Lobby';

function Roster() {
  const players = useApp((s) => s.room!.players);
  const me = useApp((s) => s.seat?.playerId);
  const order = { detective: 0, undercover: 1, towed: 2, jailed: 2, lobby: 3, caught: 4, spectating: 5 };
  const tag = { detective: 'Detective', undercover: 'Undercover', caught: 'Caught', towed: 'Caught', jailed: 'Locked up', spectating: 'Watching', lobby: '' };
  return (
    <ul className="roster">
      {[...players].sort((a, b) => order[a.status] - order[b.status]).map((p) => (
        <li key={p.id} className={`${p.status} ${p.connected ? '' : 'away'}`}>
          <span>{p.name}{p.id === me && <i> (you)</i>}</span>
          <small>{p.connected ? tag[p.status] : 'Offline'}</small>
        </li>
      ))}
    </ul>
  );
}

/** How long until it comes out by itself. */
function Giggles() {
  const { left, rest } = useApp((s) => s.giggle);
  const every = useApp((s) => s.room!.settings.giggles);
  const playing = useApp((s) => s.room!.phase === 'playing');
  if (!every) return null;
  const full = playing ? Math.min(1, 1 - left / (every * 1.1)) : 0;
  return (
    <div className={`giggles ${playing && left <= 10 ? 'soon' : ''}`}>
      <span>{!playing || left > 10 ? (rest > 0 ? 'Giggles: under control' : 'Giggles') : `You’ll crack up in ${left}s!`}</span>
      <div className="bar"><i style={{ transform: `scaleX(${full})` }} /></div>
    </div>
  );
}

function Errands() {
  const objectives = useApp((s) => s.role.objectives);
  const left = objectives.filter((o) => !o.done).length;
  return (
    <div className="card">
      <h2>Your errands</h2>
      <ul className="errands">
        {objectives.map((o) => <li key={o.kind} className={o.done ? 'done' : ''}><i aria-hidden>{o.done ? '✓' : ''}</i>{kindInfo(o.kind).label}</li>)}
      </ul>
      <Giggles />
      <p>{left ? 'Do them casually.' : 'All done. Now just be boring.'}</p>
    </div>
  );
}

function Caught() {
  const { state, slip } = useApp((s) => s.custody);
  const alone = useApp((s) => s.room!.round!.undercoverLeft);
  return (
    <div className="card">
      <h2>{state === 1 ? 'You’ve been caught' : 'Locked in Manny’s Room'}</h2>
      <div className="fate">
        {state === 1
          ? `If the detective doesn’t get you to Manny’s Room within ${slip}s, you’re free.`
          : `${alone === 1 ? 'One friend is' : `${alone} friends are`} still out there. Any of them can let you out at the door.`}
      </div>
    </div>
  );
}

function Case() {
  const round = useApp((s) => s.room!.round!);
  const slip = useApp((s) => s.custody.slip);
  const inside = round.prisoners.filter((p) => p.jailed).length;
  const total = useApp((s) => s.room!.settings.guesses);
  return (
    <div className="card">
      <h2>The case</h2>
      <p className="count"><b>{round.undercoverLeft}</b> still hiding</p>
      {inside > 0 && <p className="held">{inside} in Manny’s Room</p>}
      {slip > 0 && <p className="held soon">Slipping away in {slip}s</p>}
      <div className="pips" role="img" aria-label={`${round.guessesLeft} of ${total} wrong guesses left`}>
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < round.guessesLeft ? '' : 'spent'} />)}
      </div>
      <p>{round.guessesLeft === 1 ? 'One more mistake and it’s over.' : `${round.guessesLeft} wrong guesses left`}</p>
    </div>
  );
}

function Action() {
  const role = useApp((s) => s.role.role);
  const prompt = useApp((s) => s.prompt);
  const progress = useApp((s) => s.progress);
  const target = useApp((s) => s.target);
  const touch = useApp((s) => s.touch);
  const custody = useApp((s) => s.custody);
  if (role === 'detective') {
    if (target === 'none') {
      return touch
        ? <p className="hint">Drag to walk · tap somebody to mark them</p>
        : <p className="hint"><kbd>WASD</kbd> walk · <kbd>Click</kbd> or <kbd>Space</kbd> tag · <kbd>Q</kbd> switch target</p>;
    }
    if (target === 'far') return <p className="prompt cold">Too far away</p>;
    return touch ? null : <p className="prompt hot"><kbd>Space</kbd> Tag this one</p>;
  }
  if (role === 'spectator') {
    return touch
      ? <p className="hint">You’re watching. Drag to look around · pinch to zoom</p>
      : <p className="hint">You’re watching. <kbd>WASD</kbd> look around · scroll to zoom</p>;
  }
  if (progress) {
    return (
      <div className="prompt busy">
        <span>{progress.label}</span>
        <div className="bar"><i style={{ transform: `scaleX(${progress.value})` }} /></div>
        <small>{progress.seated && progress.value >= 1 ? 'Stay as long as you like. Move to get up.' : 'Move to stop'}</small>
      </div>
    );
  }
  if (custody.state === 1) return <p className="prompt cold">You’ll slip free in {custody.slip}s</p>;
  if (custody.state === 2) return <p className="hint">{touch ? 'Drag to pace up and down' : <><kbd>WASD</kbd> pace up and down · <kbd>Space</kbd> pull a face</>}</p>;
  if (prompt) return <p className={`prompt ${prompt.onList || prompt.rescue ? 'hot' : ''}`}>{!touch && <kbd>E</kbd>} {prompt.label}{prompt.rescue ? <em>rescue</em> : prompt.onList && <em>on your list</em>}</p>;
  return touch
    ? <p className="hint">Drag to walk · pinch to zoom</p>
    : <p className="hint"><kbd>WASD</kbd> walk · <kbd>E</kbd> use things · <kbd>Space</kbd> goof off</p>;
}

/** Fires on touch-down. The click handler only serves assistive tech, which sends clicks without a pointer. */
const press = (what: () => void) => ({
  onPointerDown: (e: PointerEvent) => { e.preventDefault(); what(); },
  onClick: (e: MouseEvent) => { if (e.detail === 0) what(); },
});

function Pad() {
  const role = useApp((s) => s.role.role);
  const phase = useApp((s) => s.room!.phase);
  const can = useApp((s) => !!s.prompt);
  const busy = useApp((s) => !!s.progress);
  const target = useApp((s) => s.target);
  const rest = useApp((s) => s.giggle.rest);
  const custody = useApp((s) => s.custody.state);
  if (custody === 1) return null;
  if (role === 'undercover') {
    return <div className="pad">{phase === 'playing' && <button className={`next ${rest > 0 ? 'resting' : 'ready'}`} {...press(() => controls.goof())}>{rest > 0 ? rest : 'Goof'}</button>}{!custody && <button className={`act ${can || busy ? '' : 'idle'}`} {...press(() => controls.act())}>{busy ? 'Stop' : 'Do it'}</button>}</div>;
  }
  if (role === 'detective' && phase === 'playing') {
    return (
      <div className="pad">
        <button className="next" {...press(() => controls.next())}>Next</button>
        <button className={`act tag ${target === 'ready' ? '' : 'idle'}`} {...press(() => controls.act())}>Tag</button>
      </div>
    );
  }
  return null;
}

export function Hud() {
  const touch = useApp((s) => s.touch);
  const phase = useApp((s) => s.room!.phase);
  const role = useApp((s) => s.role.role);
  const custody = useApp((s) => s.custody.state);
  const status = useApp((s) => s.room!.players.find((p) => p.id === s.seat?.playerId)?.status);
  const time = useApp((s) => s.timeLeft);
  const round = useApp((s) => s.room!.round!);
  const detective = useApp((s) => s.room!.players.find((p) => p.id === s.room!.round!.detectiveId)?.name ?? 'The detective');

  if (phase === 'countdown' && role === 'detective') {
    return (
      <div className="blindfold">
        <p>You’re the detective</p>
        <b key={time}>{time}</b>
        <p>No peeking. {round.undercoverLeft} of your friends are getting into character.</p>
      </div>
    );
  }
  return (
    <div className={`hud ${touch ? 'touch' : ''}`}>
      <div className={`timer ${phase === 'playing' && time <= 15 ? 'late' : ''}`} role="timer">
        <small>{phase === 'countdown' ? 'Detective arrives in' : `Round ${round.number}`}</small>
        <b>{phase === 'countdown' ? time : clock(time)}</b>
      </div>
      <div className="left">
        {role === 'undercover' && (custody ? <Caught /> : <Errands />)}
        {(role === 'detective' || role === 'spectator') && <Case />}
      </div>
      <Roster />
      {phase === 'countdown' && role === 'undercover' && (
        <div className="briefing">
          <h2>You’re undercover</h2>
          <p>Find yourself, then act natural. {detective} can’t see you yet.</p>
        </div>
      )}
      {status === 'caught' && <div className="briefing caught"><h2>Cover blown</h2><p>Enjoy the show. No hints to the others!</p></div>}
      <div className="action"><Action /></div>
      {touch && <Pad />}
    </div>
  );
}
