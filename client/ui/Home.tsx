import { useState, type FormEvent } from 'react';
import { CODE_LENGTH, NAME_MAX, type GameMode } from '../../shared/constants';
import { sound } from '../game/sound';
import { actions, cleanCode, invitedRoom, lastSeat, savedName } from '../net';
import { useApp } from '../store';

export function Logo() {
  // One letter never quite manages it.
  return (
    <h1 className="logo" aria-label="Blend In">
      {'Blend In'.split('').map((c, i) => <span key={i} aria-hidden className={i === 3 ? 'odd' : undefined}>{c === ' ' ? '\u00a0' : c}</span>)}
    </h1>
  );
}

export function Home() {
  const link = useApp((s) => s.link);
  const message = useApp((s) => s.message);
  const [name, setName] = useState(savedName);
  const [mode, setMode] = useState<GameMode>('blend-in');
  const [invited, setInvited] = useState(invitedRoom);
  const [code, setCode] = useState(invited);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [last] = useState(lastSeat);
  const touch = useApp((s) => s.touch);
  const online = link === 'online';

  const go = async (what: () => Promise<boolean>) => {
    sound.click();
    setHint('');
    if (!name.trim()) return setHint('Pick a nickname first.');
    setBusy(true);
    await what();
    setBusy(false);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== CODE_LENGTH) return setHint(`Room codes have ${CODE_LENGTH} characters.`);
    void go(() => actions.join(name, code));
  };

  return (
    <section className="home">
      <Logo />
      <p className="lede">{mode === 'assassin' ? 'Everyone is hiding in the same crowd. Find your opponents and make your shots count.' : 'One of you is the detective. The rest of you are nobody in particular. Try to keep it that way.'}</p>
      <form className="sign" onSubmit={join}>
        <label className="field">
          <span>Your nickname</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} autoFocus={!touch} autoComplete="off" spellCheck={false} name="nickname" enterKeyHint="done" />
        </label>
        {invited ? (
          <>
            <button className="btn big" disabled={!online || busy}>Join room {invited}</button>
            <button type="button" className="link" onClick={() => { setInvited(''); setCode(''); }}>Use a different room</button>
          </>
        ) : (
          <>
            <div className="maps mode-picker" role="group" aria-label="Game mode">
              <button type="button" aria-pressed={mode === 'blend-in'} onClick={() => setMode('blend-in')}>Blend In</button>
              <button type="button" aria-pressed={mode === 'assassin'} onClick={() => setMode('assassin')}>Assassin</button>
            </div>
            <button type="button" className="btn big" disabled={!online || busy} onClick={() => void go(() => actions.create(name, mode))}>Create a room</button>
            <div className="joinrow">
              <label className="field">
                <span>Or join with a code</span>
                <input className="code" value={code} onChange={(e) => setCode(cleanCode(e.target.value))} autoComplete="off" spellCheck={false} name="code" autoCapitalize="characters" enterKeyHint="go" />
              </label>
              <button className="btn plain" disabled={!online || busy}>Join</button>
            </div>
          </>
        )}
        {(hint || message) && <p className="error" role="alert">{hint || message}</p>}
        {!online && <p className="note">Waking up the game server. This can take up to a minute.</p>}
        {last && online && (!invited || invited === last.code) && (
          <button type="button" className="link" onClick={() => void actions.rejoin(last)}>Return to {last.code}{last.name ? ` as ${last.name}` : ''}</button>
        )}
      </form>
    </section>
  );
}
