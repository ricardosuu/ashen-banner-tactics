// board.js — the 12x9 battlefield: terrain definitions, the map layout,
// movement-cost pathfinding (Dijkstra) and range helpers shared by every
// other module. No game state lives here; functions take units as input.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 64;

// Terrain table. `cost` is movement points to enter; Infinity = impassable.
// `def` subtracts from incoming damage, `dodge` lowers the attacker's hit
// chance, `aim` raises the hit chance of a unit standing on the tile.
export const TERRAIN = {
  '.': { name: 'Plain',  cost: 1,        def: 0, dodge: 0,  aim: 0 },
  'F': { name: 'Forest', cost: 2,        def: 2, dodge: 15, aim: 0 },
  'H': { name: 'Hill',   cost: 2,        def: 1, dodge: 0,  aim: 10 },
  'R': { name: 'River',  cost: 3,        def: -1, dodge: -10, aim: 0 },
  'B': { name: 'Bridge', cost: 1,        def: 0, dodge: 0,  aim: 0 },
  'W': { name: 'Wall',   cost: Infinity, def: 0, dodge: 0,  aim: 0 },
  'C': { name: 'Banner', cost: 1,        def: 2, dodge: 10, aim: 0 },
};

// The Ashen Host holds the east bank and the banner keep. A river cuts the
// map with one bridge in the middle — the natural chokepoint — while forest
// and hills on both banks reward careful positioning.
export const MAP = [
  '....F.R..F..',
  '.H...F.R.FW.',
  '...F...R.WC.',
  '..F..H.B....',
  '.H....R..F..',
  '...F..R.F.H.',
  '..F...R.....',
  '.H..F.R..F..',
  '....F.R...H.',
];

export const BANNER = { x: 10, y: 2 };

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS;
}

export function terrainAt(x, y) {
  return TERRAIN[MAP[y][x]];
}

export function tileKey(x, y) {
  return x + ',' + y;
}

export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function unitAt(units, x, y) {
  return units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
}

// Dijkstra over terrain costs from (sx, sy) with `movePoints` to spend.
// Allied units may be passed through but not stopped on; enemies block.
// Returns a Map of "x,y" -> {x, y, cost, prev} for every reachable tile
// the unit could legally end its move on (including its own tile).
export function reachableTiles(unit, units) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  best.set(tileKey(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(nx, ny).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.mov) continue;
      const key = tileKey(nx, ny);
      const known = best.get(key);
      if (known && known.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, prev: cur };
      best.set(key, node);
      frontier.push(node);
    }
  }
  // Strip tiles occupied by allies: pass-through is fine, stopping is not.
  for (const [key, node] of [...best]) {
    const occupant = unitAt(units, node.x, node.y);
    if (occupant && occupant !== unit) best.delete(key);
  }
  return best;
}

// Reconstruct the tile-by-tile path to a node from reachableTiles().
export function pathTo(node) {
  const path = [];
  let cur = node;
  while (cur) {
    path.unshift({ x: cur.x, y: cur.y });
    cur = cur.prev;
  }
  return path;
}

// Every tile within [minRange, maxRange] Manhattan distance of (x, y).
export function tilesInRange(x, y, minRange, maxRange) {
  const out = [];
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const d = manhattan(x, y, tx, ty);
      if (d >= minRange && d <= maxRange) out.push({ x: tx, y: ty });
    }
  }
  return out;
}

// Attackable tiles from any of a set of standing positions — used to paint
// the red threat overlay (where the unit could strike after moving).
export function threatTiles(positions, minRange, maxRange) {
  const seen = new Set();
  const out = [];
  for (const p of positions) {
    for (const t of tilesInRange(p.x, p.y, minRange, maxRange)) {
      const key = tileKey(t.x, t.y);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}
