// render.js — all Canvas drawing: textured terrain, per-class unit
// silhouettes (helmet, bow, staff, lance…), translucent range overlays that
// never hide the board, HP bars, the cursor and floating combat text.

import { COLS, MAP, ROWS, TILE, tileKey } from './board.js';
import { CLASSES } from './units.js';

// Deterministic per-tile jitter so texture speckles don't crawl each frame.
function jitter(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967295;
}

const GROUND = {
  '.': ['#7a8f4e', '#71864a'], 'F': ['#4d6b38', '#456231'],
  'H': ['#9a7b4f', '#8f7147'], 'R': ['#2e5f8a', '#2a5680'],
  'B': ['#8a6a44', '#7d603d'], 'W': ['#6e6258', '#63584e'],
  'C': ['#a8895a', '#9c7f52'],
};

function drawTerrain(ctx, time) {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const kind = MAP[y][x];
      const px = x * TILE;
      const py = y * TILE;
      ctx.fillStyle = GROUND[kind][(x + y) % 2];
      ctx.fillRect(px, py, TILE, TILE);
      // speckle texture
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      for (let i = 0; i < 5; i++) {
        const sx = px + 6 + jitter(x, y, i) * (TILE - 12);
        const sy = py + 6 + jitter(x, y, i + 9) * (TILE - 12);
        ctx.fillRect(sx, sy, 3, 2);
      }
      if (kind === 'F') drawTrees(ctx, px, py, x, y);
      else if (kind === 'H') drawHill(ctx, px, py);
      else if (kind === 'R') drawRiver(ctx, px, py, x, y, time);
      else if (kind === 'B') drawBridge(ctx, px, py);
      else if (kind === 'W') drawWall(ctx, px, py);
      else if (kind === 'C') drawBannerKeep(ctx, px, py, time);
      ctx.strokeStyle = 'rgba(20,14,6,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    }
  }
}

function drawTrees(ctx, px, py, x, y) {
  for (let i = 0; i < 3; i++) {
    const cx = px + 16 + jitter(x, y, i + 20) * 32;
    const cy = py + 20 + jitter(x, y, i + 30) * 28;
    ctx.fillStyle = '#5a4028';
    ctx.fillRect(cx - 2, cy + 6, 4, 8);
    ctx.fillStyle = i % 2 ? '#2f5527' : '#38632e';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx + 11, cy + 8);
    ctx.lineTo(cx - 11, cy + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,220,0.18)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx + 5, cy + 2);
    ctx.lineTo(cx - 1, cy + 2);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHill(ctx, px, py) {
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.ellipse(px + 32, py + 46, 26, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b08d5a';
  ctx.beginPath();
  ctx.moveTo(px + 8, py + 48);
  ctx.lineTo(px + 32, py + 16);
  ctx.lineTo(px + 56, py + 48);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c8a56e';
  ctx.beginPath();
  ctx.moveTo(px + 32, py + 16);
  ctx.lineTo(px + 42, py + 32);
  ctx.lineTo(px + 24, py + 32);
  ctx.closePath();
  ctx.fill();
}

function drawRiver(ctx, px, py, x, y, time) {
  ctx.strokeStyle = 'rgba(190,225,255,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const wy = py + 14 + i * 18 + Math.sin(time / 500 + x + i) * 2;
    ctx.beginPath();
    ctx.moveTo(px + 6 + jitter(x, y, i) * 8, wy);
    ctx.quadraticCurveTo(px + 32, wy - 5, px + TILE - 8, wy);
    ctx.stroke();
  }
}

function drawBridge(ctx, px, py) {
  ctx.fillStyle = '#2e5f8a';
  ctx.fillRect(px, py, TILE, TILE);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(px, py + 8, TILE, TILE - 16);
  ctx.fillStyle = '#75582f';
  for (let i = 0; i < 5; i++) ctx.fillRect(px + 4 + i * 13, py + 8, 3, TILE - 16);
  ctx.fillRect(px, py + 8, TILE, 5);
  ctx.fillRect(px, py + TILE - 13, TILE, 5);
}

function drawWall(ctx, px, py) {
  ctx.fillStyle = '#7d7062';
  ctx.fillRect(px + 3, py + 10, TILE - 6, TILE - 14);
  ctx.fillStyle = '#8d7f6f';
  for (let i = 0; i < 4; i++) ctx.fillRect(px + 5 + i * 15, py + 4, 10, 12);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  for (let r = 0; r < 3; r++) {
    ctx.beginPath();
    ctx.moveTo(px + 3, py + 26 + r * 13);
    ctx.lineTo(px + TILE - 3, py + 26 + r * 13);
    ctx.stroke();
  }
}

function drawBannerKeep(ctx, px, py, time) {
  ctx.fillStyle = '#c9b183';
  ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 12);
  ctx.strokeStyle = '#8a6a35';
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 6, py + 6, TILE - 12, TILE - 12);
  // flag pole + waving banner
  ctx.fillStyle = '#4a3520';
  ctx.fillRect(px + 30, py + 6, 4, 44);
  const wave = Math.sin(time / 280) * 3;
  ctx.fillStyle = '#b5761e';
  ctx.beginPath();
  ctx.moveTo(px + 34, py + 7);
  ctx.quadraticCurveTo(px + 48, py + 10 + wave, px + 58, py + 14 + wave);
  ctx.quadraticCurveTo(px + 48, py + 20 + wave, px + 34, py + 24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff2cf';
  ctx.font = 'bold 13px Georgia';
  ctx.fillText('★', px + 40, py + 20 + wave * 0.5);
}

// --- Unit silhouettes ------------------------------------------------------
// Each class is drawn from simple shapes with a signature prop, a coloured
// cloak/body and a team ring, so units read at a glance from across the map.

function drawUnit(ctx, unit, time) {
  const cls = CLASSES[unit.cls];
  const cx = (unit.px + 0.5) * TILE + (unit.shake > 0 ? Math.sin(time / 22) * 3 * unit.shake : 0);
  const cy = (unit.py + 0.5) * TILE;
  const bob = Math.sin(time / 420 + unit.id * 1.7) * 1.6;
  const spent = unit.side === 'player' && unit.acted;

  ctx.save();
  if (spent) ctx.globalAlpha = 0.55;
  // ground shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 22, 19, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = unit.side === 'player' ? '#57b6ff' : '#ff5a45';
  ctx.lineWidth = unit.boss ? 4 : 3;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 22, 20, 8, 0, 0, Math.PI * 2);
  ctx.stroke();

  const top = cy - 20 + bob;
  // cloak / body
  ctx.fillStyle = cls.color;
  ctx.beginPath();
  ctx.moveTo(cx - 13, cy + 20);
  ctx.quadraticCurveTo(cx - 15, top + 14, cx - 7, top + 8);
  ctx.lineTo(cx + 7, top + 8);
  ctx.quadraticCurveTo(cx + 15, top + 14, cx + 13, cy + 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(cx - 13, cy + 14, 26, 6);
  // belt / trim
  ctx.fillStyle = cls.trim;
  ctx.fillRect(cx - 8, cy + 6, 16, 3.5);
  // head
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath();
  ctx.arc(cx, top + 2, 8.5, 0, Math.PI * 2);
  ctx.fill();

  drawClassProp(ctx, unit, cx, cy, top, cls);
  if (unit.flash > 0) {
    ctx.globalAlpha = unit.flash * 0.75;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // HP bar + name initial plate
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(10,6,3,0.8)';
  ctx.fillRect(cx - 20, cy + 27, 40, 7);
  ctx.fillStyle = unit.side === 'player' ? '#57c256' : '#e0523d';
  ctx.fillRect(cx - 19, cy + 28, 38 * frac, 5);
  ctx.fillStyle = '#fff6df';
  ctx.font = 'bold 10px Georgia';
  ctx.textAlign = 'center';
  ctx.fillText(String(unit.hp), cx, cy + 34.5);
  ctx.textAlign = 'left';
}

function drawClassProp(ctx, unit, cx, cy, top, cls) {
  ctx.lineCap = 'round';
  switch (unit.cls) {
    case 'knight':
    case 'warlord': {
      // helmet with plume + shield + sword
      ctx.fillStyle = unit.boss ? '#3a3a42' : '#c8ccd4';
      ctx.beginPath();
      ctx.arc(cx, top + 1, 9.5, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(cx - 9.5, top, 19, 4);
      ctx.fillStyle = unit.boss ? '#ffb03a' : '#e0523d';
      ctx.beginPath();
      ctx.moveTo(cx, top - 14);
      ctx.quadraticCurveTo(cx + 12, top - 10, cx + 9, top - 2);
      ctx.quadraticCurveTo(cx + 3, top - 6, cx, top - 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cls.trim;
      ctx.beginPath();
      ctx.moveTo(cx - 20, cy - 4);
      ctx.lineTo(cx - 9, cy - 4);
      ctx.lineTo(cx - 10, cy + 12);
      ctx.lineTo(cx - 14.5, cy + 17);
      ctx.lineTo(cx - 19, cy + 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e8ecf2';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx + 13, cy + 8);
      ctx.lineTo(cx + 24, cy - 14);
      ctx.stroke();
      break;
    }
    case 'lancer': {
      ctx.fillStyle = '#c8ccd4';
      ctx.beginPath();
      ctx.arc(cx, top + 1, 9, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#8a6a44';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx + 8, cy + 18);
      ctx.lineTo(cx + 22, cy - 26);
      ctx.stroke();
      ctx.fillStyle = '#e8ecf2';
      ctx.beginPath();
      ctx.moveTo(cx + 22, cy - 34);
      ctx.lineTo(cx + 26, cy - 22);
      ctx.lineTo(cx + 18, cy - 23);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cls.color;
      ctx.beginPath();
      ctx.moveTo(cx + 20, cy - 24);
      ctx.lineTo(cx + 30, cy - 19);
      ctx.lineTo(cx + 19, cy - 15);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'archer': {
      ctx.fillStyle = '#3f6b35';
      ctx.beginPath();
      ctx.arc(cx, top + 2, 10, Math.PI * 0.95, Math.PI * 2.05);
      ctx.lineTo(cx + 6, top + 10);
      ctx.lineTo(cx - 6, top + 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8a6a44';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx + 15, cy - 2, 15, -1.25, 1.25);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.2;
      const bx = cx + 15 + Math.cos(1.25) * 15;
      ctx.beginPath();
      ctx.moveTo(bx, cy - 2 - Math.sin(1.25) * 15);
      ctx.lineTo(bx, cy - 2 + Math.sin(1.25) * 15);
      ctx.stroke();
      break;
    }
    case 'mage':
    case 'hexer': {
      ctx.fillStyle = cls.color;
      ctx.beginPath();
      ctx.moveTo(cx, top - 20);
      ctx.lineTo(cx + 11, top + 4);
      ctx.lineTo(cx - 11, top + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx - 13, top + 3, 26, 4);
      ctx.strokeStyle = '#6b4c22';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx + 15, cy + 18);
      ctx.lineTo(cx + 19, cy - 20);
      ctx.stroke();
      ctx.fillStyle = unit.cls === 'mage' ? '#ff9a3c' : '#ff6fd8';
      ctx.beginPath();
      ctx.arc(cx + 19.5, cy - 24, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(cx + 17.5, cy - 26, 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'cleric': {
      ctx.fillStyle = '#fff6d8';
      ctx.beginPath();
      ctx.arc(cx, top + 1, 10, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#d9a83c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + 15, cy + 16);
      ctx.lineTo(cx + 15, cy - 18);
      ctx.moveTo(cx + 8, cy - 11);
      ctx.lineTo(cx + 22, cy - 11);
      ctx.stroke();
      break;
    }
    case 'brute': {
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(cx - 10, top - 4, 20, 7);
      ctx.fillStyle = '#e8dcc8';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + s * 9, top - 2);
        ctx.quadraticCurveTo(cx + s * 18, top - 12, cx + s * 13, top - 16);
        ctx.quadraticCurveTo(cx + s * 11, top - 8, cx + s * 6, top - 5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#6b4c22';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + 13, cy + 12);
      ctx.lineTo(cx + 23, cy - 12);
      ctx.stroke();
      ctx.fillStyle = '#8d7f6f';
      ctx.beginPath();
      ctx.arc(cx + 24, cy - 16, 8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      break;
  }
}

// --- Scene -----------------------------------------------------------------

export function drawScene(ctx, state, time) {
  drawTerrain(ctx, time);

  // Range overlays: blue = can move there, red outline = can strike there.
  if (state.moveTiles) {
    ctx.fillStyle = 'rgba(70,150,255,0.27)';
    for (const t of state.moveTiles.values()) {
      if (t.x === state.selected?.x && t.y === state.selected?.y) continue;
      ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (state.threatTiles) {
    ctx.strokeStyle = 'rgba(255,80,55,0.62)';
    ctx.lineWidth = 2.5;
    const moveKeys = new Set(state.moveTiles ? [...state.moveTiles.keys()] : []);
    for (const t of state.threatTiles) {
      if (moveKeys.has(tileKey(t.x, t.y))) continue;
      ctx.strokeRect(t.x * TILE + 4, t.y * TILE + 4, TILE - 8, TILE - 8);
    }
  }
  if (state.skillTiles) {
    ctx.fillStyle = 'rgba(255,190,60,0.45)';
    for (const t of state.skillTiles) {
      ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
    }
  }

  // Path preview to the hovered destination.
  if (state.pathPreview && state.pathPreview.length > 1) {
    ctx.strokeStyle = 'rgba(255,240,190,0.95)';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    state.pathPreview.forEach((p, i) => {
      const px = (p.x + 0.5) * TILE;
      const py = (p.y + 0.5) * TILE;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Cursor + selected marker.
  if (state.cursor) {
    ctx.strokeStyle = '#fff2cf';
    ctx.lineWidth = 3;
    const { x, y } = state.cursor;
    const pad = 3 + Math.sin(time / 200) * 1.5;
    ctx.strokeRect(x * TILE + pad, y * TILE + pad, TILE - pad * 2, TILE - pad * 2);
  }
  if (state.selected && state.selected.hp > 0) {
    const s = state.selected;
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse((s.px + 0.5) * TILE, (s.py + 0.5) * TILE + 22, 24, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const sorted = state.units.filter((u) => u.hp > 0).slice().sort((a, b) => a.py - b.py);
  for (const unit of sorted) drawUnit(ctx, unit, time);

  // Floating combat text.
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, 1 - f.age / 1100));
    ctx.font = `bold ${f.big ? 30 : 23}px Georgia`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,6,3,0.85)';
    const fy = f.y - f.age * 0.045;
    ctx.strokeText(f.text, f.x, fy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, fy);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}
