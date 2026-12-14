// combat.js — hit/damage maths, the forecast shown before you commit, and
// resolving attacks and skills. Every modifier is named in the forecast so
// a miss or a weak hit always explains itself in the log.

import { manhattan, terrainAt, unitAt } from './board.js';
import { CLASSES } from './units.js';

export function inWeaponRange(attacker, target) {
  const d = manhattan(attacker.x, attacker.y, target.x, target.y);
  return d >= attacker.minRange && d <= attacker.maxRange;
}

// One strike's numbers. `bonusDamage` covers skills; `ignoreCover` removes
// the defender's terrain defence/dodge (knight Charge).
export function strikeForecast(attacker, defender, opts = {}) {
  const atkTile = terrainAt(attacker.x, attacker.y);
  const defTile = terrainAt(defender.x, defender.y);
  const coverDef = opts.ignoreCover ? 0 : defTile.def;
  const coverDodge = opts.ignoreCover ? 0 : defTile.dodge;
  const damage = Math.max(1,
    attacker.atk + (opts.bonusDamage || 0) - defender.def - coverDef);
  const hit = clamp(88 + atkTile.aim - coverDodge - (defender.spd - attacker.spd) * 2, 35, 100);
  const crit = clamp(5 + (attacker.spd - defender.spd) * 2, 0, 30);
  return {
    damage, hit, crit,
    notes: forecastNotes(attacker, defender, atkTile, defTile, opts),
  };
}

function forecastNotes(attacker, defender, atkTile, defTile, opts) {
  const notes = [];
  if (atkTile.aim) notes.push(`${attacker.name} on ${atkTile.name}: +${atkTile.aim}% hit`);
  if (!opts.ignoreCover && defTile.def) {
    notes.push(`${defender.name} in ${defTile.name}: ${defTile.def > 0 ? '+' : ''}${defTile.def} DEF`);
  }
  if (!opts.ignoreCover && defTile.dodge) {
    notes.push(`${defTile.name} cover: ${defTile.dodge > 0 ? '−' : '+'}${Math.abs(defTile.dodge)}% to be hit`);
  }
  if (opts.ignoreCover) notes.push('Charge ignores terrain cover');
  if (opts.bonusDamage) notes.push(`Skill bonus +${opts.bonusDamage} damage`);
  return notes;
}

// Full forecast for a normal attack, including whether the defender can
// counter (alive afterwards and attacker inside the defender's range band).
export function attackForecast(attacker, defender) {
  const strike = strikeForecast(attacker, defender);
  const counter = inWeaponRange(defender, attacker)
    ? strikeForecast(defender, attacker)
    : null;
  return { strike, counter };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Roll one strike. Returns an event describing what happened; the caller
// (main.js) turns events into log lines, floaters and sounds.
export function rollStrike(attacker, defender, rng, opts = {}) {
  const f = strikeForecast(attacker, defender, opts);
  const roll = Math.floor(rng() * 100);
  if (roll >= f.hit) {
    return { type: 'miss', attacker, defender, hitChance: f.hit, roll,
      reason: missReason(defender, f) };
  }
  const crit = rng() * 100 < f.crit;
  const damage = crit ? Math.round(f.damage * 1.6) : f.damage;
  defender.hp = Math.max(0, defender.hp - damage);
  defender.flash = 1;
  defender.shake = 1;
  return { type: crit ? 'crit' : 'hit', attacker, defender, damage,
    killed: defender.hp <= 0 };
}

function missReason(defender, f) {
  const tile = terrainAt(defender.x, defender.y);
  if (tile.dodge > 0) return `${defender.name} slips behind ${tile.name.toLowerCase()} cover`;
  if (defender.spd >= 8) return `${defender.name} is too quick`;
  return 'the blow goes wide';
}

// A normal attack plus the counterattack, as an ordered event list.
export function resolveAttack(attacker, defender, rng) {
  const events = [rollStrike(attacker, defender, rng)];
  if (defender.hp > 0 && inWeaponRange(defender, attacker)) {
    events.push(rollStrike(defender, attacker, rng));
  }
  return events;
}

// --- Skills ---------------------------------------------------------------
// Each returns events; splash/area skills can hit several units. Skills
// never trigger a counterattack — that is their tactical value.

export function skillTargets(unit, units) {
  const kind = CLASSES[unit.cls].skill.kind;
  if (kind === 'mend') {
    return units.filter((u) => u.hp > 0 && u.side === unit.side && u.hp < u.maxHp &&
      manhattan(unit.x, unit.y, u.x, u.y) <= 2);
  }
  if (kind === 'volley') {
    return units.filter((u) => u.hp > 0 && u.side !== unit.side &&
      manhattan(unit.x, unit.y, u.x, u.y) >= 2 &&
      manhattan(unit.x, unit.y, u.x, u.y) <= 3);
  }
  return units.filter((u) => u.hp > 0 && u.side !== unit.side &&
    inWeaponRange(unit, u));
}

export function resolveSkill(unit, target, units, rng) {
  const skill = CLASSES[unit.cls].skill;
  unit.skillCd = skill.cooldown;
  const events = [{ type: 'skill', attacker: unit, skillName: skill.name }];
  const foesNear = (x, y, r) => units.filter((u) =>
    u.hp > 0 && u.side !== unit.side && manhattan(x, y, u.x, u.y) <= r);

  switch (skill.kind) {
    case 'charge':
      events.push(rollStrike(unit, target, rng, { bonusDamage: 6, ignoreCover: true }));
      break;
    case 'pierce': {
      events.push(rollStrike(unit, target, rng, { bonusDamage: 2 }));
      const dx = Math.sign(target.x - unit.x);
      const dy = Math.sign(target.y - unit.y);
      const behind = unitAt(units, target.x + dx, target.y + dy);
      if (behind && behind.side !== unit.side) {
        events.push(rollStrike(unit, behind, rng, { bonusDamage: 2 }));
      }
      break;
    }
    case 'fireball': {
      events.push(rollStrike(unit, target, rng, { bonusDamage: 3 }));
      for (const splash of foesNear(target.x, target.y, 1)) {
        if (splash === target) continue;
        events.push(rollStrike(unit, splash, rng, { bonusDamage: -4 }));
      }
      break;
    }
    case 'volley': {
      const area = units.filter((u) => u.hp > 0 && u.side !== unit.side &&
        Math.abs(u.x - target.x) <= 1 && Math.abs(u.y - target.y) <= 1);
      for (const victim of area) {
        events.push(rollStrike(unit, victim, rng, { bonusDamage: -3 }));
      }
      break;
    }
    case 'cleave': {
      for (const victim of foesNear(unit.x, unit.y, 1)) {
        events.push(rollStrike(unit, victim, rng, { bonusDamage: 2 }));
      }
      break;
    }
    case 'mend': {
      const healed = Math.min(14, target.maxHp - target.hp);
      target.hp += healed;
      events.push({ type: 'heal', attacker: unit, defender: target, damage: healed });
      break;
    }
    default:
      break;
  }
  return events;
}
