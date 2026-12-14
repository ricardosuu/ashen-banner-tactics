// units.js — class definitions and the two armies. Each class has a distinct
// silhouette (drawn in render.js), a weapon range band and one signature
// skill with a cooldown, so positioning and skill timing drive the battle.

export const CLASSES = {
  knight: {
    label: 'Knight', glyph: 'K', color: '#4a90d9', trim: '#dceeff',
    hp: 34, atk: 11, def: 6, mov: 5, spd: 5, minRange: 1, maxRange: 1,
    skill: { name: 'Charge', cooldown: 3, kind: 'charge',
      text: 'Strike for +6 damage; knockback feel, ignores forest cover.' },
  },
  lancer: {
    label: 'Lancer', glyph: 'L', color: '#39b5a8', trim: '#d8fff8',
    hp: 28, atk: 10, def: 4, mov: 6, spd: 8, minRange: 1, maxRange: 1,
    skill: { name: 'Pierce', cooldown: 3, kind: 'pierce',
      text: 'Hit the target and the foe directly behind it.' },
  },
  archer: {
    label: 'Archer', glyph: 'A', color: '#7ac74f', trim: '#efffdc',
    hp: 22, atk: 10, def: 2, mov: 5, spd: 9, minRange: 2, maxRange: 3,
    skill: { name: 'Volley', cooldown: 3, kind: 'volley',
      text: 'Rain arrows on a 3x3 area at range 2-3 (60% damage).' },
  },
  mage: {
    label: 'Mage', glyph: 'M', color: '#b06fd6', trim: '#f3e2ff',
    hp: 20, atk: 13, def: 1, mov: 4, spd: 6, minRange: 1, maxRange: 2,
    skill: { name: 'Fireball', cooldown: 4, kind: 'fireball',
      text: 'Explosive blast: full damage to target, half to neighbours.' },
  },
  cleric: {
    label: 'Cleric', glyph: 'C', color: '#f2d06b', trim: '#fff6d8',
    hp: 24, atk: 7, def: 3, mov: 5, spd: 7, minRange: 1, maxRange: 2,
    skill: { name: 'Mend', cooldown: 2, kind: 'mend',
      text: 'Restore 14 HP to an ally within range 2.' },
  },
  brute: {
    label: 'Brute', glyph: 'B', color: '#c2503c', trim: '#ffd9cf',
    hp: 36, atk: 12, def: 4, mov: 4, spd: 4, minRange: 1, maxRange: 1,
    skill: { name: 'Smash', cooldown: 3, kind: 'charge',
      text: 'Heavy blow for +6 damage.' },
  },
  hexer: {
    label: 'Hexer', glyph: 'H', color: '#8a4a6b', trim: '#ffd7ec',
    hp: 21, atk: 12, def: 2, mov: 4, spd: 6, minRange: 1, maxRange: 2,
    skill: { name: 'Hexblast', cooldown: 4, kind: 'fireball',
      text: 'Dark blast with splash damage.' },
  },
  warlord: {
    label: 'Warlord', glyph: 'W', color: '#8f1f1f', trim: '#ffb03a',
    hp: 52, atk: 15, def: 7, mov: 5, spd: 7, minRange: 1, maxRange: 1,
    skill: { name: 'Cleave', cooldown: 3, kind: 'cleave',
      text: 'Hits the target and every adjacent foe of the warlord.' },
  },
};

let nextId = 1;

function makeUnit(side, cls, name, x, y, bonus = {}) {
  const base = CLASSES[cls];
  const maxHp = base.hp + (bonus.hp || 0);
  return {
    id: nextId++,
    side, cls, name, x, y,
    maxHp, hp: maxHp,
    atk: base.atk + (bonus.atk || 0),
    def: base.def + (bonus.def || 0),
    mov: base.mov, spd: base.spd,
    minRange: base.minRange, maxRange: base.maxRange,
    skillCd: 0,
    moved: false, acted: false,
    boss: Boolean(bonus.boss),
    px: x, py: y, // render position (floats, for slide animation)
    flash: 0, shake: 0,
  };
}

// Your five heroes start on the west bank; the Ashen Host (seven strong,
// led by Warlord Vex) guards the bridge, the east bank and the banner.
export function createArmies() {
  nextId = 1;
  const heroes = [
    makeUnit('player', 'knight', 'Ser Roland', 1, 4),
    makeUnit('player', 'lancer', 'Pell', 2, 6),
    makeUnit('player', 'archer', 'Wren', 1, 2),
    makeUnit('player', 'mage', 'Ilsa', 0, 5),
    makeUnit('player', 'cleric', 'Mother June', 0, 3),
  ];
  const host = [
    makeUnit('enemy', 'brute', 'Ghor', 7, 3),
    makeUnit('enemy', 'lancer', 'Ash Lancer', 8, 5),
    makeUnit('enemy', 'archer', 'Ash Archer', 9, 1),
    makeUnit('enemy', 'hexer', 'Morvain', 9, 6),
    makeUnit('enemy', 'knight', 'Ash Knight', 8, 2),
    makeUnit('enemy', 'brute', 'Brakk', 10, 5),
    makeUnit('enemy', 'warlord', 'Warlord Vex', 10, 3, { boss: true }),
  ];
  return [...heroes, ...host];
}

export function living(units, side) {
  return units.filter((u) => u.hp > 0 && (!side || u.side === side));
}

// Turn-order strip: fastest first; ties broken by side then name so the
// order is stable between renders.
export function turnOrder(units) {
  return living(units).slice().sort((a, b) =>
    b.spd - a.spd ||
    (a.side === b.side ? a.name.localeCompare(b.name) : a.side === 'player' ? -1 : 1));
}
