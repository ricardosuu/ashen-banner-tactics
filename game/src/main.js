// main.js — game state and flow: selection, movement, attacks, skills, the
// enemy phase, win/lose checks, side-panel UI and the render loop. Rules
// maths lives in combat.js, terrain in board.js, drawing in render.js.

import { BANNER, TILE, manhattan, pathTo, reachableTiles, terrainAt, threatTiles, tileKey, unitAt } from './board.js';
import { CLASSES, createArmies, living, turnOrder } from './units.js';
import { attackForecast, inWeaponRange, resolveAttack, resolveSkill, skillTargets, strikeForecast } from './combat.js';
import { planEnemyMove } from './ai.js';
import { drawScene } from './render.js';
import { bindInput } from './input.js';
import { sfx } from './audio.js';

const canvas = document.getElementById('cv');
const ctx = canvas.getContext('2d');
const el = (id) => document.getElementById(id);
const rng = Math.random;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  units: [], turn: 1, phase: 'player', busy: false,
  selected: null, moveTiles: null, threatTiles: null,
  skillMode: false, skillTiles: null,
  cursor: { x: 1, y: 4 }, pathPreview: null, floaters: [],
  kills: 0,
};

function resetGame() {
  state.units = createArmies();
  state.turn = 1;
  state.phase = 'player';
  state.busy = false;
  state.selected = null;
  state.moveTiles = state.threatTiles = state.skillTiles = null;
  state.skillMode = false;
  state.floaters = [];
  state.kills = 0;
  el('log').innerHTML = '';
  el('overlay').style.display = 'none';
  log('The Ashen Host holds the banner keep. Rout them — or seize the banner!', 'sys');
  log('Click a hero, blue tiles are movement, red outlines are strike range.', 'sys');
  selectUnit(state.units[0]);
  refreshUi();
}

function log(text, cls = '') {
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.textContent = text;
  const box = el('log');
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function floater(unit, text, color, big = false, delay = 0) {
  state.floaters.push({
    x: (unit.x + 0.5) * TILE, y: unit.y * TILE + 6,
    text, color, big, age: -delay,
  });
}

function actionable(unit) {
  return unit && unit.side === 'player' && unit.hp > 0 && !unit.acted &&
    state.phase === 'player' && !state.busy;
}

function selectUnit(unit) {
  state.selected = unit;
  state.skillMode = false;
  state.skillTiles = null;
  state.pathPreview = null;
  if (actionable(unit)) {
    state.moveTiles = unit.moved
      ? new Map([[tileKey(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, prev: null }]])
      : reachableTiles(unit, state.units);
    state.threatTiles = threatTiles(
      [...state.moveTiles.values()], unit.minRange, unit.maxRange);
  } else {
    state.moveTiles = null;
    state.threatTiles = null;
  }
  refreshUi();
}

function deselect() {
  state.selected = null;
  state.moveTiles = state.threatTiles = state.skillTiles = null;
  state.skillMode = false;
  state.pathPreview = null;
  refreshUi();
}

// --- Player actions ---------------------------------------------------------

async function animateMove(unit, node) {
  const path = pathTo(node);
  state.busy = true;
  sfx.move();
  for (const step of path.slice(1)) {
    unit.x = step.x;
    unit.y = step.y;
    await sleep(150);
  }
  unit.px = unit.x;
  unit.py = unit.y;
  unit.moved = true;
  state.busy = false;
}

async function playerMove(unit, node) {
  await animateMove(unit, node);
  const tile = terrainAt(unit.x, unit.y);
  log(`${unit.name} moves to ${tile.name} (${unit.x + 1},${unit.y + 1}).`);
  if (unit.x === BANNER.x && unit.y === BANNER.y) {
    return endGame(true, `${unit.name} seized the ashen banner!`);
  }
  selectUnit(unit); // refresh overlays from the new position
  const targets = living(state.units, 'enemy').filter((e) => inWeaponRange(unit, e));
  if (!targets.length && unit.skillCd > 0) {
    log(`${unit.name} has no target in range — Wait, or pick another hero.`);
  }
}

function applyEvents(events) {
  for (const ev of events) {
    if (ev.type === 'skill') {
      log(`${ev.attacker.name} uses ${ev.skillName}!`, 'sys');
      floater(ev.attacker, ev.skillName + '!', '#ffd98a', true);
      sfx.skill();
    } else if (ev.type === 'miss') {
      log(`${ev.attacker.name} misses ${ev.defender.name} (${ev.hitChance}% hit) — ${ev.reason}.`,
        ev.attacker.side === 'player' ? 'bad' : 'good');
      floater(ev.defender, 'MISS', '#cfd8e3');
      sfx.miss();
    } else if (ev.type === 'heal') {
      log(`${ev.attacker.name} mends ${ev.defender.name} for ${ev.damage} HP.`, 'good');
      floater(ev.defender, '+' + ev.damage, '#a8e063', true);
      sfx.heal();
    } else {
      const crit = ev.type === 'crit';
      log(`${ev.attacker.name} ${crit ? 'CRITS' : 'hits'} ${ev.defender.name} for ${ev.damage}` +
        (ev.killed ? ` — ${ev.defender.name} falls!` : ` (${ev.defender.hp} HP left).`),
        ev.defender.side === 'enemy' ? 'good' : 'bad');
      floater(ev.defender, (crit ? 'CRIT ' : '') + '-' + ev.damage,
        ev.defender.side === 'enemy' ? '#ffd98a' : '#ff8a75', crit);
      if (crit) sfx.crit(); else sfx.hit();
      if (ev.killed) {
        sfx.death();
        if (ev.defender.side === 'enemy') state.kills++;
      }
    }
  }
}

function afterAction(unit) {
  unit.acted = true;
  deselect();
  if (checkEnd()) return;
  const next = living(state.units, 'player').find((u) => !u.acted);
  if (next) selectUnit(next);
  else log('All heroes have acted — End turn when ready.', 'sys');
  refreshUi();
}

async function playerAttack(unit, target) {
  state.busy = true;
  applyEvents(resolveAttack(unit, target, rng));
  await sleep(420);
  state.busy = false;
  afterAction(unit);
}

async function playerSkill(unit, target) {
  state.busy = true;
  state.skillMode = false;
  state.skillTiles = null;
  applyEvents(resolveSkill(unit, target, state.units, rng));
  await sleep(480);
  state.busy = false;
  afterAction(unit);
}

function checkEnd() {
  if (!living(state.units, 'enemy').length) {
    endGame(true, 'The Ashen Host is routed. The banner is yours.');
    return true;
  }
  if (!living(state.units, 'player').length) {
    endGame(false, 'Your heroes have fallen. The ash keeps the field… this time.');
    return true;
  }
  return false;
}

function endGame(won, text) {
  state.phase = 'over';
  deselect();
  const survivors = living(state.units, 'player').length;
  el('ovTitle').textContent = won ? 'VICTORY' : 'DEFEAT';
  el('ovTitle').style.color = won ? '#ffd98a' : '#ff8a75';
  el('ovText').innerHTML =
    `${text}<br>Turns: <b>${state.turn}</b> · Heroes standing: <b>${survivors}/5</b> · Foes felled: <b>${state.kills}/7</b>`;
  el('overlay').style.display = 'flex';
  log(won ? 'VICTORY!' : 'DEFEAT.', 'sys');
  if (won) sfx.win(); else sfx.lose();
  refreshUi();
}

// --- Enemy phase --------------------------------------------------------------

async function enemyPhase() {
  if (state.phase !== 'player' || state.busy) return;
  state.phase = 'enemy';
  deselect();
  for (const u of living(state.units, 'enemy')) {
    u.moved = false;
    u.acted = false;
    if (u.skillCd > 0) u.skillCd--;
  }
  log(`— Turn ${state.turn}: the Ashen Host moves —`, 'sys');
  sfx.turn();
  refreshUi();
  await sleep(550);

  for (const unit of turnOrder(state.units).filter((u) => u.side === 'enemy')) {
    if (unit.hp <= 0 || state.phase !== 'enemy') continue;
    state.selected = unit;
    refreshUi();
    const plan = planEnemyMove(unit, state.units);
    if (plan && (plan.node.x !== unit.x || plan.node.y !== unit.y)) {
      await animateMove(unit, plan.node);
      if (unit.x === BANNER.x && unit.y === BANNER.y) { /* Vex may retake ground */ }
    }
    await sleep(180);
    if (plan?.target && plan.target.hp > 0) {
      state.busy = true;
      if (plan.useSkill && skillTargets(unit, state.units).includes(plan.target)) {
        applyEvents(resolveSkill(unit, plan.target, state.units, rng));
      } else if (inWeaponRange(unit, plan.target)) {
        applyEvents(resolveAttack(unit, plan.target, rng));
      }
      await sleep(520);
      state.busy = false;
    }
    unit.acted = true;
    if (checkEnd()) return;
    refreshUi();
    await sleep(160);
  }

  state.turn++;
  state.phase = 'player';
  for (const u of living(state.units, 'player')) {
    u.moved = false;
    u.acted = false;
    if (u.skillCd > 0) u.skillCd--;
  }
  log(`— Turn ${state.turn}: your move —`, 'sys');
  sfx.turn();
  const first = living(state.units, 'player')[0];
  if (first) selectUnit(first);
  refreshUi();
}

// --- Input handling -----------------------------------------------------------

function onHover(tile) {
  state.cursor = tile;
  const sel = state.selected;
  state.pathPreview = null;
  if (actionable(sel) && state.moveTiles && !sel.moved) {
    const node = state.moveTiles.get(tileKey(tile.x, tile.y));
    if (node) state.pathPreview = pathTo(node);
  }
  updatePreview(tile);
}

function updatePreview(tile) {
  const sel = state.selected;
  const hovered = unitAt(state.units, tile.x, tile.y);
  const box = el('preview');
  if (!hovered) {
    const t = terrainAt(tile.x, tile.y);
    box.innerHTML = `<b>${t.name}</b> (${tile.x + 1},${tile.y + 1})` +
      (Number.isFinite(t.cost) ? ` · move cost ${t.cost}` : ' · impassable') +
      (t.def ? ` · ${t.def > 0 ? '+' : ''}${t.def} DEF` : '') +
      (t.dodge ? ` · ${t.dodge > 0 ? '−' : '+'}${Math.abs(t.dodge)}% to be hit` : '') +
      (t.aim ? ` · +${t.aim}% hit from here` : '');
    return;
  }
  if (actionable(sel) && hovered.side === 'enemy' && !state.skillMode) {
    if (inWeaponRange(sel, hovered)) {
      const f = attackForecast(sel, hovered);
      box.innerHTML =
        `<b>${sel.name}</b> → <b>${hovered.name}</b>: <b>${f.strike.damage} dmg</b>, ` +
        `${f.strike.hit}% hit, ${f.strike.crit}% crit` +
        (f.strike.damage >= hovered.hp ? ' · <b>lethal!</b>' : '') +
        '<br>' + (f.counter
          ? `Counter: ${f.counter.damage} dmg, ${f.counter.hit}% hit`
          : 'No counterattack (out of their range)') +
        (f.strike.notes.length ? '<br>' + f.strike.notes.join('<br>') : '');
      return;
    }
    const d = manhattan(sel.x, sel.y, hovered.x, hovered.y);
    box.innerHTML = `<b>${hovered.name}</b> is ${d} tiles away — ${sel.name}'s range is ` +
      `${sel.minRange}-${sel.maxRange}. Move into the red outline first.`;
    return;
  }
  if (actionable(sel) && state.skillMode && skillTargets(sel, state.units).includes(hovered)) {
    const skill = CLASSES[sel.cls].skill;
    if (skill.kind === 'mend') {
      box.innerHTML = `<b>${skill.name}</b> → ${hovered.name}: restore up to 14 HP.`;
    } else {
      const bonus = skill.kind === 'charge' ? 6 : skill.kind === 'fireball' ? 3 : 2;
      const f = strikeForecast(sel, hovered, { bonusDamage: bonus, ignoreCover: skill.kind === 'charge' });
      box.innerHTML = `<b>${skill.name}</b> → <b>${hovered.name}</b>: <b>${f.damage} dmg</b>, ${f.hit}% hit. ${skill.text}`;
    }
    return;
  }
  box.innerHTML = `<b>${hovered.name}</b> (${CLASSES[hovered.cls].label}) — ` +
    `${hovered.hp}/${hovered.maxHp} HP on ${terrainAt(hovered.x, hovered.y).name}.`;
}

async function onClick(tile) {
  if (state.phase !== 'player' || state.busy) return;
  state.cursor = tile;
  const occupant = unitAt(state.units, tile.x, tile.y);
  const sel = state.selected;

  if (actionable(sel) && state.skillMode) {
    if (occupant && skillTargets(sel, state.units).includes(occupant)) {
      return playerSkill(sel, occupant);
    }
    state.skillMode = false;
    state.skillTiles = null;
    log('Skill cancelled.');
    refreshUi();
    return;
  }
  if (actionable(sel) && occupant && occupant.side === 'enemy' && inWeaponRange(sel, occupant)) {
    return playerAttack(sel, occupant);
  }
  if (actionable(sel) && !sel.moved && state.moveTiles?.has(tileKey(tile.x, tile.y)) &&
      !(occupant && occupant !== sel)) {
    if (tile.x === sel.x && tile.y === sel.y) { /* stay put: fall through */ }
    else return playerMove(sel, state.moveTiles.get(tileKey(tile.x, tile.y)));
  }
  if (occupant) {
    sfx.select();
    selectUnit(occupant);
    updatePreview(tile);
  }
}

function onKey(action) {
  const c = { ...state.cursor };
  if (action === 'left') c.x = Math.max(0, c.x - 1);
  else if (action === 'right') c.x = Math.min(11, c.x + 1);
  else if (action === 'up') c.y = Math.max(0, c.y - 1);
  else if (action === 'down') c.y = Math.min(8, c.y + 1);
  else if (action === 'confirm') return onClick({ ...state.cursor });
  else if (action === 'cancel') {
    if (state.skillMode) { state.skillMode = false; state.skillTiles = null; refreshUi(); }
    else deselect();
    return;
  } else if (action === 'next') {
    const ready = living(state.units, 'player').filter((u) => !u.acted);
    if (ready.length) {
      const idx = ready.indexOf(state.selected);
      const next = ready[(idx + 1) % ready.length];
      state.cursor = { x: next.x, y: next.y };
      sfx.select();
      selectUnit(next);
    }
    return;
  } else if (action === 'endTurn') return enemyPhase();
  onHover(c);
}

// --- Side panel ---------------------------------------------------------------

function refreshUi() {
  el('phase').textContent = state.phase === 'over'
    ? `Turn ${state.turn} — battle over`
    : state.phase === 'enemy'
      ? `Turn ${state.turn} — enemy phase`
      : `Turn ${state.turn} — your move`;

  el('order').innerHTML = turnOrder(state.units).map((u) =>
    `<span class="chip ${u.side === 'enemy' ? 'foe' : ''} ${u.acted ? 'done' : ''} ` +
    `${state.selected === u ? 'active' : ''}">${u.side === 'player' ? '◆' : '▲'} ${u.name} ·${u.spd}</span>`,
  ).join('');

  const sel = state.selected;
  const card = el('unitCard');
  if (sel) {
    const cls = CLASSES[sel.cls];
    const tile = terrainAt(sel.x, sel.y);
    card.innerHTML =
      `<span class="name" style="color:${cls.color}">${sel.name}</span> ` +
      `${cls.label}${sel.boss ? ' ★ BOSS' : ''} · ${sel.side === 'player' ? 'your hero' : 'Ashen Host'}<br>` +
      `<div class="hpbar ${sel.side === 'enemy' ? 'foe' : ''}"><i style="width:${(sel.hp / sel.maxHp) * 100}%"></i></div>` +
      `HP <b>${sel.hp}/${sel.maxHp}</b> on ${tile.name}` +
      `<div class="stats"><span>ATK ${sel.atk}</span><span>DEF ${sel.def}</span>` +
      `<span>MOV ${sel.mov}</span><span>Range ${sel.minRange}-${sel.maxRange}</span>` +
      `<span>SPD ${sel.spd}</span><span>${sel.acted ? 'Acted ✓' : sel.moved ? 'Moved' : 'Ready'}</span></div>` +
      `<b>${cls.skill.name}</b> ${sel.skillCd > 0 ? `(ready in ${sel.skillCd})` : '(ready!)'} — ${cls.skill.text}`;
  } else {
    card.textContent = 'Click one of your blue-banner units.';
  }

  const canAct = actionable(sel);
  const skillBtn = el('btnSkill');
  if (sel && sel.side === 'player') {
    const skill = CLASSES[sel.cls].skill;
    skillBtn.textContent = sel.skillCd > 0
      ? `${skill.name} (${sel.skillCd})`
      : `★ ${skill.name}`;
    skillBtn.disabled = !canAct || sel.skillCd > 0 ||
      !skillTargets(sel, state.units).length;
  } else {
    skillBtn.textContent = 'Skill';
    skillBtn.disabled = true;
  }
  el('btnWait').disabled = !canAct;
  el('btnEnd').disabled = state.phase !== 'player' || state.busy;
}

el('btnSkill').addEventListener('click', () => {
  const sel = state.selected;
  if (!actionable(sel) || sel.skillCd > 0) return;
  state.skillMode = !state.skillMode;
  state.skillTiles = state.skillMode
    ? skillTargets(sel, state.units).map((u) => ({ x: u.x, y: u.y }))
    : null;
  if (state.skillMode) {
    log(`${sel.name}: choose a target for ${CLASSES[sel.cls].skill.name} (gold tiles).`, 'sys');
    sfx.select();
  }
  refreshUi();
});
el('btnWait').addEventListener('click', () => {
  if (actionable(state.selected)) {
    log(`${state.selected.name} waits.`);
    afterAction(state.selected);
  }
});
el('btnEnd').addEventListener('click', enemyPhase);
el('btnRestart').addEventListener('click', resetGame);
el('ovRestart').addEventListener('click', resetGame);

bindInput(canvas, {
  onHover,
  onClick,
  onCancel: () => onKey('cancel'),
  onKey,
});

// --- Screenshot presets (?shot=1..4): ordinary reachable mid-battle states,
// arranged so each frame shows a different part of the game. -----------------

function place(unit, x, y, hp) {
  unit.x = unit.px = x;
  unit.y = unit.py = y;
  if (hp !== undefined) unit.hp = hp;
}
function byName(name) {
  return state.units.find((u) => u.name === name);
}

function applyShotPreset(n) {
  if (n === 1) {
    selectUnit(byName('Ser Roland'));
    state.cursor = { x: 4, y: 4 };
    onHover(state.cursor);
  } else if (n === 2) {
    state.turn = 3;
    place(byName('Ser Roland'), 4, 4, 29);
    place(byName('Pell'), 5, 5, 24);
    place(byName('Wren'), 5, 2, 22);
    place(byName('Ilsa'), 3, 6, 20);
    place(byName('Mother June'), 3, 4, 24);
    place(byName('Ghor'), 7, 3, 30);
    log('Turn 3: Wren lines up a shot across the river.', 'sys');
    selectUnit(byName('Wren'));
    state.cursor = { x: 8, y: 2 };
    onHover(state.cursor);
  } else if (n === 3) {
    state.turn = 5;
    place(byName('Ser Roland'), 6, 3, 24);
    place(byName('Pell'), 6, 5, 18);
    place(byName('Wren'), 5, 2, 16);
    place(byName('Ilsa'), 5, 3, 20);
    place(byName('Mother June'), 4, 4, 21);
    place(byName('Ghor'), 7, 3, 19);
    place(byName('Ash Lancer'), 7, 5, 15);
    place(byName('Ash Knight'), 8, 2, 12);
    place(byName('Morvain'), 8, 6, 21);
    state.kills = 1;
    log('Ser Roland CRITS Ghor for 12 — bridge held!', 'good');
    log('Ash Lancer misses Pell (73% hit) — Pell slips behind forest cover.', 'good');
    log('Ilsa uses Fireball!', 'sys');
    floater(byName('Ghor'), 'CRIT -12', '#ffd98a', true, 700);
    floater(byName('Pell'), 'MISS', '#cfd8e3', false, 700);
    floater(byName('Mother June'), '+9', '#a8e063', false, 700);
    selectUnit(byName('Ilsa'));
    state.skillMode = true;
    state.skillTiles = skillTargets(byName('Ilsa'), state.units)
      .map((u) => ({ x: u.x, y: u.y }));
    state.cursor = { x: 7, y: 3 };
    onHover(state.cursor);
  } else if (n === 4) {
    state.turn = 8;
    place(byName('Ser Roland'), BANNER.x, BANNER.y, 17);
    place(byName('Pell'), 8, 4, 14);
    place(byName('Wren'), 8, 1, 16);
    place(byName('Ilsa'), 7, 5, 11);
    place(byName('Mother June'), 8, 3, 19);
    for (const foe of living(state.units, 'enemy')) foe.hp = 0;
    place(byName('Warlord Vex'), 10, 4, 0);
    state.kills = 7;
    log('Warlord Vex falls! Ser Roland raises the banner.', 'sys');
    endGame(true, 'Ser Roland seized the ashen banner!');
  }
  refreshUi();
}

// --- Boot + render loop ---------------------------------------------------------

resetGame();
const shot = Number(new URLSearchParams(location.search).get('shot'));
if (shot >= 1 && shot <= 4) applyShotPreset(shot);

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastTime);
  lastTime = now;
  for (const u of state.units) {
    // slide render position toward the logical tile
    u.px += (u.x - u.px) * Math.min(1, dt / 90);
    u.py += (u.y - u.py) * Math.min(1, dt / 90);
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 280);
    if (u.shake > 0) u.shake = Math.max(0, u.shake - dt / 320);
  }
  for (const f of state.floaters) f.age += dt;
  state.floaters = state.floaters.filter((f) => f.age < 1150);
  drawScene(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
