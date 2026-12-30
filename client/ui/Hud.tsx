import { useEffect, useRef, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { detectiveGuessBudget } from '../../shared/constants';
import { kindInfo } from '../../shared/map';
import { WORLDS } from '../../shared/maps';
import type { Role } from '../../shared/protocol';
import { buzz, controls } from '../game/controls';
import { joinNames } from '../net';
import { ownDetective, useApp, type Lesson } from '../store';
import { clock } from './Lobby';

const useJail = () => WORLDS[useApp((s) => s.room!.round!.map)].jail;

function Roster() {
  const people = useApp((s) => s.room!.players);
  const computers = useApp((s) => s.room!.round!.computers);
  const players = [...people, ...computers.map((c) => ({ ...c, connected: true }))];
  const me = useApp((s) => s.seat?.playerId);
  const order = { detective: 0, undercover: 1, assassin: 1, towed: 2, jailed: 2, lobby: 3, spectating: 4 };
  const tag = { detective: 'Detective', undercover: 'Undercover', assassin: 'Assassin', towed: 'Caught', jailed: 'Locked up', spectating: 'Watching', lobby: '' };
  return (
    <ul className="roster">
      {players.sort((a, b) => order[a.status] - order[b.status]).map((p) => (
        <li key={p.id} className={`${p.status} ${p.connected ? '' : 'away'}`}>
          <span>{p.name}{p.id === me && <i> (you)</i>}</span>
          <small>{p.connected ? tag[p.status] : 'Offline'}</small>
        </li>
      ))}
    </ul>
  );
}

/** How far the giggles have built up, 0..1. */
const useUrge = () => useApp((s) => (s.room!.settings.giggles && s.room!.phase === 'playing' && s.giggle.left >= 0 ? Math.max(0, Math.min(1, 1 - s.giggle.left / (s.room!.settings.giggles * 1.1))) : 0));

/** How long until it comes out by itself. */
function Giggles() {
  const { left, rest } = useApp((s) => s.giggle);
  const every = useApp((s) => s.room!.settings.giggles);
  const playing = useApp((s) => s.room!.phase === 'playing');
  const full = useUrge();
  if (!every || (playing && left < 0)) return null;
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
  const jail = useJail();
  return (
    <div className="card">
      <h2>{state === 1 ? 'You’ve been caught' : `Locked in ${jail.name}`}</h2>
      <div className="fate">
        {state === 1
          ? `If you’re not in ${jail.name} within ${slip}s, you’re free.`
          : `${alone === 1 ? 'One friend is' : `${alone} friends are`} still out there. Any of them can let you out at the door.`}
      </div>
    </div>
  );
}

function Minimap() {
  return <canvas className="minimap" ref={(c) => { controls.minimap = c; }} aria-hidden />;
}

function Stamina() {
  const { level, winded } = useApp((s) => s.stamina);
  return (
    <div className={`stamina ${winded ? 'winded' : ''} ${level >= 1 ? 'full' : ''}`}>
      <kbd>Shift</kbd>
      <div className="bar" role="meter" aria-label="Sprint" aria-valuenow={Math.round(level * 100)}><i style={{ transform: `scaleX(${level})` }} /></div>
    </div>
  );
}

function Case() {
  const round = useApp((s) => s.room!.round!);
  const slip = useApp((s) => s.custody.slip);
  const camp = useApp((s) => s.camp);
  const jail = useJail();
  const inside = round.prisoners.filter((p) => p.jailed).length;
  const base = useApp((s) => s.room!.settings.guesses);
  const mine = useApp(ownDetective);
  const total = mine?.guessLimit ?? detectiveGuessBudget(base, round.detectives.length);
  const left = mine?.guessesLeft ?? round.guessesLeft;
  const individual = mine && round.detectives.length > 1;
  return (
    <div className="card">
      <h2>The case</h2>
      <p className="count"><b>{round.undercoverLeft}</b> still hiding</p>
      {inside > 0 && <p className="held">{inside} in {jail.name}</p>}
      {slip > 0 && <p className="held soon">Slipping away in {slip}s</p>}
      {camp >= 0 && camp <= 20 && <p className="held soon">Move along, or {jail.keeper} lets everyone out in {camp}s</p>}
      <div className="pips" role="img" aria-label={`${left} of ${total} wrong guesses left${individual ? ' for you' : ''}`}>
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < left ? '' : 'spent'} />)}
      </div>
      {individual ? <>
        <p className="guess-count">{left} {left === 1 ? 'guess' : 'guesses'} left for you</p>
        <p className="guess-count">{round.guessesLeft} left across the team</p>
      </> : <p className="guess-count">{left === 1 ? 'One more mistake and it’s over.' : `${left} wrong guesses left`}</p>}
    </div>
  );
}

/** One thing at a time, until they have done it once. */
function Coach({ role }: { role: Role }) {
  const learned = useApp((s) => s.learned);
  const steps: { of: Lesson; say: string }[] = [
    { of: 'walk', say: 'Drag on the left to walk' },
    role === 'detective' ? { of: 'mark', say: 'Tap somebody to mark them' } : { of: 'look', say: 'Drag on the right to look around' },
    { of: 'zoom', say: 'Pinch to zoom' },
  ];
  const next = steps.find((s) => !learned.has(s.of));
  if (!next && role !== 'spectator') return null;
  return <p className="hint" key={next?.of}>{role === 'spectator' && 'You’re watching. '}{next?.say}</p>;
}

function Action() {
  const role = useApp((s) => s.role.role);
  const prompt = useApp((s) => s.prompt);
  const progress = useApp((s) => s.progress);
  const target = useApp((s) => s.target);
  const touch = useApp((s) => s.touch);
  const custody = useApp((s) => s.custody);
  const looking = useApp((s) => s.looking);
  const vent = useApp((s) => s.vent);
  const hands = useApp((s) => s.hands);
  const throwing = useApp((s) => s.room!.settings.throwing);
  const lift = throwing && <> · <kbd className={hands.can ? 'on' : undefined}>F</kbd> pick {hands.can ? 'them' : 'people'} up</>;
  const outOfGuesses = useApp((s) => ownDetective(s)?.guessesLeft === 0);
  const look = looking ? <><kbd>Mouse</kbd> look</> : <><kbd>Click</kbd> to look around</>;
  const free = looking && <> · <kbd>Esc</kbd> free the cursor</>;
  if (hands.aloft) return <p className="prompt cold">Somebody’s got you!</p>;
  if (hands.full) {
    return (
      <div className="prompt busy">
        <span>{touch ? 'Hold Throw, then let go' : <><kbd>F</kbd> Put down · hold <kbd>F</kbd> Throw</>}</span>
        <div className="bar"><i style={{ transform: `scaleX(${hands.force})` }} /></div>
      </div>
    );
  }
  if (role === 'detective') {
    const crawl = vent && !vent.wait && !vent.towing && <>{!touch && <kbd>E</kbd>} Vent to {vent.to}</>;
    if (vent && (target !== 'ready' || outOfGuesses)) {
      return <p className={`prompt ${crawl ? 'hot' : 'cold'}`}>{crawl || (vent.towing ? 'No room in the vent for two' : `Vent again in ${vent.wait}s`)}</p>;
    }
    if (outOfGuesses) return <p className="prompt cold">You’re out of guesses</p>;
    if (target === 'none') {
      return touch
        ? <Coach role={role} />
        : <p className="hint"><kbd>WASD</kbd> walk · <kbd>Click</kbd> somebody to tag them · <kbd>Space</kbd> tag the marked one · <kbd>Q</kbd> switch{lift}</p>;
    }
    if (target === 'far') return <p className="prompt cold">Too far away</p>;
    if (target === 'walled') return <p className="prompt cold">There’s a wall in the way</p>;
    return touch ? null : <p className="prompt hot"><kbd>Space</kbd> Tag this one{crawl && <em>{crawl}</em>}</p>;
  }
  if (role === 'spectator') {
    return touch
      ? <Coach role={role} />
      : <p className="hint">You’re watching. {look} · <kbd>WASD</kbd> move · scroll to zoom{free}</p>;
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
  if (role === 'assassin') return touch ? null : <p className="hint">{look} · <kbd>WASD</kbd> walk · <kbd>E</kbd> interact · <kbd>G</kbd> goof · <kbd>Click</kbd> or <kbd>Space</kbd> shoot</p>;
  return touch
    ? <Coach role={role} />
    : <p className="hint">{look} · <kbd>WASD</kbd> walk · <kbd>E</kbd> use things{lift} · <kbd>Space</kbd> goof off{free}</p>;
}

/** Fires on touch-down. The click handler only serves assistive tech, which sends clicks without a pointer. */
const press = (what: () => void) => ({
  onPointerDown: (e: PointerEvent) => { e.preventDefault(); buzz(10); what(); },
  onClick: (e: MouseEvent) => { if (e.detail === 0) what(); },
});

/** Hold it to run, and slide to look around meanwhile: the thumb that looks is busy here. */
function RunButton() {
  const { level, winded } = useApp((s) => s.stamina);
  const set = (on: boolean) => () => { controls.run = on; };
  const from = useRef({ x: 0, y: 0 });
  return (
    <button
      className={`run ${winded ? 'winded' : ''}`}
      style={{ '--level': `${level * 360}deg` } as CSSProperties}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        controls.run = true;
        from.current = { x: e.clientX, y: e.clientY };
        buzz(10);
      }}
      onPointerMove={(e) => {
        if (!controls.run) return;
        controls.look(e.clientX - from.current.x, e.clientY - from.current.y);
        from.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={set(false)}
      onPointerCancel={set(false)}
      onLostPointerCapture={set(false)}
    >
      Run
    </button>
  );
}

/** Winds up while it is held down, and lets fly when it is not. A tap sets them down gently. */
function ThrowButton() {
  return (
    <button
      className="act throw"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        buzz(10);
        controls.grab(true);
      }}
      onPointerUp={() => controls.grab(false)}
      onPointerCancel={() => controls.grab(false)}
    >
      Throw
    </button>
  );
}

/** The ring around it is how far the giggles have got. */
function GoofButton() {
  const rest = useApp((s) => s.giggle.rest);
  const soon = useApp((s) => s.giggle.left >= 0 && s.giggle.left <= 10);
  const urge = useUrge();
  return <button className={`next goof ${rest > 0 ? 'resting' : 'ready'} ${soon ? 'soon' : ''}`} style={{ '--level': `${urge * 360}deg` } as CSSProperties} aria-label="Goof" {...press(() => controls.goof())}>{rest > 0 ? rest : 'Goof'}</button>;
}

function Pad() {
  const sprint = useApp((s) => s.room!.settings.sprint);
  const role = useApp((s) => s.role.role);
  const phase = useApp((s) => s.room!.phase);
  const can = useApp((s) => !!s.prompt);
  const busy = useApp((s) => !!s.progress);
  const target = useApp((s) => s.target);
  const custody = useApp((s) => s.custody.state);
  const vent = useApp((s) => !!s.vent && !s.vent.wait && !s.vent.towing);
  const hands = useApp((s) => s.hands);
  const outOfGuesses = useApp((s) => ownDetective(s)?.guessesLeft === 0);
  if (custody === 1) return null;
  const run = sprint && phase !== 'reveal' && <RunButton />;
  if (role === 'undercover') {
    return <div className="pad"><div className="side">{run}{phase === 'playing' && <GoofButton />}</div>{!custody && (hands.full ? <ThrowButton />
      // Errands come first. With none about, the button picks up whoever is next to you.
      : hands.can && !can && !busy ? <button className="act lift" {...press(() => controls.grab(true))}>Lift</button>
      : <button className={`act ${can || busy ? '' : 'idle'}`} {...press(() => controls.act())}>{busy ? 'Stop' : 'Do it'}</button>)}</div>;
  }
  if (role === 'detective' && phase === 'playing') {
    return (
      <div className="pad">
        <div className="side">{run}{vent ? <button className="next vent" {...press(() => controls.vent())}>Vent</button>
          // Tapping somebody marks them as well, so this one can make room.
          : hands.can ? <button className="next" {...press(() => controls.grab(true))}>Lift</button>
          : !outOfGuesses && <button className="next" {...press(() => controls.next())}>Next</button>}</div>
        {hands.full ? <ThrowButton /> : <button className={`act tag ${target === 'ready' && !outOfGuesses ? '' : 'idle'}`} disabled={outOfGuesses} {...press(() => controls.act())}>Tag</button>}
      </div>
    );
  }
  return null;
}

function AssassinHud() {
  const touch = useApp((s) => s.touch);
  const time = useApp((s) => s.timeLeft);
  const score = useApp((s) => s.roundScore);
  const shotWait = useApp((s) => s.shotWait);
  const respawn = useApp((s) => s.respawn);
  const sprint = useApp((s) => s.room!.settings.sprint);
  const canInteract = useApp((s) => !!s.prompt || !!s.progress);
  const busy = useApp((s) => !!s.progress);
  const active = useApp((s) => s.role.role === 'assassin');
  useEffect(() => () => { controls.run = false; }, []);
  return (
    <div className={`hud assassin-hud ${touch ? 'touch' : ''}`}>
      <div className={`timer ${time <= 15 ? 'late' : ''}`} role="timer">
        <small>Assassin</small>
        <b>{clock(time)}</b>
        <small>{score} pts</small>
      </div>
      {respawn > 0 ? <div className="assassin-respawn" role="status"><h2>Eliminated</h2><p>Respawning in {respawn}s</p></div> : active && <>
        <div className={`crosshair${shotWait ? ' cooling' : ''}`} aria-hidden />
        <div className="left"><Errands /></div>
        <div className="action"><Action /></div>
        {!touch && sprint && <Stamina />}
        {touch && <div className="pad assassin-pad">
          <div className="side">{sprint && <RunButton />}<GoofButton /></div>
          <div className="side">
            {canInteract && <button className="next" {...press(() => controls.act())}>{busy ? 'Stop' : 'Do it'}</button>}
            <button className={`act tag${shotWait ? ' idle' : ''}`} disabled={shotWait > 0} aria-label="Shoot" {...press(() => controls.shoot())}>{shotWait ? `${shotWait}s` : 'Shoot'}</button>
          </div>
        </div>}
      </>}
    </div>
  );
}

function BlendInHud() {
  const touch = useApp((s) => s.touch);
  const phase = useApp((s) => s.room!.phase);
  const role = useApp((s) => s.role.role);
  const custody = useApp((s) => s.custody.state);
  const time = useApp((s) => s.timeLeft);
  const round = useApp((s) => s.room!.round!);
  const settings = useApp((s) => s.room!.settings);
  const players = useApp((s) => s.room!.players);
  const me = useApp((s) => s.seat?.playerId);
  const names = round.detectives.map((d) => [...players, ...round.computers].find((p) => p.id === d.id)?.name).filter((n) => n !== undefined);
  const partners = round.detectives.filter((d) => d.id !== me).map((d) => players.find((p) => p.id === d.id)?.name).filter((n) => n !== undefined);
  const several = round.detectives.length > 1;
  // A button that disappears mid-press never sends its release.
  useEffect(() => () => { controls.run = false; }, []);

  if (phase === 'countdown' && role === 'detective') {
    return (
      <div className="blindfold">
        <p>{several ? 'You’re a detective' : 'You’re the detective'}</p>
        <b key={time}>{time}</b>
        <p>No peeking. {round.practice ? `${round.undercoverLeft} computer players are` : round.undercoverLeft === 1 ? 'One of your friends is' : `${round.undercoverLeft} of your friends are`} getting into character.</p>
        {partners.length > 0 && <p>You’re working with {joinNames(partners)}.</p>}
      </div>
    );
  }
  return (
    <div className={`hud ${touch ? 'touch' : ''}`}>
      <div className={`timer ${phase === 'playing' && time <= 15 ? 'late' : ''}`} role="timer">
        <small>{phase === 'countdown' ? (!names.length ? 'Round starts in' : several ? 'Detectives arrive in' : 'Detective arrives in') : `Round ${round.number}`}</small>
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
          <p>That’s you, right in front. {!round.detectives.length ? 'Nobody is after you, so have a look around.' : `Act natural. ${joinNames(names) || 'The detective'} can’t see you yet.`}</p>
        </div>
      )}
      <div className="action"><Action /></div>
      {settings.minimap && <Minimap />}
      {settings.sprint && !touch && role !== 'spectator' && custody !== 1 && <Stamina />}
      {touch && <Pad />}
    </div>
  );
}

export function Hud() {
  const assassin = useApp((s) => s.room!.mode === 'assassin');
  return assassin ? <AssassinHud /> : <BlendInHud />;
}
