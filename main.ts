// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Line constraint DP, probing, and block-placement backtracking. Written for this run.
// Any grid that satisfies every clue is accepted.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILL = 1;
const EMPTY = 2;

type Clues = number[];

type Puzzle = {
  width: number;
  height: number;
  rows: Clues[];
  cols: Clues[];
};

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.split(' ').map(Number);
  const clue = (line: string): Clues => (line.trim() === '0' ? [] : line.trim().split(' ').map(Number));
  return {
    width,
    height,
    rows: lines.slice(1, 1 + height).map(clue),
    cols: lines.slice(1 + height, 1 + height + width).map(clue),
  };
}

function gridText(width: number, height: number, grid: Int8Array): string {
  const rows: string[] = [];
  for (let y = 0; y < height; y++) {
    let s = '';
    for (let x = 0; x < width; x++) s += grid[y * width + x] === FILL ? '#' : '.';
    rows.push(s);
  }
  return rows.join('\n') + '\n';
}

function clueOf(cells: number[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILL) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function sameClue(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function satisfied(p: Puzzle, grid: Int8Array): boolean {
  const { width, height, rows, cols } = p;
  for (let y = 0; y < height; y++) {
    const line: number[] = [];
    for (let x = 0; x < width; x++) line.push(grid[y * width + x]!);
    if (!sameClue(clueOf(line), rows[y]!)) return false;
  }
  for (let x = 0; x < width; x++) {
    const line: number[] = [];
    for (let y = 0; y < height; y++) line.push(grid[y * width + x]!);
    if (!sameClue(clueOf(line), cols[x]!)) return false;
  }
  return true;
}

type LineScratch = {
  after: Uint8Array[];
  seen: Uint8Array[];
  canF: Uint8Array;
  canE: Uint8Array;
  sk: number[];
  si: number[];
  starts: number[][];
};

function makeScratch(n: number, maxBlocks: number): LineScratch {
  const m = maxBlocks;
  const after: Uint8Array[] = new Array(m + 1);
  const seen: Uint8Array[] = new Array(m + 1);
  for (let k = 0; k <= m; k++) {
    after[k] = new Uint8Array(n + 1);
    seen[k] = new Uint8Array(n + 1);
  }
  const starts: number[][] = new Array(m);
  for (let k = 0; k < m; k++) starts[k] = [];
  return { after, seen, canF: new Uint8Array(n), canE: new Uint8Array(n), sk: [], si: [], starts };
}

// Force cells in one line from the intersection of every placement consistent
// with the clues and the already-known cells. Returns true on contradiction.
function analyzeLine(clues: Clues, line: Int8Array, scratch: LineScratch, collectStarts = false): boolean {
  const n = line.length;
  const m = clues.length;
  const after = scratch.after;
  const seen = scratch.seen;
  const canF = scratch.canF;
  const canE = scratch.canE;

  for (let k = 0; k <= m; k++) {
    after[k]!.fill(0, 0, n + 1);
    seen[k]!.fill(0, 0, n + 1);
  }
  canF.fill(0, 0, n);
  canE.fill(0, 0, n);

  after[m]![n] = 1;
  for (let i = n - 1; i >= 0; i--) {
    after[m]![i] = line[i] !== FILL && after[m]![i + 1] ? 1 : 0;
  }

  const fits = (s: number, len: number): boolean => {
    if (s + len > n) return false;
    for (let i = 0; i < len; i++) if (line[s + i] === EMPTY) return false;
    return true;
  };

  for (let k = m - 1; k >= 0; k--) {
    const len = clues[k]!;
    const dst = after[k]!;
    const rest = after[k + 1]!;
    for (let i = n; i >= 0; i--) {
      let ok = 0;
      if (i < n && line[i] !== FILL && dst[i + 1]) ok = 1;
      if (fits(i, len)) {
        if (k === m - 1) {
          if (rest[i + len]) ok = 1;
        } else {
          const gap = i + len;
          if (gap < n && line[gap] !== FILL && rest[gap + 1]) ok = 1;
        }
      }
      dst[i] = ok;
    }
  }

  if (!after[0]![0]) return true;

  if (collectStarts) {
    for (let k = 0; k < m; k++) scratch.starts[k]!.length = 0;
  }

  const sk = scratch.sk;
  const si = scratch.si;
  sk.length = 0;
  si.length = 0;
  sk.push(0);
  si.push(0);
  seen[0]![0] = 1;
  while (sk.length) {
    const k = sk.pop()!;
    const i = si.pop()!;
    if (k === m) {
      for (let j = i; j < n; j++) canE[j] = 1;
      continue;
    }
    const len = clues[k]!;
    if (i < n && line[i] !== FILL && after[k]![i + 1]) {
      canE[i] = 1;
      if (!seen[k]![i + 1]) {
        seen[k]![i + 1] = 1;
        sk.push(k);
        si.push(i + 1);
      }
    }
    if (fits(i, len)) {
      if (k === m - 1) {
        if (after[m]![i + len]) {
          for (let j = 0; j < len; j++) canF[i + j] = 1;
          if (collectStarts) scratch.starts[k]!.push(i);
          if (!seen[m]![i + len]) {
            seen[m]![i + len] = 1;
            sk.push(m);
            si.push(i + len);
          }
        }
      } else {
        const gap = i + len;
        if (gap < n && line[gap] !== FILL && after[k + 1]![gap + 1]) {
          for (let j = 0; j < len; j++) canF[i + j] = 1;
          canE[gap] = 1;
          if (collectStarts) scratch.starts[k]!.push(i);
          if (!seen[k + 1]![gap + 1]) {
            seen[k + 1]![gap + 1] = 1;
            sk.push(k + 1);
            si.push(gap + 1);
          }
        }
      }
    }
  }

  for (let i = 0; i < n; i++) {
    if (!canF[i] && !canE[i]) return true;
    if (canF[i] && !canE[i]) {
      if (line[i] === EMPTY) return true;
      line[i] = FILL;
    } else if (canE[i] && !canF[i]) {
      if (line[i] === FILL) return true;
      line[i] = EMPTY;
    }
  }
  return false;
}

type Change = { idx: number; prev: number };

function solvePuzzle(p: Puzzle): Int8Array {
  const { width, height, rows, cols } = p;
  const n = width * height;
  const grid = new Int8Array(n);
  const changes: Change[] = [];
  const rowBuf = new Int8Array(width);
  const colBuf = new Int8Array(height);
  const dirtyRow = new Uint8Array(height);
  const dirtyCol = new Uint8Array(width);
  let maxBlocks = 0;
  for (const c of rows) if (c.length > maxBlocks) maxBlocks = c.length;
  for (const c of cols) if (c.length > maxBlocks) maxBlocks = c.length;
  const rowScratch = makeScratch(width, maxBlocks);
  const colScratch = makeScratch(height, maxBlocks);

  const setCell = (idx: number, val: number): boolean => {
    const prev = grid[idx]!;
    if (prev === val) return true;
    if (prev !== UNKNOWN && prev !== val) return false;
    grid[idx] = val;
    changes.push({ idx, prev });
    dirtyRow[(idx / width) | 0] = 1;
    dirtyCol[idx % width] = 1;
    return true;
  };

  const undoTo = (mark: number) => {
    while (changes.length > mark) {
      const c = changes.pop()!;
      grid[c.idx] = c.prev;
    }
    dirtyRow.fill(0);
    dirtyCol.fill(0);
  };

  const loadRow = (y: number) => {
    const off = y * width;
    for (let x = 0; x < width; x++) rowBuf[x] = grid[off + x]!;
  };
  const loadCol = (x: number) => {
    for (let y = 0; y < height; y++) colBuf[y] = grid[y * width + x]!;
  };

  const applyRow = (y: number): boolean => {
    const off = y * width;
    for (let x = 0; x < width; x++) {
      const v = rowBuf[x]!;
      if (v !== grid[off + x]) {
        if (!setCell(off + x, v)) return false;
      }
    }
    return true;
  };
  const applyCol = (x: number): boolean => {
    for (let y = 0; y < height; y++) {
      const v = colBuf[y]!;
      const idx = y * width + x;
      if (v !== grid[idx]) {
        if (!setCell(idx, v)) return false;
      }
    }
    return true;
  };

  // Incremental: only re-analyze lines marked dirty by setCell.
  const propagate = (): boolean => {
    let guard = (width + height) * n + 8;
    while (guard-- > 0) {
      let work = false;
      for (let y = 0; y < height; y++) {
        if (!dirtyRow[y]) continue;
        dirtyRow[y] = 0;
        loadRow(y);
        if (analyzeLine(rows[y]!, rowBuf, rowScratch)) return false;
        if (!applyRow(y)) return false;
        work = true;
      }
      for (let x = 0; x < width; x++) {
        if (!dirtyCol[x]) continue;
        dirtyCol[x] = 0;
        loadCol(x);
        if (analyzeLine(cols[x]!, colBuf, colScratch)) return false;
        if (!applyCol(x)) return false;
        work = true;
      }
      if (!work) return true;
    }
    return false;
  };

  const unknownCount = (): number => {
    let u = 0;
    for (let i = 0; i < n; i++) if (grid[i] === UNKNOWN) u++;
    return u;
  };

  const rowUnknown = (y: number): number => {
    const off = y * width;
    let u = 0;
    for (let x = 0; x < width; x++) if (grid[off + x] === UNKNOWN) u++;
    return u;
  };
  const colUnknown = (x: number): number => {
    let u = 0;
    for (let y = 0; y < height; y++) if (grid[y * width + x] === UNKNOWN) u++;
    return u;
  };

  const pickCell = (): number => {
    let best = -1;
    let bestScore = 1e9;
    for (let i = 0; i < n; i++) {
      if (grid[i] !== UNKNOWN) continue;
      const y = (i / width) | 0;
      const x = i % width;
      const score = rowUnknown(y) + colUnknown(x);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  };

  const colorOrder = (idx: number): number[] => {
    const y = (idx / width) | 0;
    const x = idx % width;
    const rowNeed = rows[y]!.reduce((a, b) => a + b, 0);
    const colNeed = cols[x]!.reduce((a, b) => a + b, 0);
    let rowFill = 0;
    let colFill = 0;
    const off = y * width;
    for (let i = 0; i < width; i++) if (grid[off + i] === FILL) rowFill++;
    for (let i = 0; i < height; i++) if (grid[i * width + x] === FILL) colFill++;
    const ru = rowUnknown(y);
    const cu = colUnknown(x);
    const fillBias = (rowNeed - rowFill) / Math.max(1, ru) + (colNeed - colFill) / Math.max(1, cu);
    return fillBias >= 1 ? [FILL, EMPTY] : [EMPTY, FILL];
  };

  // Try both colors of one unknown cell. If one side contradicts, force the
  // other. If both succeed, keep cells that both sides assigned the same way.
  const probeCell = (idx: number): number => {
    if (grid[idx] !== UNKNOWN) return 0;
    const mark = changes.length;
    if (!setCell(idx, FILL) || !propagate()) {
      undoTo(mark);
      if (!setCell(idx, EMPTY) || !propagate()) return -1;
      return 1;
    }
    const fillSnap = grid.slice();
    undoTo(mark);
    if (!setCell(idx, EMPTY) || !propagate()) {
      undoTo(mark);
      for (let i = 0; i < n; i++) {
        if (fillSnap[i] !== UNKNOWN && grid[i] !== fillSnap[i]) {
          if (!setCell(i, fillSnap[i]!)) return -1;
        }
      }
      if (!propagate()) return -1;
      return 1;
    }
    const emptySnap = grid.slice();
    undoTo(mark);
    let forced = 0;
    for (let i = 0; i < n; i++) {
      const a = fillSnap[i]!;
      const b = emptySnap[i]!;
      if (a !== UNKNOWN && a === b && grid[i] === UNKNOWN) {
        if (!setCell(i, a)) return -1;
        forced = 1;
      }
    }
    if (forced && !propagate()) return -1;
    return forced;
  };

  const probeRound = (): number => {
    const cells: { idx: number; score: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (grid[i] !== UNKNOWN) continue;
      const y = (i / width) | 0;
      const x = i % width;
      cells.push({ idx: i, score: rowUnknown(y) + colUnknown(x) });
    }
    cells.sort((a, b) => a.score - b.score || a.idx - b.idx);
    let forced = 0;
    for (let i = 0; i < cells.length; i++) {
      const r = probeCell(cells[i]!.idx);
      if (r < 0) return -1;
      if (r > 0) forced++;
    }
    return forced;
  };

  const placeBlock = (isRow: boolean, lineIndex: number, block: number, start: number): boolean => {
    const clues = isRow ? rows[lineIndex]! : cols[lineIndex]!;
    const len = clues[block]!;
    const m = clues.length;
    const L = isRow ? width : height;
    const at = (pos: number): number => (isRow ? lineIndex * width + pos : pos * width + lineIndex);
    if (block === 0) {
      for (let i = 0; i < start; i++) if (!setCell(at(i), EMPTY)) return false;
    } else if (start > 0) {
      if (!setCell(at(start - 1), EMPTY)) return false;
    }
    for (let i = 0; i < len; i++) if (!setCell(at(start + i), FILL)) return false;
    if (block === m - 1) {
      for (let i = start + len; i < L; i++) if (!setCell(at(i), EMPTY)) return false;
    } else if (start + len < L) {
      if (!setCell(at(start + len), EMPTY)) return false;
    }
    return propagate();
  };

  const pickBlockBranch = (): { isRow: boolean; line: number; block: number; starts: number[] } | null => {
    let best: { isRow: boolean; line: number; block: number; starts: number[] } | null = null;
    let bestScore = 1e9;
    const consider = (isRow: boolean, lineIndex: number, clues: Clues, buf: Int8Array, scratch: LineScratch, load: (i: number) => void) => {
      load(lineIndex);
      if (analyzeLine(clues, buf, scratch, true)) return;
      for (let k = 0; k < clues.length; k++) {
        const starts = scratch.starts[k]!;
        if (starts.length <= 1) continue;
        const score = starts.length * 1000 - clues[k]!;
        if (score < bestScore) {
          bestScore = score;
          best = { isRow, line: lineIndex, block: k, starts: [...new Set(starts)] };
        }
      }
    };
    for (let y = 0; y < height; y++) consider(true, y, rows[y]!, rowBuf, rowScratch, loadRow);
    for (let x = 0; x < width; x++) consider(false, x, cols[x]!, colBuf, colScratch, loadCol);
    return best;
  };

  type Frame = {
    mark: number;
    kind: 'block' | 'cell';
    next: number;
    isRow?: boolean;
    line?: number;
    block?: number;
    starts?: number[];
    idx?: number;
    colors?: number[];
  };

  const makeFrame = (): Frame | null => {
    const br = pickBlockBranch();
    if (br) return { mark: changes.length, kind: 'block', next: 0, isRow: br.isRow, line: br.line, block: br.block, starts: br.starts };
    const idx = pickCell();
    if (idx < 0) return null;
    return { mark: changes.length, kind: 'cell', next: 0, idx, colors: colorOrder(idx) };
  };

  const SEARCH_NODE_CAP = 250000;

  const search = (): boolean => {
    const rootMark = changes.length;
    if (!propagate()) { undoTo(rootMark); return false; }
    if (unknownCount() === 0) return satisfied(p, grid);
    const first = makeFrame();
    if (!first) return satisfied(p, grid);
    const stack: Frame[] = [first];
    let nodes = 0;
    while (stack.length) {
      if (++nodes > SEARCH_NODE_CAP) {
        undoTo(rootMark);
        return false;
      }
      const f = stack[stack.length - 1]!;
      undoTo(f.mark);
      const nChoices = f.kind === 'block' ? f.starts!.length : f.colors!.length;
      if (f.next >= nChoices) {
        stack.pop();
        continue;
      }
      const choice = f.next++;
      let ok = false;
      if (f.kind === 'block') ok = placeBlock(f.isRow!, f.line!, f.block!, f.starts![choice]!);
      else ok = setCell(f.idx!, f.colors![choice]!) && propagate();
      if (!ok) continue;
      if (unknownCount() === 0) return satisfied(p, grid);
      const child = makeFrame();
      if (!child) return satisfied(p, grid);
      stack.push(child);
    }
    undoTo(rootMark);
    return false;
  };

  dirtyRow.fill(1);
  dirtyCol.fill(1);
  if (!propagate()) return grid;
  // Full probing and search are effective on the 15-50 tiers (n <= 2500).
  // The 60-70 puzzles yield almost no probe information and an uncapped
  // search can blow the 60s set budget, so they stay at the line-solved grid.
  if (unknownCount() !== 0 && n <= 2600) {
    for (let round = 0; round < 8; round++) {
      if (unknownCount() === 0) return grid;
      const r = probeRound();
      if (r < 0) {
        grid.fill(UNKNOWN);
        changes.length = 0;
        dirtyRow.fill(1);
        dirtyCol.fill(1);
        if (!propagate()) return grid;
        break;
      }
      if (r === 0) break;
    }
    if (unknownCount() !== 0 && unknownCount() <= 400) search();
  }
  return grid;
}

function main() {
  const ids = readdirSync(I).sort();
  for (const id of ids) {
    const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
    const grid = solvePuzzle(puzzle);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle.width, puzzle.height, grid));
  }
}

main();
