import { io, type Socket } from 'socket.io-client';
import { ASSASSIN_NPC_HIT_COOLDOWN, ASSASSIN_POINTS, CODE_LENGTH, NAME_MAX, type GameMode, type Settings } from '../shared/constants';
import { WORLDS } from '../shared/maps';
import type { ClientToServer, GameEvent, PracticeRole, Result, Seat, ServerToClient } from '../shared/protocol';
import { buzz } from './game/controls';
import { Live } from './game/live';
import { sound } from './game/sound';
import { getState, NO_ROLE, setState, toast } from './store';

const SEAT_KEY = 'blendin.seat';
const NAME_KEY = 'blendin.name';

const socket: Socket<ServerToClient, ClientToServer> = io(import.meta.env.VITE_SERVER_URL || undefined, {
  transports: ['websocket', 'polling'],
  tryAllTransports: true,
  reconnectionDelay: 500,
  reconnectionDelayMax: 3000,
});

export const live = new Live((seq, dir, press) => {
  if (socket.connected) socket.emit('input', seq, dir, press);
});

/** Things that happen in the square and need drawing, not storing. */
export type VisualEvent = GameEvent | { type: 'npc-hit'; x: number; z: number };
export const onGameEvent = new Set<(e: VisualEvent) => void>();

// A seat belongs to a tab: sessionStorage survives a reload, and lets several tabs be several players.
// The copy in localStorage only backs the "rejoin" offer after a tab was closed.
const read = (store: Storage): (Seat & { name?: string }) | null => {
  try {
    return JSON.parse(store.getItem(SEAT_KEY) ?? 'null');
  } catch {
    return null;
  }
};
const forget = () => {
  sessionStorage.removeItem(SEAT_KEY);
  setState({ seat: null, room: null, role: NO_ROLE, reveal: null, resuming: false, prompt: null, progress: null, spotlight: null });
  live.reset();
};
/** Keeps the address bar shareable while in a room. */
const showRoomInUrl = (code: string | null) => {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  history.replaceState(null, '', url);
};
const sit = (r: Result<Seat>, name?: string): boolean => {
  if (!r.ok) {
    setState({ message: r.error });
    return false;
  }
  const seat: Seat = { code: r.code, token: r.token, playerId: r.playerId };
  sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
  localStorage.setItem(SEAT_KEY, JSON.stringify({ ...seat, name: name ?? read(localStorage)?.name }));
  if (name) localStorage.setItem(NAME_KEY, name);
  showRoomInUrl(seat.code);
  setState({ seat, message: '', resuming: false });
  return true;
};

export const savedName = () => localStorage.getItem(NAME_KEY) ?? '';
export const invitedRoom = () => cleanCode(new URLSearchParams(location.search).get('room') ?? '');
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
export const inviteLink = (code: string) => `${location.origin}${location.pathname}?room=${code}`;
/** A seat from a tab that was closed, offered as "rejoin". */
export const lastSeat = () => read(localStorage);

socket.on('connect', () => {
  setState({ link: 'online' });
  const seat = getState().seat ?? read(sessionStorage);
  if (!seat) return;
  setState({ resuming: true });
  socket.emit('resume', { code: seat.code, token: seat.token, takeover: true }, (r) => {
    if (!sit(r)) forget();
  });
});
socket.on('disconnect', () => {
  setState({ link: 'offline' });
  live.reset();
});
socket.on('connect_error', () => setState({ link: 'offline' }));

socket.on('room', (room) => {
  const before = getState().room;
  if (room.round?.number !== before?.round?.number) {
    live.reset();
    setState({ room, timeLeft: room.phase === 'playing' ? room.settings.duration : 0, respawn: 0, roundScore: 0, shotWait: 0 });
  } else setState({ room });
  live.world = WORLDS[room.round?.map ?? room.settings.map];
  if (before && room.players.length > before.players.length) sound.join();
  if (before?.phase !== room.phase) {
    if (room.phase === 'countdown') sound.roundStart();
    if (room.phase === 'playing' && before) {
      sound.go();
      buzz(60);
    }
  }
});
socket.on('role', (role) => {
  setState({ role, prompt: null, progress: null, target: 'none' });
});
socket.on('snap', (data, self) => {
  const state = getState();
  live.onSnapshot(data, self, performance.now(), state.role.role);
  const timeLeft = Math.ceil(live.timeLeft);
  const { room } = state;
  if (!room) return;
  if (room.mode === 'assassin' && self) {
    const respawn = Math.ceil(live.respawn);
    const roundScore = self[20] ?? 0;
    const shotWait = Math.ceil(self[21] ?? 0);
    if (respawn !== state.respawn || roundScore !== state.roundScore || shotWait !== state.shotWait) setState({ respawn, roundScore, shotWait });
  }
  if (timeLeft === state.timeLeft) return;
  setState({ timeLeft });
  if (room.phase === 'countdown' && timeLeft <= 3 && timeLeft > 0) sound.beep();
  if (room.phase === 'playing' && timeLeft <= 10 && timeLeft > 0) sound.tick();
});
socket.on('objective', (index) => {
  const { role } = getState();
  setState({ role: { ...role, objectives: role.objectives.map((o, i) => (i === index ? { ...o, done: true } : o)) } });
  sound.objective();
  buzz([20, 50, 30]);
});
const jail = () => WORLDS[getState().room!.settings.map].jail;
export const joinNames = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
socket.on('rescued', (points) => toast(`+${points} for the rescue. Now scatter!`, 'good'));
socket.on('goofed', (points) => {
  buzz([25, 40, 25, 40, 25]);
  if (getState().role.role === 'assassin') sound.goof(false);
  toast(points ? `+${points} for cheek. Now run!` : 'You cracked up! Run!', points ? 'good' : 'bad');
});
socket.on('reveal', (reveal) => {
  setState({ reveal, spotlight: null, prompt: null, progress: null });
  if (!reveal) return;
  const mine = reveal.players.find((p) => p.id === getState().seat?.playerId);
  const won = !mine || (reveal.outcome === 'assassin'
    ? mine.points === reveal.players[0]?.points
    : reveal.outcome === 'cancelled' || (mine.role === 'detective') === (reveal.outcome === 'detective'));
  setTimeout(() => (won ? sound.win() : sound.lose()), 500);
});
socket.on('shot', ({ volume, result, alert }) => {
  sound.shot(volume);
  if (alert) for (const f of onGameEvent) f({ type: 'npc-hit', ...alert });
  if (result === 'elimination') toast(`+${ASSASSIN_POINTS.elimination} · Opponent eliminated`, 'good');
  else if (result === 'npc-hit') {
    setState({ shotWait: ASSASSIN_NPC_HIT_COOLDOWN });
    toast(`${ASSASSIN_POINTS.miss} · NPC hit. Shoot again in ${ASSASSIN_NPC_HIT_COOLDOWN}s.`, 'bad');
  }
  else if (result === 'miss') toast(`${ASSASSIN_POINTS.miss} · Miss`, 'bad');
  else if (result === 'down') toast('You were eliminated', 'bad');
});
socket.on('event', (e) => {
  for (const f of onGameEvent) f(e);
  if (e.type === 'notice') toast(e.text);
  else if (e.type === 'goof') {
    const { role } = getState().role;
    sound.goof(role === 'detective' || role === 'assassin');
  }
  else if (e.type === 'vent') return;
  else if (e.type === 'jailed') {
    toast(`${joinNames(e.names)} ${e.names.length > 1 ? 'are' : 'is'} in ${jail().name}.`);
    sound.locked();
  } else if (e.type === 'escape') {
    toast(e.how === 'rescued' ? `Jailbreak! ${joinNames(e.names)} got out!` : e.how === 'camped' ? `Too much hanging about, so ${jail().keeper} let ${joinNames(e.names)} out.` : `${joinNames(e.names)} slipped away!`, getState().role.role === 'detective' ? 'bad' : 'good');
    sound.jailbreak();
  } else if (e.hit) {
    const { seat, role } = getState();
    if (e.entity === role.entity) buzz([90, 60, 90, 60, 220]);
    else if (e.by === seat?.playerId) buzz([30, 40, 90]);
    toast(e.by === seat?.playerId ? `You caught ${e.name}!` : `${e.name} was caught!`, 'good');
    sound.caught();
  } else {
    toast('Wrong! That was just an NPC.', 'bad');
    sound.wrong();
    if (e.by === getState().seat?.playerId) buzz(160);
  }
});
socket.on('closed', (reason) => {
  forget();
  showRoomInUrl(null);
  setState({ message: reason });
});

// Phones freeze a page in the background, and its connection can be dead long before anyone notices.
// On return, ask for our seat again: no answer means it is time to reconnect.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    return;
  }
  const { seat } = getState();
  if (!seat || Date.now() - hiddenAt < 3000) return;
  if (!socket.connected) {
    socket.connect();
    return;
  }
  socket.timeout(1500).emit('resume', { code: seat.code, token: seat.token, takeover: true }, (err: Error | null, r?: Result<Seat>) => {
    if (err) socket.disconnect().connect();
    else if (r && !sit(r)) forget();
  });
});

export const actions = {
  async create(name: string, mode: GameMode = 'blend-in') {
    const r = await request<Seat>((cb) => socket.emit('create', { name, mode }, cb));
    return sit(r, name.trim().slice(0, NAME_MAX));
  },
  async join(name: string, code: string) {
    const r = await request<Seat>((cb) => socket.emit('join', { name, code }, cb));
    return sit(r, name.trim().slice(0, NAME_MAX));
  },
  async rejoin(seat: Seat) {
    const r = await request<Seat>((cb) => socket.emit('resume', { code: seat.code, token: seat.token, takeover: false }, cb));
    if (!r.ok) localStorage.removeItem(SEAT_KEY);
    return sit(r);
  },
  leave() {
    socket.emit('leave');
    localStorage.removeItem(SEAT_KEY);
    showRoomInUrl(null);
    forget();
  },
  ready: (ready: boolean) => socket.emit('ready', ready),
  settings: (s: Partial<Settings>) => socket.emit('settings', s),
  async start() {
    const r = await request((cb) => socket.emit('start', cb));
    if (!r.ok) toast(r.error, 'bad');
  },
  async practice(as: PracticeRole) {
    const r = await request((cb) => socket.emit('practice', as, cb));
    if (!r.ok) toast(r.error, 'bad');
  },
  toLobby: () => socket.emit('toLobby'),
  kick: (id: string) => socket.emit('kick', id),
  async vent(to: number) {
    const r = await request((cb) => socket.emit('vent', to, cb));
    if (!r.ok) toast(r.error, 'bad');
  },
  async tag(entity: number) {
    const r = await request((cb) => socket.emit('tag', entity, cb));
    if (!r.ok) toast(r.error, 'bad');
  },
  async shoot(yaw: number, pitch: number) {
    const r = await request((cb) => socket.emit('shoot', yaw, pitch, cb));
    if (!r.ok) toast(r.error, 'bad');
  },
};

function request<T = object>(send: (cb: (r: Result<T>) => void) => void): Promise<Result<T>> {
  return new Promise((resolve) => {
    if (!socket.connected) return resolve({ ok: false, error: 'Not connected to the server yet. Give it a few seconds.' });
    const timer = setTimeout(() => resolve({ ok: false, error: 'The server did not answer. Try again.' }), 8000);
    send((r) => {
      clearTimeout(timer);
      resolve(r);
    });
  });
}
