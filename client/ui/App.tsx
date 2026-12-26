import { useEffect, useRef, useState } from 'react';
import { Engine } from '../game/engine';
import { sound } from '../game/sound';
import { actions } from '../net';
import { setState, useApp } from '../store';
import { Home } from './Home';
import { Hud } from './Hud';
import { Lobby } from './Lobby';
import { RevealPanel } from './Reveal';

function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const steering = useApp((s) => s.touch && (s.room?.phase === 'playing' || (s.room?.phase === 'countdown' && s.role.role !== 'detective')));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let engine: Engine;
    try {
      engine = new Engine(host.current!, labels.current!, stick.current!);
    } catch (e) {
      console.error(e);
      setFailed(true);
      return;
    }
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { blendin: engine });
    return () => engine.dispose();
  }, []);
  return (
    <>
      <div className="stage" ref={host} />
      <div className="labels" ref={labels} aria-hidden />
      <div className={`steer ${steering ? 'on' : ''}`} aria-hidden><div className="stick" ref={stick} /></div>
      {failed && <p className="fatal">Blend In needs WebGL. Turn on hardware acceleration in your browser settings, then reload.</p>}
    </>
  );
}

function Corner() {
  const inRoom = useApp((s) => !!s.room);
  const phase = useApp((s) => s.room?.phase);
  const [muted, setMuted] = useState(sound.muted);
  const [asking, setAsking] = useState(false);
  const toggle = () => {
    sound.setMuted(!muted);
    setMuted(!muted);
  };
  const leave = () => {
    if (phase === 'lobby' || asking) {
      setAsking(false);
      actions.leave();
    } else {
      setAsking(true);
      setTimeout(() => setAsking(false), 3000);
    }
  };
  return (
    <div className="corner">
      <button className="chip" onClick={toggle} aria-pressed={!muted}>{muted ? 'Sound off' : 'Sound on'}</button>
      {inRoom && <button className="chip" onClick={leave}>{asking ? 'Leave this round?' : 'Leave'}</button>}
    </div>
  );
}

export function App() {
  const phase = useApp((s) => s.room?.phase);
  const link = useApp((s) => s.link);
  const resuming = useApp((s) => s.resuming);
  const seated = useApp((s) => !!s.seat);
  const toasts = useApp((s) => s.toasts);
  useEffect(() => {
    setState({ muted: sound.muted });
    // iOS leaves the page scrolled after its keyboard closes.
    const settle = () => scrollTo(0, 0);
    addEventListener('focusout', settle);
    return () => removeEventListener('focusout', settle);
  }, []);
  return (
    <>
      <Stage />
      <main>
        {!phase && !seated && !resuming && <Home />}
        {phase === 'lobby' && <Lobby />}
        {(phase === 'countdown' || phase === 'playing') && <Hud />}
        {phase === 'reveal' && <RevealPanel />}
      </main>
      <Corner />
      <div className="toasts" role="status">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.text}</div>)}
      </div>
      {seated && link !== 'online' && <div className="offline" role="alert">Connection lost. Getting you back in…</div>}
    </>
  );
}
