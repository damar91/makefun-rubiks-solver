// cube.ts — cubie model of the 3x3x3 cube in the notation of this bounty.
//
// Facelet strings use Kociemba's order (faces U, R, F, D, L, B, nine facelets
// each, row by row as seen from outside). Corners are numbered
// URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB and edges
// UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR.
// A move is an integer 0..17: face * 3 + power, power 0 = clockwise quarter,
// 1 = half, 2 = counter-clockwise quarter (half-turn metric).
//
// The six face-turn tables below (TURN) were computed from a 3D sticker
// model of the cube (each sticker a surface position plus an outward normal,
// face turns as -90 degree rotations about the face normal) and cross-checked
// against the facelet geometry of the notation; they are data, not code.

export const FACE_NAMES = 'URFDLB';

export interface CubieCube {
  cp: number[]; // corner permutation, 8
  co: number[]; // corner orientation, 8, values 0..2
  ep: number[]; // edge permutation, 12
  eo: number[]; // edge orientation, 12, values 0..1
}

export function solvedCube(): CubieCube {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function cloneCube(c: CubieCube): CubieCube {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

/** The six clockwise face turns as cubie permutations/orientation deltas. */
export const TURN: CubieCube[] = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

/** In-place: c := c * m (apply the cubie transform m after c), corners only. */
export function multiplyCorners(c: CubieCube, m: CubieCube): void {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    cp[to] = c.cp[from];
    co[to] = (c.co[from] + m.co[to]) % 3;
  }
  c.cp = cp;
  c.co = co;
}

/** In-place: c := c * m, edges only. */
export function multiplyEdges(c: CubieCube, m: CubieCube): void {
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    ep[to] = c.ep[from];
    eo[to] = (c.eo[from] + m.eo[to]) % 2;
  }
  c.ep = ep;
  c.eo = eo;
}

/** Apply move `mv` (0..17) to c in place. */
export function applyMove(c: CubieCube, mv: number): void {
  const face = TURN[(mv / 3) | 0];
  const times = (mv % 3) + 1;
  for (let k = 0; k < times; k++) {
    multiplyCorners(c, face);
    multiplyEdges(c, face);
  }
}

export function applyMoves(c: CubieCube, moves: readonly number[]): void {
  for (const mv of moves) applyMove(c, mv);
}

export function isSolved(c: CubieCube): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

/** The inverse cube: applying it after c (or c after it) yields the identity. */
export function inverseCube(c: CubieCube): CubieCube {
  const inv = solvedCube();
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = c.eo[i]; // -x == x (mod 2)
  }
  return inv;
}

/** Invert a move sequence: reverse order, invert each move. */
export function invertMoves(moves: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const face = (moves[i] / 3) | 0;
    const p = moves[i] % 3;
    out.push(face * 3 + (p === 1 ? 1 : 2 - p));
  }
  return out;
}

/**
 * Merge adjacent turns of the same face (e.g. R followed by R2 becomes R'),
 * dropping pairs that cancel. Never increases the length.
 */
export function simplifyMoves(moves: readonly number[]): number[] {
  const stack: number[] = [];
  for (const mv of moves) {
    const face = (mv / 3) | 0;
    const power = (mv % 3) + 1; // quarter turns clockwise: 1, 2, 3
    if (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (((top / 3) | 0) === face) {
        const sum = ((top % 3) + 1 + power) % 4;
        stack.pop();
        if (sum !== 0) stack.push(face * 3 + (sum - 1));
        continue;
      }
    }
    stack.push(mv);
  }
  return stack;
}

// --- facelet conversion -------------------------------------------------

const faceletIndex = (face: string, n: number): number => 9 * FACE_NAMES.indexOf(face) + n - 1;

// Facelets of each corner position, in the order of CORNER_COLORS entries.
const CORNER_FACELETS: number[][] = [
  [faceletIndex('U', 9), faceletIndex('R', 1), faceletIndex('F', 3)],
  [faceletIndex('U', 7), faceletIndex('F', 1), faceletIndex('L', 3)],
  [faceletIndex('U', 1), faceletIndex('L', 1), faceletIndex('B', 3)],
  [faceletIndex('U', 3), faceletIndex('B', 1), faceletIndex('R', 3)],
  [faceletIndex('D', 3), faceletIndex('F', 9), faceletIndex('R', 7)],
  [faceletIndex('D', 1), faceletIndex('L', 9), faceletIndex('F', 7)],
  [faceletIndex('D', 7), faceletIndex('B', 9), faceletIndex('L', 7)],
  [faceletIndex('D', 9), faceletIndex('R', 9), faceletIndex('B', 7)],
];
const EDGE_FACELETS: number[][] = [
  [faceletIndex('U', 6), faceletIndex('R', 2)],
  [faceletIndex('U', 8), faceletIndex('F', 2)],
  [faceletIndex('U', 4), faceletIndex('L', 2)],
  [faceletIndex('U', 2), faceletIndex('B', 2)],
  [faceletIndex('D', 6), faceletIndex('R', 8)],
  [faceletIndex('D', 2), faceletIndex('F', 8)],
  [faceletIndex('D', 4), faceletIndex('L', 8)],
  [faceletIndex('D', 8), faceletIndex('B', 8)],
  [faceletIndex('F', 6), faceletIndex('R', 4)],
  [faceletIndex('F', 4), faceletIndex('L', 6)],
  [faceletIndex('B', 6), faceletIndex('L', 4)],
  [faceletIndex('B', 4), faceletIndex('R', 6)],
];
const CORNER_COLORS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLORS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** Parse a 54-char facelet string into cubie form, or null if it names no cube. */
export function fromFacelets(s: string): CubieCube | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACE_NAMES[i]) return null;
  const c = solvedCube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELETS[i][ori]] !== 'U' && s[CORNER_FACELETS[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const first = s[CORNER_FACELETS[i][ori]];
    const second = s[CORNER_FACELETS[i][(ori + 1) % 3]];
    const third = s[CORNER_FACELETS[i][(ori + 2) % 3]];
    const j = CORNER_COLORS.findIndex((cc) => cc[0] === first && cc[1] === second && cc[2] === third);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELETS[i][0]];
    const b = s[EDGE_FACELETS[i][1]];
    let j = EDGE_COLORS.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLORS.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

export function moveName(mv: number): string {
  return FACE_NAMES[(mv / 3) | 0] + ['', '2', "'"][mv % 3];
}

export function movesToString(moves: readonly number[]): string {
  return moves.map(moveName).join(' ');
}

// --- whole-cube rotations (conjugation frames) ---------------------------
//
// A rotation moves the sticker on face X to face pi(X) and relabels colours
// by pi, so centres stay standard. Solving the rotated cube with the UD
// axis as the two-phase axis is equivalent to solving the original cube
// with its FB (rotX) or LR (rotZ) axis in that role; a rotated-frame
// solution maps back by applying invPi to each move's face. The perms were
// computed from the same 3D sticker model as TURN and verified against the
// cubie algebra (100 random scrambles per rotation).

export interface Rotation {
  /** perm[i] = index the facelet at i moves to. */
  perm: number[];
  /** pi[f] = face that face f's stickers move to (index into FACE_NAMES). */
  pi: string;
  /** invPi[f] = face whose stickers move to f. */
  invPi: string;
}

export const ROTATIONS: Rotation[] = [
  {
    // rotation about the R-L axis: the FB axis becomes the solver's UD axis
    perm: [18, 19, 20, 21, 22, 23, 24, 25, 26, 15, 12, 9, 16, 13, 10, 17, 14, 11, 27, 28, 29, 30, 31, 32, 33, 34, 35, 53, 52, 51, 50, 49, 48, 47, 46, 45, 38, 41, 44, 37, 40, 43, 36, 39, 42, 8, 7, 6, 5, 4, 3, 2, 1, 0],
    pi: 'FRDBLU',
    invPi: 'BRUFLD',
  },
  {
    // rotation about the F-B axis: the LR axis becomes the solver's UD axis
    perm: [11, 14, 17, 10, 13, 16, 9, 12, 15, 29, 32, 35, 28, 31, 34, 27, 30, 33, 20, 23, 26, 19, 22, 25, 18, 21, 24, 38, 41, 44, 37, 40, 43, 36, 39, 42, 2, 5, 8, 1, 4, 7, 0, 3, 6, 51, 48, 45, 52, 49, 46, 53, 50, 47],
    pi: 'RDFLUB',
    invPi: 'LUFRDB',
  },
];

/** Rotate a facelet string by a whole-cube rotation. */
export function rotateFacelets(s: string, rot: Rotation): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[rot.perm[i]] = rot.pi[FACE_NAMES.indexOf(s[i])];
  return out.join('');
}

/** Map moves made in the rotated frame back to the original frame. */
export function unmapMoves(moves: readonly number[], rot: Rotation): number[] {
  return moves.map((m) => FACE_NAMES.indexOf(rot.invPi[(m / 3) | 0]) * 3 + (m % 3));
}
