# Rubik's Cube solver — two-phase, multi-axis, anytime

A zero-dependency TypeScript solver for the make.fun bounty
`rubiks-cube-solver-01` (program/v1). `main.ts` at the repository root reads
every `<id>/cube.txt` under `MAKEFUN_INPUT_DIR` (Kociemba facelet order) and
writes `<id>/solution.txt` under `MAKEFUN_OUTPUT_DIR` (space-separated moves,
half-turn metric).

## Algorithm

Herbert Kociemba's two-phase algorithm, implemented from scratch in
`solver.ts` on the cubie model in `cube.ts`:

- **Phase 1** reduces the cube to the subgroup ⟨U, D, R2, F2, L2, B2⟩ using
  the twist, flip and UD-slice coordinates, pruned by two BFS distance
  tables (slice×twist, slice×flip).
- **Phase 2** solves inside the subgroup using the corner-permutation,
  U/D-edge-permutation (merged from its two halves), slice-permutation and
  parity coordinates, pruned by two more BFS tables.
- Coordinate move tables are built at startup from the cubie model (the six
  face-turn tables themselves were computed from a 3D sticker model of the
  cube); pruning tables are built by queue-based BFS. Startup takes ~3 s.

## How it improves on a first-solution two-phase

The house baseline stops at the first solution of at most 22 moves. This
entry instead treats the search as **anytime**:

1. It keeps enumerating phase-1 prefixes and shortening the incumbent until
   the cube's time slice ends, writing every verified improvement to disk
   immediately.
2. It searches **six frames**: the cube and its inverse, in three
   orientations — the cube as given (UD axis), plus two whole-cube
   rotations that put the FB and LR axes in the two-phase role. A different
   axis often admits a shorter phase-1/phase-2 split, and inverse solutions
   invert to solutions of the original cube.
3. Later frames only hunt for solutions **shorter than the incumbent**
   (a much smaller tree), and adjacent same-face moves are merged before
   writing. Every candidate is verified against the original cube before
   it is written.

A global budget (42 s of the 60 s wall) is shared fairly across the cubes;
if a cube somehow has no solution after all frames, a deeper fallback
search (length cap 30) guarantees one is still written.

On the kit's practice set this scores **716,323** against the house
baseline's **585,405** (mean solution 18.8 vs 21.8 moves) in ~41 s.
