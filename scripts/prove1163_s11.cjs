/**
 * prove1163_s11.cjs - the L2_S11_MacaroniLoadPNP generator reproduces the shipped program.
 *
 *   node scripts/prove1163_s11.cjs [--master <L5X>]
 *
 * Rebuilds L2_S11_MacaroniLoadPNP (scripts/lib/s11/macaroniLoadPnp.cjs) the way build1163TC1r1 does and compares it to
 * the program in the current master (the 0.20.1 stamp, Jason's 0.20 return taken in): every routine rung for rung
 * (comment and text, whitespace-insensitive since Studio re-spaces branch text), and the tag set (name, type, usage,
 * description). Tag order and tag data are not compared (Studio re-sorts and re-stamps them). Prints every differing
 * rung as built vs his. Exit 1 on any difference.
 */
const fs = require('fs');
const path = require('path');
const H = require('./lib/l5xBuild.cjs');
const { fail, programBody } = H;
const PNP = require('./lib/s11/macaroniLoadPnp.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const MASTER = arg('master', D + '/_history/1163_Haemonetics_v0.20.1_2026-12-04.L5X');
const V53 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');

const x = fs.readFileSync(MASTER, 'utf8'), v = fs.readFileSync(V53, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const S04 = programBody(x, 'L2_S04_SpikePNP') || fail('L2_S04_SpikePNP');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const STA = 11, STAPRE = 10, PREFIX = 'L2S11 Macaroni Load: ';

const norm = (t) => t.replace(/\s+/g, '');
const rungs = (body) => {
  const out = {};
  for (const m of body.matchAll(/<Routine\b[^>]*\bName="([^"]+)"[\s\S]*?<\/Routine>/g)) {
    out[m[1]] = [...m[0].matchAll(/<Rung\b[^>]*>([\s\S]*?)<\/Rung>/g)].map((r) => ({
      c: ((r[1].match(/<Comment>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '').trim(),
      t: ((r[1].match(/<Text>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '').trim(),
    }));
  }
  return out;
};
const tags = (body) => {
  const out = new Map();
  for (const m of body.matchAll(/<Tag\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Tag>)/g)) {
    const a = (k) => ((new RegExp('\\b' + k + '="([^"]*)"').exec(m[1]) || [])[1] || '');
    const desc = (((m[2] || '').match(/<Description>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '').trim();
    out.set(a('Name'), [a('TagType'), a('DataType'), a('Dimensions'), a('Usage'), a('AliasFor'), desc].join('|'));
  }
  return out;
};

const name = PNP.PROG;
const mine = PNP.build({ S01, S04, S05, TRK, PREFIX, STA, STAPRE });
const his = programBody(x, name) || fail('master has no ' + name);
const rm = rungs(mine), rh = rungs(his);
let bad = 0, exact = 0, total = 0;
for (const rn of new Set([...Object.keys(rm), ...Object.keys(rh)])) {
  const a = rm[rn] || [], b = rh[rn] || [];
  if (a.length !== b.length) { bad++; console.log(`!! ${name}/${rn}: ${a.length} rungs built, ${b.length} in the master`); }
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const p = a[i] || { c: '', t: '' }, q = b[i] || { c: '', t: '' };
    total++;
    if (p.t === q.t && p.c === q.c) exact++;
    if (norm(p.t) !== norm(q.t) || p.c !== q.c) { bad++; console.log(`!! ${rn} rung ${i}\n   built: ${JSON.stringify(p.c)}\n          ${p.t}\n   his:   ${JSON.stringify(q.c)}\n          ${q.t}`); }
  }
}
const tm = tags(mine), th = tags(his);
for (const [n, d] of tm) if (!th.has(n)) { bad++; console.log(`!! built tag ${n} is not in the master`); } else if (th.get(n) !== d) { bad++; console.log(`!! tag ${n} differs\n   built: ${d}\n   his:   ${th.get(n)}`); }
for (const n of th.keys()) if (!tm.has(n)) { bad++; console.log(`!! master tag ${n} is not built`); }
console.log(`${name} vs ${path.basename(MASTER)}: ${Object.keys(rm).length} routines, ${total} rungs (${exact} byte-identical, the rest Studio spacing only), ${tm.size} tags - ${bad ? bad + ' difference(s)' : 'every rung and tag matches'}; tag order and data not compared`);
process.exit(bad ? 1 : 0);
