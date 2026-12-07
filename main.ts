// main.ts — entry for rubiks-cube-solver-01.
//
// Reads every <id>/cube.txt under MAKEFUN_INPUT_DIR, solves each cube, and
// writes the shortest verified solution found to <id>/solution.txt under
// MAKEFUN_OUTPUT_DIR. The solver is an anytime two-phase search (solver.ts)
// run in several frames: the cube as given, its inverse, and both again
// under two whole-cube rotations (cube.ts), which put the FB and LR axes in
// the two-phase role instead of UD — a different axis often admits a
// shorter two-phase split. Solutions are written the moment they improve,
// so whatever is on disk when time runs out is the best found so far. The
// run budgets itself well inside the 60 s wall: tables are built once, then
// each cube gets a fair share of the remaining time (frames in a fixed
// order, early frames favoured), and a cube's search stops early once it
// reaches 17 moves.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyMoves, cloneCube, fromFacelets, inverseCube, invertMoves,
  isSolved, movesToString, rotateFacelets, simplifyMoves, unmapMoves,
  ROTATIONS,
} from './cube.ts';
import type { CubieCube, Rotation } from './cube.ts';
import { Solver } from './solver.ts';

const START = Date.now();
/** Self-imposed total budget (ms): the grader allows 60 s; stay well under. */
const TOTAL_BUDGET_MS = 52_000;
const SOFT_DEADLINE = START + TOTAL_BUDGET_MS;
/** Stop searching a cube once a solution this short is in hand. */
const GOOD_ENOUGH = 16;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function writeSolution(id: string, moves: readonly number[]): void {
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), movesToString(moves) + '\n');
}

/** Simplify, verify against the original cube, and return the moves or null. */
function verified(cube: CubieCube, moves: readonly number[]): number[] | null {
  const cand = simplifyMoves(moves);
  const test = cloneCube(cube);
  applyMoves(test, cand);
  return isSolved(test) ? cand : null;
}

interface Frame {
  /** The cube to hand to the solver in this frame. */
  target: CubieCube;
  /** Map a solution of `target` back to a solution of the original cube. */
  back: (moves: number[]) => number[];
}

function framesFor(facelets: string, cube: CubieCube): Frame[] {
  const frames: Frame[] = [
    { target: cube, back: (m) => m.slice() },
    { target: inverseCube(cube), back: (m) => invertMoves(m) },
  ];
  for (const rot of ROTATIONS as Rotation[]) {
    const rc = fromFacelets(rotateFacelets(facelets, rot));
    if (rc === null) continue;
    frames.push({ target: rc, back: (m) => unmapMoves(m, rot) });
    frames.push({ target: inverseCube(rc), back: (m) => unmapMoves(invertMoves(m), rot) });
  }
  return frames;
}

/** Share of a cube's time slice granted to each frame, in order. */
const FRAME_SHARES = [0.32, 0.26, 0.15, 0.11, 0.09, 0.07];

function main(): void {
  const ids = readdirSync(I).sort();
  const inputs: { facelets: string; cube: CubieCube | null }[] = ids.map((id) => {
    try {
      const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
      return { facelets, cube: fromFacelets(facelets) };
    } catch {
      return { facelets: '', cube: null };
    }
  });

  const solver = new Solver();
  solver.init();

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const { facelets, cube } = inputs[i];
    if (cube === null) {
      writeSolution(id, []);
      continue;
    }
    if (isSolved(cube)) {
      writeSolution(id, []);
      continue;
    }

    let best: number[] | null = null;
    const consider = (moves: readonly number[]): void => {
      if (best !== null && moves.length >= best.length) return;
      const cand = verified(cube, moves);
      if (cand !== null && (best === null || cand.length < best.length)) {
        best = cand;
        writeSolution(id, cand);
      }
    };

    const now = Date.now();
    const remaining = Math.max(0, SOFT_DEADLINE - now);
    const cubeEnd = Math.min(SOFT_DEADLINE, now + remaining / (ids.length - i));
    const frames = framesFor(facelets, cube);
    for (let f = 0; f < frames.length; f++) {
      if (best !== null && best.length <= GOOD_ENOUGH) break;
      if (Date.now() >= cubeEnd) break;
      // Grant this frame its share of what is left of the cube's slice;
      // time a frame does not use rolls into the later frames.
      let sharesLeft = 0;
      for (let g = f; g < frames.length; g++) sharesLeft += FRAME_SHARES[g] ?? 0.07;
      const grant = ((cubeEnd - Date.now()) * (FRAME_SHARES[f] ?? 0.07)) / sharesLeft;
      const frameEnd = Math.min(cubeEnd, Date.now() + grant);
      const frame = frames[f];
      // Later frames only hunt for solutions shorter than the best so far:
      // a much smaller tree than a fresh 22-move enumeration.
      const cap = best === null ? 22 : best.length - 1;
      solver.search(frame.target, frameEnd, cap, (moves) => consider(frame.back(moves)));
    }

    if (best === null) {
      // Last resort: a deeper, longer search so the cube is never left
      // unsolved. Two-phase always reaches the subgroup within 12 moves and
      // finishes inside it, so a generous length cap guarantees a solution.
      // Bounded by the hard guard so the run always stays inside the wall.
      solver.search(cube, Math.min(Date.now() + 8_000, START + 56_000), 30, consider);
    }
    if (best === null) writeSolution(id, []);
  }
}

main();
