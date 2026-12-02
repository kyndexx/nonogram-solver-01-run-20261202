# Nonogram solver

A deterministic nonogram (paint-by-numbers) solver for make.fun's
[nonogram-solver-01-run-20261202](https://make.fun/bounty/nonogram-solver-01-run-20261202)
bounty. It reads each instance's `puzzle.txt`, writes a grid that satisfies
every row and column clue when it finds one, and finishes a set of ten puzzles
in one run.

The solver uses exact line-constraint dynamic programming, shallow probing
(trying each remaining cell both ways and keeping forced consequences), and
nested backtracking over block placements. Any valid grid is accepted; the
planted solution is not required. Work is bounded by puzzle size so two runs
write the same bytes.

SPDX-License-Identifier: MIT
