import { SLOT_NAME } from '../config/game';
import type { GearAudit, Row } from './types';
import { mean } from './util';

const PHYS = ['Warrior', 'Rogue', 'Hunter', 'Druid-Feral', 'Druid-Guardian'];
/** Forever's Retribution/Protection Paladins and Enhancement Shamans use spell power, so their enchants aren't judged. */
const HYBRID = ['Shaman-Enhancement', 'Paladin-Retribution', 'Paladin-Protection'];
const PHYS_ONLY = ['Strength', 'Agility', 'Attack Power', 'Crusader', 'Weapon Damage', 'Thorium Spike'];
const CAST_ONLY = ['Spell Power', 'Healing', 'Intellect', 'Spirit', 'Mana', 'Insight', 'Revelation'];
const SOFT = ['Intellect', 'Mana'];

const family = (name: string): [string, number | null] => {
  let m = name.match(/^\+?(\d+)\s+(.+)$/); if (m) return [m[2].trim(), +m[1]];
  m = name.match(/^([A-Za-z ]+?)\s*\+(\d+)/); if (m) return [m[1].trim(), +m[2]];
  return [name, null];
};

/**
 * Gear check. Expected enchant slots are learnt from the raid itself: a slot counts when at least
 * half the raid enchants it (Forever has custom neck and off-hand enchants), a quarter to a half is optional.
 * gearBest: character -> the damage/healing table entry with the most complete gear (it carries enchant names).
 */
export function gearAudit(gearBest: Record<string, { entry: any; n: number }>, rows: Row[]): Record<string, GearAudit> {
  const clsOf: Record<string, string> = {};
  rows.forEach(r => { clsOf[r.player] = r.cls; });
  const tot: Record<number, number> = {}, cov: Record<number, number> = {};
  Object.values(gearBest).forEach(({ entry }) => entry.gear.forEach((g: any) => {
    if (g.id && g.slot !== 3 && g.slot !== 18) { tot[g.slot] = (tot[g.slot] || 0) + 1; if (g.permanentEnchant) cov[g.slot] = (cov[g.slot] || 0) + 1; }
  }));
  const slots = Object.keys(tot).map(Number);
  const EXPECTED = slots.filter(s => s !== 17 && (cov[s] || 0) / tot[s] >= 0.5).sort((a, b) => a - b);
  const OPTIONAL = slots.filter(s => s !== 17 && !EXPECTED.includes(s) && (cov[s] || 0) / tot[s] >= 0.25).sort((a, b) => a - b);
  const best: Record<string, [number, string]> = {};
  Object.values(gearBest).forEach(({ entry }) => entry.gear.forEach((g: any) => {
    if (!g.permanentEnchantName) return;
    const [fam, v] = family(g.permanentEnchantName);
    if (v !== null) { const k = g.slot + '|' + fam; if (!best[k] || v > best[k][0]) best[k] = [v, g.permanentEnchantName]; }
  }));
  const out: Record<string, GearAudit> = {};
  Object.keys(gearBest).forEach(p => {
    const e = gearBest[p].entry, cls = clsOf[p] || e.type || '', spec: string = e.icon || cls;
    const phys = PHYS.some(s => spec.startsWith(s)), hyb = HYBRID.some(s => spec.startsWith(s));
    const gear: Record<number, any> = {};
    e.gear.forEach((g: any) => { gear[g.slot] = g; });
    const exp = EXPECTED.filter(s => gear[s] && gear[s].id);
    if (gear[17] && gear[17].id && cls === 'Hunter') exp.push(17);
    const missing = exp.filter(s => !gear[s].permanentEnchant).map(s => SLOT_NAME[s]);
    const upgrades: string[] = [], wrong: string[] = [];
    Object.keys(gear).map(Number).sort((a, b) => a - b).forEach(s => {
      const n: string = gear[s].permanentEnchantName; if (!n) return;
      const [fam, v] = family(n);
      const b = best[s + '|' + fam];
      if (v !== null && b && b[0] > v) upgrades.push(`${SLOT_NAME[s]}: ${n} → ${b[1]}`);
      if (hyb) return;
      if (phys && CAST_ONLY.some(k => n.includes(k)) && !(SOFT.some(k => n.includes(k)) && !spec.startsWith('Warrior') && !spec.startsWith('Rogue'))) wrong.push(`${SLOT_NAME[s]}: ${n} (caster stat)`);
      if (!phys && PHYS_ONLY.some(k => n.includes(k))) wrong.push(`${SLOT_NAME[s]}: ${n} (physical stat)`);
    });
    const ilv = e.gear.filter((g: any) => g.id && g.slot !== 3 && g.slot !== 18 && g.itemLevel > 1).map((g: any) => g.itemLevel);
    const avg = e.itemLevel || (ilv.length ? Math.round(mean(ilv)!) : 0);
    const weak: string[] = [];
    [...e.gear].sort((a: any, b: any) => a.itemLevel - b.itemLevel).forEach((g: any) => {
      if ([3, 12, 13, 18].includes(g.slot) || !g.id || g.itemLevel <= 1 || (g.slot === 17 && cls !== 'Hunter')) return;
      const nm = g.name || 'item ' + g.id;
      const q = g.quality === undefined ? 3 : g.quality;
      if (q <= 2 && g.itemLevel < avg - 2) weak.push(`${SLOT_NAME[g.slot]}: ${nm} (ilvl ${g.itemLevel}, ${q === 2 ? 'green' : 'white'})`);
      else if (g.itemLevel <= avg - 12) weak.push(`${SLOT_NAME[g.slot]}: ${nm} (ilvl ${g.itemLevel})`);
    });
    const pri: string[] = [];
    if (missing.length) pri.push('enchant ' + missing.join(', ').toLowerCase());
    if (wrong.length) pri.push('swap wrong-stat enchant' + (wrong.length > 1 ? 's' : ''));
    if (weak.length) pri.push('upgrade ' + weak[0].split(':')[0].toLowerCase());
    if (upgrades.length && !missing.length) pri.push(`${upgrades.length} enchant upgrade${upgrades.length > 1 ? 's' : ''}`);
    out[p] = {
      spec: spec.replace('-', ' '), ilvl: avg, done: exp.length - missing.length, expected: exp.length, missing, upgrades, wrong, weak: weak.slice(0, 3),
      optional: OPTIONAL.filter(s => gear[s] && gear[s].id && !gear[s].permanentEnchant).map(s => SLOT_NAME[s]),
      fix: pri.length ? 'Fix: ' + pri.join('; ') + '.' : 'Fully enchanted, nothing obvious to fix.',
      items: e.gear.filter((g: any) => g.id && g.slot !== 3 && g.slot !== 18).map((g: any) => ({
        id: g.id, slot: g.slot, slotName: SLOT_NAME[g.slot], name: g.name || 'item ' + g.id, icon: g.icon, itemLevel: g.itemLevel, quality: g.quality ?? 3,
        enchant: g.permanentEnchantName || (g.permanentEnchant ? 'Enchant ' + g.permanentEnchant : undefined),
      })),
    };
  });
  return out;
}
