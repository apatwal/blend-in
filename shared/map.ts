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
} as const;
export type Act = (typeof Act)[keyof typeof Act];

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
  manny: { label: 'Peek into Manny’s Room', place: 'Manny’s Room', act: Act.Look, duration: 4 },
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

/** Which model to draw. Each map's scenery knows its own set. */
export type PropType =
  | 'cafe' | 'books' | 'florist' | 'toys' | 'tower' | 'postoffice' | 'grocer' | 'cinema'
  | 'fountain' | 'bench' | 'cafeTable' | 'chessTable' | 'notice' | 'gramophone' | 'telescope'
  | 'pond' | 'tree' | 'tulips' | 'tap' | 'icecream' | 'postbox' | 'fruit' | 'flowers'
  | 'lamp' | 'hedge' | 'planter'
  | 'wall' | 'bars' | 'lockers' | 'desk' | 'teacher' | 'whiteboard' | 'labTable' | 'cabinet' | 'bookcase' | 'readingTable'
  | 'computer' | 'lunchTable' | 'counter' | 'vending' | 'trophyCase' | 'viking' | 'hoop' | 'bleachers' | 'boombox' | 'couch' | 'plant';

export interface Prop {
  type: PropType;
  x: number;
  z: number;
  /** Quarter turns; 0 faces +z. */
  turn: number;
  w: number;
  d: number;
}

export type Collider = { x: number; z: number; w: number; d: number } | { x: number; z: number; r: number };
