/**
 * prove1163_v0201.cjs - the generators carry Jason's 0.20.1 edits.
 *
 *   node scripts/prove1163_v0201.cjs
 *
 * Rebuilds TC_UnloadPNP (scripts/lib/tc/unloadPnp.cjs) the way build1163TC3 does and compares it to Jason's returned
 * program: every routine rung for rung (comment and text, whitespace-insensitive since Studio re-spaces branch text),
 * and the tag set (name, type, usage, description). Rebuilds L2_S11_MacaroniLoadPNP (scripts/lib/s11/macaroniLoadPnp.cjs)
 * and checks the two rungs he changed today (q_ActuatorsSafe, p_PnpClearOfPick); the rest of that generator has not
 * carried his 0.18.1 / 0.18.2 hand edits (applied to the file by apply1163_v0182.cjs), so its drift is counted, not failed.
 * Studio re-sorted his tags and re-stamped tag data, so tag order and data are not compared. Exit 1 on any difference.
 */
const fs = require('fs');
const path = require('path');
const H = require('./lib/l5xBuild.cjs');
const { fail, programBody } = H;
const PNP = require('./lib/s11/macaroniLoadPnp.cjs');
const UNL = require('./lib/tc/unloadPnp.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163';
const RET = D + '/returned/_1163_Haemonetics.L5X';
const BASE = D + '/_history/1163_Haemonetics_v0.20_2026-12-03.L5X';
const V53 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');

const x = fs.readFileSync(BASE, 'utf8'), ret = fs.readFileSync(RET, 'utf8'), v = fs.readFileSync(V53, 'utf8');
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

let bad = 0;
function compareWhole(name, mine) {
  const his = programBody(ret, name) || fail('returned file has no ' + name);
  const rm = rungs(mine), rh = rungs(his);
  let exact = 0, total = 0;
  for (const rn of new Set([...Object.keys(rm), ...Object.keys(rh)])) {
    const a = rm[rn] || [], b = rh[rn] || [];
    if (a.length !== b.length) { bad++; console.log(`!! ${name}/${rn}: ${a.length} rungs built, ${b.length} in Jason's file`); }
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const p = a[i] || { c: '', t: '' }, q = b[i] || { c: '', t: '' };
      total++;
      if (p.t === q.t && p.c === q.c) exact++;
      if (norm(p.t) !== norm(q.t) || p.c !== q.c) { bad++; console.log(`!! ${name}/${rn} rung ${i}\n   built: ${JSON.stringify(p.c)} ${p.t}\n   his:   ${JSON.stringify(q.c)} ${q.t}`); }
    }
  }
  const tm = tags(mine), th = tags(his);
  for (const [n, d] of tm) if (!th.has(n)) { bad++; console.log(`!! ${name}: built tag ${n} is not in Jason's file`); } else if (th.get(n) !== d) { bad++; console.log(`!! ${name}: tag ${n} differs\n   built: ${d}\n   his:   ${th.get(n)}`); }
  for (const n of th.keys()) if (!tm.has(n)) { bad++; console.log(`!! ${name}: Jason's tag ${n} is not built`); }
  console.log(`${name}: ${Object.keys(rm).length} routines, ${total} rungs (${exact} byte-identical, the rest Studio spacing only), ${tm.size} tags - ${bad ? 'DIFFERS' : 'every rung and tag matches Jason\'s file'}; tag order and data not compared (Studio re-sorts and re-stamps them)`);
}
function compareRungs(name, mine, keys) {
  const his = programBody(ret, name) || fail('returned file has no ' + name);
  const rm = rungs(mine), rh = rungs(his);
  for (const [rn, key] of keys) {
    const a = (rm[rn] || []).find((r) => r.t.includes(key)), b = (rh[rn] || []).find((r) => r.t.includes(key));
    if (!a || !b) { bad++; console.log(`!! ${name}/${rn} ${key}: ${a ? '' : 'not built'} ${b ? '' : 'not in Jason\'s file'}`); continue; }
    if (norm(a.t) !== norm(b.t) || a.c !== b.c) { bad++; console.log(`!! ${name}/${rn} ${key}\n   built: ${a.t}\n   his:   ${b.t}`); }
    else console.log(`${name}/${rn} ${key}: matches Jason's rung`);
  }
  let drift = 0, total = 0;
  for (const rn of Object.keys(rh)) for (let i = 0; i < rh[rn].length; i++) { total++; const p = (rm[rn] || [])[i]; if (!p || norm(p.t) !== norm(rh[rn][i].t)) drift++; }
  console.log(`${name}: ${drift} of ${total} rungs differ from Jason's file elsewhere (his 0.18.1 / 0.18.2 hand edits were applied to the file, not to the generator - pre-existing, not part of 0.20.1)`);
}

compareRungs(PNP.PROG, PNP.build({ S01, S04, S05, TRK, PREFIX, STA, STAPRE }), [['R03_StateLogic', 'OTE(q_ActuatorsSafe)'], ['R03_StateLogic', 'OTE(p_PnpClearOfPick)']]);
compareWhole(UNL.PROG, UNL.build({ S01, S05, PREFIX, STA }));
if (bad) { console.log(`\n${bad} difference(s)`); process.exit(1); }
console.log('\nboth generators carry 0.20.1');
