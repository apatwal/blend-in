import { ASSASSIN_POINTS, POINTS } from '../../shared/constants';
import type { EndReason, Reveal, RevealPlayer } from '../../shared/protocol';
import { actions, joinNames } from '../net';
import { useApp } from '../store';
import { Practice } from './Lobby';

const HEADLINE: Record<EndReason, string> = {
  'all-caught': 'The detective wins',
  time: 'Undercover wins',
  'no-guesses': 'Undercover wins',
  'detective-left': 'Round called off',
  'undercover-left': 'Round called off',
  'assassin-time': 'Time’s up',
};

function story(reason: EndReason, detective: string, several: boolean, left: number): string {
  if (reason === 'time' && !detective) return 'Time’s up. Next time, somebody will be looking for you.';
  switch (reason) {
    case 'all-caught': return `${detective} found every last one of them.`;
    case 'time': return left === 1 ? 'Time’s up, and one of them was never found.' : `Time’s up, and ${left} of them were never found.`;
    case 'no-guesses': return `${detective} ran out of guesses. The town would like an apology.`;
    case 'detective-left': return `${several ? 'The detectives' : 'The detective'} left. No points this time.`;
    case 'undercover-left': return 'Everyone undercover left. No points this time.';
    case 'assassin-time': return 'Time’s up.';
  }
}

const fate = (p: RevealPlayer) => {
  if (p.fate === 'detective') return 'Detective';
  if (p.fate === 'left') return p.role === 'detective' ? 'Detective, left early' : 'Left early';
  const errands = `${p.objectivesDone}/${p.objectivesTotal} errands${p.goofs ? ` · ${p.goofs} goof${p.goofs > 1 ? 's' : ''}` : ''}`;
  return p.fate === 'caught' ? `Caught after ${Math.round(p.caughtAt!)}s · ${errands}` : `Got away with it · ${errands}`;
};

function AssassinResults({ reveal }: { reveal: Reveal }) {
  const me = useApp((s) => s.seat?.playerId);
  const host = useApp((s) => s.room!.hostId === me);
  const top = reveal.players[0];
  const winners = top ? reveal.players.filter((p) => p.points === top.points) : [];
  return (
    <section className="reveal">
      <div className="sign">
        <h1>{winners.length > 1 ? 'It’s a tie' : top ? `${top.name} wins` : 'Round over'}</h1>
        <ol className="results">
          {reveal.players.map((p) => (
            <li key={p.id}>
              <div>
                <b>{p.name}{p.id === me && <i> (you)</i>}</b>
                <small>{p.assassin?.eliminations} eliminations · {p.assassin?.misses} misses · {p.assassin?.deaths} deaths</small>
                <small>{p.objectivesDone}/{p.objectivesTotal} errands · {p.goofs} goof-offs</small>
              </div>
              <span>{p.points} pts</span>
            </li>
          ))}
        </ol>
        <p className="note">{ASSASSIN_POINTS.elimination} points per elimination, {POINTS.objective} per errand, {POINTS.allObjectives} for finishing the list, and {POINTS.goof} per goof-off ({POINTS.goofClose} near a rival). A miss or NPC hit costs {Math.abs(ASSASSIN_POINTS.miss)}.</p>
        <div className="foot">
          {host ? <div className="row">
            <button className="btn big" onClick={() => void actions.start()}>Next round</button>
            <button className="btn plain" onClick={() => actions.toLobby()}>Back to lobby</button>
          </div> : <p className="note">Waiting for the host to start the next round.</p>}
        </div>
      </div>
    </section>
  );
}

export function RevealPanel() {
  const room = useApp((s) => s.room!);
  const reveal = useApp((s) => s.reveal);
  const me = useApp((s) => s.seat?.playerId);
  const spotlight = useApp((s) => s.spotlight);
  if (!reveal) return null;
  if (reveal.outcome === 'assassin') return <AssassinResults reveal={reveal} />;
  const host = room.players.find((p) => p.id === room.hostId);
  const isHost = room.hostId === me;
  const detectives = reveal.players.filter((p) => p.role === 'detective').map((p) => p.name);
  const several = detectives.length > 1;
  const survivors = reveal.players.filter((p) => p.fate === 'survived').length;
  const ranked = [...room.players].sort((a, b) => b.score - a.score);
  const practice = room.round?.practice;
  const here = room.players.filter((p) => p.connected).length;
  const short = here < room.minPlayers;
  const alone = here === 1 && short;
  const fullCircle = room.players.every((p) => p.detectiveCount > 0) && new Set(room.players.map((p) => p.detectiveCount)).size === 1;

  return (
    <section className="reveal">
      <div className={`sign ${reveal.outcome}`}>
        <h1>{reveal.reason === 'all-caught' && several ? 'The detectives win' : HEADLINE[reveal.reason]}</h1>
        <p className="story">{story(reveal.reason, joinNames(detectives), several, survivors)}</p>
        <ol className="results">
          {reveal.players.map((p) => (
            <li key={p.id} className={`${p.fate} ${spotlight === p.id ? 'lit' : ''}`}>
              <div>
                <b>{p.name}{p.id === me && <i> (you)</i>}</b>
                <small>{fate(p)}</small>
                {p.award && <em><strong>{p.award.title}.</strong> {p.award.detail}</em>}
              </div>
              <span>+{p.points}</span>
            </li>
          ))}
        </ol>
        {!practice && <h2>Scoreboard</h2>}
        {!practice && <ol className={`scores ${ranked.length > 5 ? 'many' : ''}`}>
          {ranked.map((p, i) => (
            <li key={p.id} className={i === 0 && p.score > 0 ? 'top' : ''}>
              <span>{p.name}</span>
              <b>{p.score}</b>
            </li>
          ))}
        </ol>}
        {fullCircle && <p className="note">Everyone has been a detective {ranked[0].detectiveCount === 1 ? 'once' : `${ranked[0].detectiveCount} times`}. A fine moment to crown {ranked[0].name}.</p>}
        <details>
          <summary>How points work</summary>
          <p>Undercover: {POINTS.objective} per errand, {POINTS.allObjectives} for the full list, {POINTS.survived} for not being caught, {POINTS.goof} for goofing off or {POINTS.goofClose} right by the detective, {POINTS.rescue} for each friend let out of jail. Detective: {POINTS.catch} per catch, {POINTS.cleanSweep} for catching everyone, {POINTS.spareGuess} for each guess to spare.</p>
        </details>
        <div className="foot">
          {isHost && alone && <Practice missing={room.minPlayers - here} />}
          {isHost ? (
            <div className="row">
              {!alone && <button className="btn big" onClick={() => void actions.start()} disabled={short}>{short ? `Need ${room.minPlayers} players` : 'Next round'}</button>}
              <button className="btn plain" onClick={() => actions.toLobby()}>Back to lobby</button>
            </div>
          ) : (
            <p className="note">Waiting for {host?.name ?? 'the host'} to start the next round.</p>
          )}
        </div>
      </div>
    </section>
  );
}
