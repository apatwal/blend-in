/** What a character is visibly doing. This is all anyone is ever told about a character. */
export const Act = {
  Idle: 0,
  Walk: 1,
  Sit: 2,
  Sip: 3,
  Reach: 4,
  Toss: 5,
  Look: 6,
  Bend: 7,
  Dance: 8,
  Play: 9,
  Startled: 10,
  Cheer: 11,
  Goof: 12,
  Run: 13,
  Vent: 14,
  /** Holding somebody overhead, standing and walking. */
  Carry: 15,
  Haul: 16,
  /** Being held, thrown, and flat on the floor after that. */
  Held: 17,
  Fly: 18,
  Down: 19,
  /** Busy with something, hands in front. */
  Stand: 20,
} as const;
export type Act = (typeof Act)[keyof typeof Act];

/** Whether this is somebody using one of the places to do things. */
export const isBusy = (act: Act) => (act >= Act.Sit && act <= Act.Play) || act === Act.Stand;

export interface KindInfo {
  /** Shown in the prompt and the objective list. */
  label: string;
  /** Short name for the on-map marker. */
  place: string;
  act: Act;
  /** Seconds until the activity counts as done. Identical for NPCs and players. */
  duration: number;
  /** Seated activities continue until the character gets up. */
  seated?: boolean;
}

export const KINDS = {
  order: { label: 'Order at the café window', place: 'Café window', act: Act.Reach, duration: 3.5 },
  coffee: { label: 'Sip a coffee at a café table', place: 'Café tables', act: Act.Sip, duration: 5, seated: true },
  bench: { label: 'Rest on a bench', place: 'Bench', act: Act.Sit, duration: 5, seated: true },
  coin: { label: 'Toss a coin in the fountain', place: 'Fountain', act: Act.Toss, duration: 3 },
  window: { label: 'Do some window-shopping', place: 'Shop window', act: Act.Look, duration: 4 },
  post: { label: 'Post a letter', place: 'Postbox', act: Act.Reach, duration: 3 },
  fruit: { label: 'Squeeze the fruit', place: 'Fruit stall', act: Act.Reach, duration: 4 },
  flowers: { label: 'Smell the flowers', place: 'Flower cart', act: Act.Bend, duration: 3.5 },
  notice: { label: 'Read the notice board', place: 'Notice board', act: Act.Look, duration: 4.5 },
  dance: { label: 'Dance by the gramophone', place: 'Gramophone', act: Act.Dance, duration: 5 },
  telescope: { label: 'Peek through a telescope', place: 'Telescope', act: Act.Bend, duration: 4 },
  ducks: { label: 'Feed the ducks', place: 'Duck pond', act: Act.Toss, duration: 4 },
  tulips: { label: 'Tend the tulips', place: 'Tulip bed', act: Act.Bend, duration: 4 },
  drink: { label: 'Take a drink of water', place: 'Drinking water', act: Act.Bend, duration: 3 },
  chess: { label: 'Make a move at chess', place: 'Chess table', act: Act.Play, duration: 5, seated: true },
  icecream: { label: 'Buy an ice cream', place: 'Ice cream cart', act: Act.Reach, duration: 3.5 },

  // --- South Brunswick High ---
  locker: { label: 'Rummage in a locker', place: 'Lockers', act: Act.Reach, duration: 3.5 },
  lesson: { label: 'Sit through a lesson', place: 'Classroom', act: Act.Play, duration: 5, seated: true },
  board: { label: 'Write on the whiteboard', place: 'Whiteboard', act: Act.Reach, duration: 4 },
  lab: { label: 'Do a science experiment', place: 'Science lab', act: Act.Bend, duration: 4 },
  shelf: { label: 'Find a library book', place: 'Bookshelves', act: Act.Look, duration: 4 },
  reading: { label: 'Read in the library', place: 'Reading table', act: Act.Play, duration: 5, seated: true },
  essay: { label: 'Type up an essay', place: 'Computers', act: Act.Play, duration: 5, seated: true },
  lunch: { label: 'Eat lunch', place: 'Lunch table', act: Act.Sip, duration: 5, seated: true },
  lunchline: { label: 'Get food from the counter', place: 'Lunch counter', act: Act.Reach, duration: 3.5 },
  vending: { label: 'Buy a snack from the machine', place: 'Vending machine', act: Act.Reach, duration: 3.5 },
  trophies: { label: 'Admire the trophies', place: 'Trophy case', act: Act.Look, duration: 4 },
  viking: { label: 'Rub the Viking’s shield for luck', place: 'Viking statue', act: Act.Reach, duration: 3 },
  freethrow: { label: 'Shoot a free throw', place: 'Basketball hoop', act: Act.Toss, duration: 4 },
  bleachers: { label: 'Sit on the bleachers', place: 'Bleachers', act: Act.Sit, duration: 5, seated: true },
  rally: { label: 'Dance at the pep rally', place: 'Pep rally', act: Act.Dance, duration: 5 },

  // --- Museum of Odd Art ---
  portrait: { label: 'Stare back at a portrait', place: 'Portraits', act: Act.Look, duration: 4.5 },
  abstract: { label: 'Make sense of the abstract art', place: 'Abstract art', act: Act.Look, duration: 4.5 },
  mural: { label: 'Take in the giant mural', place: 'Giant mural', act: Act.Look, duration: 5 },
  statue: { label: 'Admire a statue', place: 'Statues', act: Act.Look, duration: 4 },
  sketch: { label: 'Sketch at an easel', place: 'Easels', act: Act.Play, duration: 5, seated: true },
  lights: { label: 'Dance on the light floor', place: 'Light floor', act: Act.Dance, duration: 5 },
  bones: { label: 'Touch a dinosaur bone', place: 'Dinosaur', act: Act.Reach, duration: 3.5 },
  mummy: { label: 'Peer into the sarcophagus', place: 'Sarcophagus', act: Act.Bend, duration: 4 },
  vase: { label: 'Squint at an old vase', place: 'Old vases', act: Act.Bend, duration: 4 },
  ticket: { label: 'Buy a ticket', place: 'Ticket desk', act: Act.Reach, duration: 3.5 },
  gifts: { label: 'Browse the gift shop', place: 'Gift shop', act: Act.Reach, duration: 4 },
  guestbook: { label: 'Sign the guest book', place: 'Guest book', act: Act.Bend, duration: 3.5 },
  donate: { label: 'Drop a coin in the donation box', place: 'Donation box', act: Act.Toss, duration: 3 },
  cake: { label: 'Choose a slice of cake', place: 'Cake counter', act: Act.Reach, duration: 3.5 },

  // --- The Grand Gallery ---
  masters: { label: 'Admire the old masters', place: 'Renaissance Hall', act: Act.Look, duration: 4.5 },
  modern: { label: 'Nod at the modern art', place: 'Modern art', act: Act.Look, duration: 4.5 },
  discus: { label: 'Examine the discus thrower', place: 'Discus thrower', act: Act.Look, duration: 4 },
  bronze: { label: 'Size up the bronze warrior', place: 'Bronze warrior', act: Act.Look, duration: 4 },
  giant: { label: 'Gaze at the purple giants', place: 'Purple giants', act: Act.Look, duration: 4 },
  urinal: { label: 'Use the washroom', place: 'Washroom', act: Act.Stand, duration: 5 },
  wash: { label: 'Wash your hands', place: 'Sinks', act: Act.Reach, duration: 3 },
  bar: { label: 'Order something green', place: 'Bar', act: Act.Reach, duration: 3.5 },
  banana: { label: 'Sit in a banana chair', place: 'Banana chairs', act: Act.Sit, duration: 5, seated: true },
  disco: { label: 'Dance under the disco ball', place: 'Dance floor', act: Act.Dance, duration: 5 },
  crate: { label: 'Peek inside a crate', place: 'Storage', act: Act.Bend, duration: 4 },
  files: { label: 'Go through the files', place: 'Filing cabinets', act: Act.Reach, duration: 4 },
  cctv: { label: 'Watch the security cameras', place: 'Security desk', act: Act.Play, duration: 5, seated: true },

  // --- Outside the jails. Doing these lets everybody out. ---
  manny: { label: 'Peek into Manny’s Room', place: 'Manny’s Room', act: Act.Look, duration: 4 },
  bandstand: { label: 'Peek into the bandstand', place: 'Bandstand', act: Act.Look, duration: 4 },
  exhibit: { label: 'Study the living exhibit', place: 'Display case', act: Act.Look, duration: 4 },
  holding: { label: 'Peek into the holding cell', place: 'Holding cell', act: Act.Look, duration: 4 },
} as const satisfies Record<string, KindInfo>;
export type Kind = keyof typeof KINDS;
export const KIND_LIST = Object.keys(KINDS) as Kind[];
export const kindInfo = (k: Kind): KindInfo => KINDS[k];

/** A single place where one character at a time can do an activity. */
export interface Slot {
  id: number;
  kind: Kind;
  /** Where the character stands before starting and after finishing. Always walkable. */
  x: number;
  z: number;
  /** Where the character is while doing it (on the seat, for seated activities). */
  px: number;
  pz: number;
  /** Facing, radians: direction (cos h, sin h) in the (x, z) plane. */
  h: number;
}

/** One end of the crawlspace that detectives use. They all lead to each other. */
export interface Vent {
  /** Where it comes out, in the middle of a sentence. */
  name: string;
  x: number;
  z: number;
}

/** Which model to draw. Each map's scenery knows its own set. */
export type PropType =
  | 'cafe' | 'books' | 'florist' | 'toys' | 'tower' | 'postoffice' | 'grocer' | 'cinema'
  | 'fountain' | 'bench' | 'cafeTable' | 'chessTable' | 'notice' | 'gramophone' | 'telescope'
  | 'pond' | 'tree' | 'tulips' | 'tap' | 'icecream' | 'postbox' | 'fruit' | 'flowers'
  | 'lamp' | 'hedge' | 'planter' | 'bandstand'
  | 'wall' | 'bars' | 'glass' | 'lockers' | 'desk' | 'teacher' | 'whiteboard' | 'labTable' | 'cabinet' | 'bookcase' | 'readingTable'
  | 'lintel' | 'arch' | 'column' | 'picture' | 'mural' | 'knot' | 'statue' | 'easel' | 'displayCase' | 'lightFloor' | 'speaker' | 'dinosaur' | 'sarcophagus'
  | 'vases' | 'ticketDesk' | 'giftShelf' | 'giftTable' | 'guestbook' | 'donationBox' | 'cakeCounter'
  | 'computer' | 'lunchTable' | 'counter' | 'vending' | 'trophyCase' | 'viking' | 'hoop' | 'bleachers' | 'boombox' | 'couch' | 'plant'
  | 'rail' | 'partition' | 'rug' | 'discus' | 'bronze' | 'marble' | 'giant' | 'urinals' | 'stalls' | 'sinks' | 'discoBar' | 'bananaChair' | 'discoFloor' | 'crate' | 'monitors';

export interface Prop {
  type: PropType;
  x: number;
  z: number;
  /** Quarter turns; 0 faces +z. */
  turn: number;
  w: number;
  d: number;
}

/** Part of the floor that is not at street level: flat, or sloping evenly from one end to the other. Never one above another. */
export interface Floor {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Height at the western or northern end, and at the other one. */
  from: number;
  to: number;
  along: 'x' | 'z';
}
/** Height of the floor at a point. Later entries lie on top of earlier ones. */
export function heightAt(floors: readonly Floor[], x: number, z: number): number {
  for (let i = floors.length - 1; i >= 0; i--) {
    const f = floors[i];
    if (Math.abs(x - f.x) > f.w / 2 || Math.abs(z - f.z) > f.d / 2) continue;
    const t = f.along === 'x' ? (x - f.x) / f.w + 0.5 : (z - f.z) / f.d + 0.5;
    return f.from + (f.to - f.from) * t;
  }
  return 0;
}

/** Something too tall to see past. Cameras stop at it, and so do detectives. */
export interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Bottom and top, in metres. */
  lo: number;
  hi: number;
  /** People can see through it, like bars or glass. Cameras still stop. */
  clear?: boolean;
}
/** How tall such things are. Walls reach the ceiling and are not listed. */
export const TALL: Partial<Record<PropType, number>> = {
  tower: 9, cafe: 5, books: 6, florist: 4.6, toys: 5.6, postoffice: 5.4, grocer: 4.8, cinema: 6.4,
  lockers: 1.95, cabinet: 1.95, bookcase: 2.6, vending: 2.2, giftShelf: 2.1, speaker: 2, bars: 3, glass: 3.2,
  partition: 3, stalls: 2.3, marble: 2.4, bronze: 2.6,
};

export type Collider = { x: number; z: number; w: number; d: number } | { x: number; z: number; r: number };
