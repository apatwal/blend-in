import { useEffect, useRef, useState } from 'react';
import { Engine } from '../game/engine';
import { sound } from '../game/sound';
import { actions } from '../net';
import { setState, toast, useApp } from '../store';
import { Home } from './Home';
import { Hud } from './Hud';
import { Lobby } from './Lobby';
import { RevealPanel } from './Reveal';

function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const steering = useApp((s) => s.touch && (s.room?.phase === 'playing' || (s.room?.phase === 'countdown' && s.role.role !== 'detective')));
  const teach = useApp((s) => !s.learned.has('walk'));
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
      <div className={`steer ${steering ? 'on' : ''} ${teach ? 'teach' : ''}`} aria-hidden><div className="stick" ref={stick} /></div>
      {failed && <p className="fatal">Blend In needs WebGL. Turn on hardware acceleration in your browser settings, then reload.</p>}
    </>
  );
}

/** Phones only have room for a picture on the buttons in the corner. */
const ICONS = {
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  silence: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  grow: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
};
const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICONS[name]} /></svg>
);

/** Gets rid of the browser's own bars, where a page may ask for that. iPhones only do it for apps on the home screen. */
function FullScreen() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {});
  return <button className="chip icon" onClick={toggle} aria-label="Full screen" aria-pressed={full}><Icon name={full ? 'shrink' : 'grow'} /></button>;
}

/** Swiping in from the edge means "back" to a phone, and that is where the walking thumb is. During a round it does nothing. */
function useNoWayBack() {
  const inRound = useApp((s) => s.touch && (s.room?.phase === 'countdown' || s.room?.phase === 'playing'));
  useEffect(() => {
    if (!inRound) return;
    // An extra page to go back from. One is enough for the whole visit.
    const stay = () => { if (!history.state?.round) history.pushState({ round: true }, ''); };
    stay();
    const back = () => {
      stay();
      toast('Still here! To get out, press Leave.');
    };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, [inRound]);
}

function Corner() {
  const inRoom = useApp((s) => !!s.room);
  const phase = useApp((s) => s.room?.phase);
  const [muted, setMuted] = useState(sound.muted);
  const [asking, setAsking] = useState(false);
  const touch = useApp((s) => s.touch);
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
      {touch && <FullScreen />}
      {touch
        ? <button className="chip icon" onClick={toggle} aria-label="Sound" aria-pressed={!muted}><Icon name={muted ? 'silence' : 'sound'} /></button>
        : <button className="chip" onClick={toggle} aria-pressed={!muted}>{muted ? 'Sound off' : 'Sound on'}</button>}
      {inRoom && <button className={`chip ${asking ? 'sure' : ''}`} onClick={leave}>{!asking ? 'Leave' : touch ? 'Leave?' : 'Leave this round?'}</button>}
    </div>
  );
}

export function App() {
  const phase = useApp((s) => s.room?.phase);
  const link = useApp((s) => s.link);
  const resuming = useApp((s) => s.resuming);
  const seated = useApp((s) => !!s.seat);
  const toasts = useApp((s) => s.toasts);
  useNoWayBack();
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
