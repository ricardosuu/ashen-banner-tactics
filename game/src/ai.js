// ai.js — the Ashen Host's brain. Each enemy scores every tile it can reach
// combined with every hero it could strike from there, favouring kills,
// weak targets and good terrain, then walks and attacks. Ranged units keep
// their distance; the warlord guards the banner until heroes close in.

import { BANNER, manhattan, reachableTiles, terrainAt } from './board.js';
import { inWeaponRange, skillTargets, strikeForecast } from './combat.js';
import { CLASSES, living } from './units.js';

// Returns a plan: { pathNode, target|null, useSkill } for one enemy unit.
export function planEnemyMove(unit, units) {
  const heroes = living(units, 'player');
  const reach = reachableTiles(unit, units);
  const skillReady = unit.skillCd <= 0;
  let best = null;

  for (const node of reach.values()) {
    const probe = { ...unit, x: node.x, y: node.y };
    const tile = terrainAt(node.x, node.y);
    // Standing in forest/on the banner is worth points; rivers are not.
    let groundScore = tile.def * 3 + tile.dodge * 0.15;
    if (unit.boss) {
      // Vex holds near the banner unless a hero is close enough to punish.
      const nearest = Math.min(...heroes.map((h) => manhattan(node.x, node.y, h.x, h.y)));
      groundScore += nearest <= 3 ? 0 : -manhattan(node.x, node.y, BANNER.x, BANNER.y) * 2.2;
    }
    for (const hero of heroes) {
      if (!inWeaponRange(probe, hero)) continue;
      const f = strikeForecast(probe, hero);
      let score = groundScore + f.damage * (f.hit / 100) * 2;
      if (f.damage >= hero.hp) score += 60;               // secure the kill
      score += (1 - hero.hp / hero.maxHp) * 14;           // finish the wounded
      if (hero.cls === 'cleric' || hero.cls === 'mage') score += 7;
      // A counterattack that would kill the attacker is a bad trade.
      if (inWeaponRange(hero, probe)) {
        const counter = strikeForecast(hero, probe);
        score -= counter.damage * (counter.hit / 100) * 0.8;
        if (counter.damage >= unit.hp) score -= 45;
      }
      const useSkill = skillReady && skillWorthIt(unit, hero, units);
      if (useSkill) score += 9;
      if (!best || score > best.score) {
        best = { score, node, target: hero, useSkill };
      }
    }
    // No attack from here: value closing the distance to the nearest hero,
    // but ranged units prefer to stop at their preferred band.
    const nearest = Math.min(...heroes.map((h) => manhattan(node.x, node.y, h.x, h.y)));
    const ideal = unit.maxRange >= 2 ? unit.maxRange : 1;
    const approach = groundScore - Math.abs(nearest - ideal) * 3 - nearest * 0.4;
    if (!best || approach > best.score) {
      best = { score: approach, node, target: null, useSkill: false };
    }
  }
  return best;
}

function skillWorthIt(unit, target, units) {
  const kind = CLASSES[unit.cls].skill.kind;
  if (kind === 'mend') return false;
  if (kind === 'cleave' || kind === 'fireball' || kind === 'volley') {
    const clustered = units.filter((u) => u.hp > 0 && u.side !== unit.side &&
      manhattan(target.x, target.y, u.x, u.y) <= 1).length;
    return clustered >= 2 || target.hp <= 12;
  }
  return target.hp <= 16 || unit.boss;
}

// Should a support enemy heal instead of attacking? (Used if a cleric-type
// ever joins the host; harmless for the current roster.)
export function planHeal(unit, units) {
  if (CLASSES[unit.cls].skill.kind !== 'mend' || unit.skillCd > 0) return null;
  const targets = skillTargets(unit, units)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  return targets[0] || null;
}
