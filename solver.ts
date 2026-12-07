// solver.ts — a two-phase (Kociemba) solver written for this entry.
//
// Phase 1 reduces the cube to the subgroup <U, D, R2, F2, L2, B2> using the
// coordinates twist (3^7), flip (2^11) and slice (the position set of the
// four middle-slice edges, C(12,4)). Phase 2 solves inside the subgroup with
// the corner permutation (URF..DLF), the U/D edge permutation (UR..DF), the
// slice-edge permutation and the permutation parity. Coordinate move tables
// are built once from the cubie model in cube.ts; pruning tables are built
// by breadth-first search. The search is anytime: it enumerates phase-1
// prefixes by increasing length, solves phase 2 for each, and keeps the
// shortest complete solution seen until its deadline, reporting every
// improvement through a callback so the caller can persist it at once.

import {
  TURN, cloneCube, multiplyCorners, multiplyEdges, solvedCube,
} from './cube.ts';
import type { CubieCube } from './cube.ts';

// ---------------------------------------------------------------- helpers

function cnk(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
}
const FACT = [1, 1, 2, 6, 24, 120, 720];

/**
 * A permutation coordinate over one cubie kind: it ranks (a) which positions
 * of a scan order hold the cubies start..end, as a combinatorial number, and
 * (b) their order, as a Lehmer code; coordinate = a * k! + b.
 * The scan order is the position order the ranking walks: ascending for most
 * coordinates; descending for the slice edges, so that "slice edges home"
 * is exactly coordinate < 24 (combination part 0).
 */
class PermCoord {
  readonly size: number;
  private readonly scan: number[];
  private readonly start: number;
  private readonly k: number;
  private readonly permReversed: boolean;

  constructor(scanPositions: number[], start: number, end: number, permReversed = false) {
    this.scan = scanPositions;
    this.start = start;
    this.k = end - start + 1;
    this.permReversed = permReversed;
    this.size = cnk(scanPositions.length, this.k) * FACT[this.k];
  }

  /** Rank of the permutation array `perm` (entries outside start..end ignored). */
  get(perm: number[]): number {
    const { scan, start, k } = this;
    let a = 0;
    let seen = 0;
    const seq: number[] = [];
    for (let t = 0; t < scan.length; t++) {
      const v = perm[scan[t]];
      if (v >= start && v < start + k) {
        a += cnk(t, seen + 1);
        seen++;
        seq.push(v - start);
      }
    }
    if (seen !== k) return -1;
    if (this.permReversed) seq.reverse();
    let b = 0;
    const rest = Array.from({ length: k }, (_, i) => i);
    for (let j = 0; j < k; j++) {
      const idx = rest.indexOf(seq[j]);
      b = b * (k - j) + idx;
      rest.splice(idx, 1);
    }
    return a * FACT[k] + b;
  }

  /** Write a permutation array (length = full cubie count, -1 elsewhere) for a rank. */
  set(perm: number[], index: number): void {
    const { scan, start, k } = this;
    perm.fill(-1);
    let a = Math.floor(index / FACT[k]);
    let b = index % FACT[k];
    // unrank the position set, largest member first
    const chosen: number[] = new Array<number>(k);
    for (let i = k - 1; i >= 0; i--) {
      let t = i;
      while (cnk(t + 1, i + 1) <= a) t++;
      chosen[i] = t;
      a -= cnk(t, i + 1);
    }
    // unrank the Lehmer code; with permReversed the first Lehmer digit
    // belongs to the last position in scan order
    const rest = Array.from({ length: k }, (_, i) => start + i);
    for (let j = 0; j < k; j++) {
      const f = FACT[k - 1 - j];
      const d = Math.floor(b / f);
      b %= f;
      const at = this.permReversed ? chosen[k - 1 - j] : chosen[j];
      perm[scan[at]] = rest[d];
      rest.splice(d, 1);
    }
  }
}

// ---------------------------------------------------------------- coordinates

function twistGet(c: CubieCube): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
  return v;
}
function twistSet(c: CubieCube, v: number): void {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    const o = v % 3;
    v = Math.floor(v / 3);
    c.co[i] = o;
    parity += o;
  }
  c.co[7] = (3 - (parity % 3)) % 3;
}
function flipGet(c: CubieCube): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i];
  return v;
}
function flipSet(c: CubieCube, v: number): void {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const o = v % 2;
    v = Math.floor(v / 2);
    c.eo[i] = o;
    parity += o;
  }
  c.eo[11] = (2 - (parity % 2)) % 2;
}

const ASC8 = [0, 1, 2, 3, 4, 5, 6, 7];
const ASC12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const DESC12 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];

const frToBr = new PermCoord(DESC12, 8, 11, true); // 11880; slice = coord / 24, slice perm = coord % 24 (0 = home)
const urfToDlf = new PermCoord(ASC8, 0, 5); // corners, 20160
const urToDf = new PermCoord(ASC8, 0, 5); // U/D edges within U/D positions, 20160
const urToUl = new PermCoord(ASC12, 0, 2); // 1320
const ubToDf = new PermCoord(ASC12, 3, 5); // 1320
const urToUl8 = new PermCoord(ASC8, 0, 2); // 336, phase-2 merge only
const ubToDf8 = new PermCoord(ASC8, 3, 5); // 336, phase-2 merge only

export function cornerParity(c: CubieCube): number {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  return s % 2;
}

/** Phase-2 moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
export const MOVES2: readonly number[] = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Moves allowed after a move whose face is `last` (6 = none yet): never the
 *  same face twice, and opposite faces only in the order U<D? no: the second
 *  of an opposite pair must be the higher face (so D never follows U's pair
 *  order is fixed as: after face f, face f-3 is skipped). */
function nextMoves(last: number, phase2: boolean): Int8Array {
  const out: number[] = [];
  const all = phase2 ? MOVES2 : Array.from({ length: 18 }, (_, m) => m);
  for (const m of all) {
    const f = (m / 3) | 0;
    if (last !== 6 && (f === last || f === last - 3)) continue;
    out.push(m);
  }
  return Int8Array.from(out);
}
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, l) => nextMoves(l, false));
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, l) => nextMoves(l, true));

// ---------------------------------------------------------------- tables

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495; // combination part of frToBr
const N_SLICE_PERM = 24;

function buildMoveTable(
  size: number,
  setCoord: (c: CubieCube, idx: number) => void,
  getCoord: (c: CubieCube) => number,
  corners: boolean,
): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = solvedCube();
  for (let i = 0; i < size; i++) {
    setCoord(cube, i);
    for (let face = 0; face < 6; face++) {
      for (let k = 0; k < 3; k++) {
        if (corners) multiplyCorners(cube, TURN[face]); else multiplyEdges(cube, TURN[face]);
        table[i * 18 + face * 3 + k] = getCoord(cube);
      }
      if (corners) multiplyCorners(cube, TURN[face]); else multiplyEdges(cube, TURN[face]);
    }
  }
  return table;
}

/** Breadth-first distances from state 0; `step(state parts...)` is inlined per table below. */
function bfsPhase1(
  size: number,
  coordMove: Int32Array,
  coordOf: (s: number) => number,
  sliceOf: (s: number) => number,
  make: (coord: number, slice: number) => number,
): Uint8Array {
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  const qCoord = new Int32Array(size);
  const qSlice = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail] = 0;
  qCoord[tail] = 0;
  qSlice[tail] = 0;
  tail++;
  // sliceMove is filled by the caller into this shared array before BFS runs.
  const sliceMove = bfsPhase1.sliceMove;
  while (head < tail) {
    const s = queue[head];
    const coord = qCoord[head];
    const slice = qSlice[head];
    head++;
    const d = dist[s] + 1;
    const cBase = coord * 18;
    const sBase = slice * 18;
    for (let m = 0; m < 18; m++) {
      const nc = coordMove[cBase + m];
      const ns = sliceMove[sBase + m];
      const nState = make(nc, ns);
      if (dist[nState] === 255) {
        dist[nState] = d;
        queue[tail] = nState;
        qCoord[tail] = nc;
        qSlice[tail] = ns;
        tail++;
      }
    }
  }
  return dist;
}
// Assigned in initTables before the phase-1 BFS calls.
bfsPhase1.sliceMove = new Int32Array(0);

function bfsPhase2(
  size: number,
  coordMove: Int32Array,
  frMove: Int32Array,
): Uint8Array {
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  const qCoord = new Int32Array(size);
  const qSlice = new Int32Array(size);
  const qParity = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail] = 0;
  qCoord[tail] = 0;
  qSlice[tail] = 0;
  qParity[tail] = 0;
  tail++;
  while (head < tail) {
    const s = queue[head];
    const coord = qCoord[head];
    const slice = qSlice[head];
    const parity = qParity[head];
    head++;
    const d = dist[s] + 1;
    const cBase = coord * 18;
    const sBase = slice * 18;
    for (const m of MOVES2) {
      const nc = coordMove[cBase + m];
      const ns = frMove[sBase + m]; // slice edges stay in the slice under phase-2 moves, so this stays < 24
      const np = parity ^ (m % 3 === 1 ? 0 : 1);
      const nState = (nc * N_SLICE_PERM + ns) * 2 + np;
      if (dist[nState] === 255) {
        dist[nState] = d;
        queue[tail] = nState;
        qCoord[tail] = nc;
        qSlice[tail] = ns;
        qParity[tail] = np;
        tail++;
      }
    }
  }
  return dist;
}

// ---------------------------------------------------------------- solver

export class Solver {
  private twistMove!: Int32Array;
  private flipMove!: Int32Array;
  private frMove!: Int32Array;
  private urfMove!: Int32Array;
  private urdfMove!: Int32Array;
  private urulMove!: Int32Array;
  private ubdfMove!: Int32Array;
  private merge!: Int32Array;
  private sliceMove!: Int32Array;
  private pruneSliceTwist!: Uint8Array;
  private pruneSliceFlip!: Uint8Array;
  private pruneUrf!: Uint8Array;
  private pruneUrdf!: Uint8Array;
  ready = false;

  init(): void {
    if (this.ready) return;
    this.twistMove = buildMoveTable(N_TWIST, twistSet, twistGet, true);
    this.flipMove = buildMoveTable(N_FLIP, flipSet, flipGet, false);
    this.frMove = buildMoveTable(frToBr.size, (c, i) => frToBr.set(c.ep, i), (c) => frToBr.get(c.ep), false);
    this.urfMove = buildMoveTable(urfToDlf.size, (c, i) => urfToDlf.set(c.cp, i), (c) => urfToDlf.get(c.cp), true);
    this.urdfMove = buildMoveTable(urToDf.size, (c, i) => urToDf.set(c.ep, i), (c) => urToDf.get(c.ep), false);
    this.urulMove = buildMoveTable(urToUl.size, (c, i) => urToUl.set(c.ep, i), (c) => urToUl.get(c.ep), false);
    this.ubdfMove = buildMoveTable(ubToDf.size, (c, i) => ubToDf.set(c.ep, i), (c) => ubToDf.get(c.ep), false);

    // merge URtoUL + UBtoDF (phase-2 restricted rankings) into URtoDF
    this.merge = new Int32Array(336 * 336);
    {
      const a = solvedCube();
      const b = solvedCube();
      const both = solvedCube();
      for (let x = 0; x < 336; x++) {
        for (let y = 0; y < 336; y++) {
          urToUl8.set(a.ep, x);
          ubToDf8.set(b.ep, y);
          let ok = true;
          for (let i = 0; i < 12; i++) {
            const av = a.ep[i];
            const bv = b.ep[i];
            if (av !== -1 && bv !== -1) { ok = false; break; }
            both.ep[i] = av !== -1 ? av : bv;
          }
          this.merge[x * 336 + y] = ok ? urToDf.get(both.ep) : -1;
        }
      }
    }

    // slice (combination) move table, from representatives with permutation part 0
    this.sliceMove = new Int32Array(N_SLICE * 18);
    for (let s = 0; s < N_SLICE; s++) {
      for (let m = 0; m < 18; m++) {
        this.sliceMove[s * 18 + m] = Math.floor(this.frMove[(s * 24) * 18 + m] / 24);
      }
    }

    bfsPhase1.sliceMove = this.sliceMove;
    this.pruneSliceTwist = bfsPhase1(
      N_TWIST * N_SLICE, this.twistMove,
      (s) => Math.floor(s / N_SLICE), (s) => s % N_SLICE,
      (coord, slice) => coord * N_SLICE + slice,
    );
    this.pruneSliceFlip = bfsPhase1(
      N_FLIP * N_SLICE, this.flipMove,
      (s) => Math.floor(s / N_SLICE), (s) => s % N_SLICE,
      (coord, slice) => coord * N_SLICE + slice,
    );
    const p2Size = urfToDlf.size * N_SLICE_PERM * 2;
    this.pruneUrf = bfsPhase2(p2Size, this.urfMove, this.frMove);
    this.pruneUrdf = bfsPhase2(p2Size, this.urdfMove, this.frMove);
    this.ready = true;
  }

  /**
   * Anytime search: enumerate phase-1 prefixes of increasing length; for
   * each, solve phase 2 within the remaining length budget. Keeps the
   * shortest solution found until `deadline` (epoch ms) or the enumeration
   * is exhausted. `onBest` fires on every improvement.
   * Returns the best move list found (or null) and whether the enumeration
   * completed without a time abort.
   */
  search(
    cube: CubieCube,
    deadline: number,
    maxLength: number,
    onBest?: (moves: number[]) => void,
  ): { best: number[] | null; exhausted: boolean } {
    this.init();
    const twistMove = this.twistMove;
    const flipMove = this.flipMove;
    const frMove = this.frMove;
    const urfMove = this.urfMove;
    const urdfMove = this.urdfMove;
    const urulMove = this.urulMove;
    const ubdfMove = this.ubdfMove;
    const merge = this.merge;
    const sliceMove = this.sliceMove;
    const pST = this.pruneSliceTwist;
    const pSF = this.pruneSliceFlip;
    const pUrf = this.pruneUrf;
    const pUrdf = this.pruneUrdf;

    const flip0 = flipGet(cube);
    const twist0 = twistGet(cube);
    const fr0 = frToBr.get(cube.ep);
    const slice0 = Math.floor(fr0 / 24);
    const parity0 = cornerParity(cube);
    const urf0 = urfToDlf.get(cube.cp);
    const urul0 = urToUl.get(cube.ep);
    const ubdf0 = ubToDf.get(cube.ep);

    const dist1 = (flip: number, twist: number, slice: number): number => {
      const a = pSF[flip * N_SLICE + slice];
      const b = pST[twist * N_SLICE + slice];
      return a > b ? a : b;
    };
    const dist2 = (urdf: number, urf: number, slicePerm: number, parity: number): number => {
      const a = pUrdf[(urdf * N_SLICE_PERM + slicePerm) * 2 + parity];
      const b = pUrf[(urf * N_SLICE_PERM + slicePerm) * 2 + parity];
      return a > b ? a : b;
    };

    const path = new Int8Array(48);
    let best: number[] | null = null;
    let bestLen = maxLength + 1;
    let nodes = 0;
    let abort = false;

    const phase2 = (
      depth: number, togo: number, urdf: number, urf: number, slicePerm: number, parity: number, last: number,
    ): boolean => {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) { abort = true; return false; }
      if (togo === 0) return dist2(urdf, urf, slicePerm, parity) === 0;
      if (dist2(urdf, urf, slicePerm, parity) > togo) return false;
      const next = NEXT2[last];
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        path[depth] = m;
        if (phase2(
          depth + 1, togo - 1,
          urdfMove[urdf * 18 + m], urfMove[urf * 18 + m], frMove[slicePerm * 18 + m],
          parity ^ (m % 3 === 1 ? 0 : 1), (m / 3) | 0,
        )) return true;
        if (abort) return false;
      }
      return false;
    };

    const startPhase2 = (d1: number): void => {
      let urf = urf0;
      let fr = fr0;
      let parity = parity0;
      let urul = urul0;
      let ubdf = ubdf0;
      for (let i = 0; i < d1; i++) {
        const m = path[i];
        urf = urfMove[urf * 18 + m];
        fr = frMove[fr * 18 + m];
        parity ^= m % 3 === 1 ? 0 : 1;
        urul = urulMove[urul * 18 + m];
        ubdf = ubdfMove[ubdf * 18 + m];
      }
      if (urul >= 336 || ubdf >= 336) return; // merge table covers only the phase-2 range
      const urdf = merge[urul * 336 + ubdf];
      if (urdf < 0) return;
      const slicePerm = fr % 24;
      const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
      for (let d2 = dist2(urdf, urf, slicePerm, parity); d1 + d2 < bestLen; d2++) {
        if (phase2(d1, d2, urdf, urf, slicePerm, parity, last)) {
          best = Array.from(path.subarray(0, d1 + d2));
          bestLen = d1 + d2;
          if (onBest) onBest(best);
          return;
        }
        if (abort) return;
      }
    };

    const phase1 = (
      depth: number, togo: number, flip: number, twist: number, slice: number, last: number,
    ): void => {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) { abort = true; return; }
      if (togo === 0) {
        if (dist1(flip, twist, slice) === 0 && (depth === 0 || IN_MOVES2[path[depth - 1]] === 0)) {
          startPhase2(depth);
        }
        return;
      }
      if (dist1(flip, twist, slice) > togo) return;
      const next = NEXT1[last];
      const fBase = flip * 18;
      const tBase = twist * 18;
      const sBase = slice * 18;
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        path[depth] = m;
        phase1(
          depth + 1, togo - 1,
          flipMove[fBase + m], twistMove[tBase + m],
          sliceMove[sBase + m], (m / 3) | 0,
        );
        if (abort) return;
      }
    };

    for (let d1 = 0; d1 < bestLen && d1 <= 12 && !abort; d1++) {
      phase1(0, d1, flip0, twist0, slice0, 6);
    }
    return { best, exhausted: !abort };
  }
}

export { cloneCube };

// Exposed for the entry's own consistency tests (work/test2.ts).
export const _debug = {
  twistGet, flipGet, frToBr, urfToDlf, urToDf, urToUl, ubToDf, cornerParity,
};
