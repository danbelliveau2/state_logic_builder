'use strict';
// prove1163_tc_unload — the TC_UnloadPNP generator (scripts/lib/tc/unloadPnp.cjs, VISION given) says the same program as the
// 1163 v0.21.1 stamp (the 0.21 return of 2026-12-08: R01 reads the vision publics into PassedA / FailedA / PassedB / FailedB,
// R03 uses the locals, HoldingA / HoldingB unlatch on the gripper opened bit alone).
//   node scripts/prove1163_tc_unload.cjs            -> rung-by-rung and tag-by-tag drift against the latest v0.21.1 stamp
//   node scripts/prove1163_tc_unload.cjs --file X   -> against that L5X instead
const fs = require('fs');
const path = require('path');
const H = require('./lib/l5xBuild.cjs');
const UNL = require('./lib/tc/unloadPnp.cjs');
const { fail, rungList, rungText, programBody, getRoutine } = H;

const ROOT = path.join(__dirname, '..');
const H_ = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163/_history';
const V53 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const fileArg = (() => { const i = process.argv.indexOf('--file'); return i >= 0 ? process.argv[i + 1] : null; })();
const FILE = fileArg || (() => {
  const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.21\.1_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort();
  return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.21.1 stamp in ' + H_);
})();
const x = fs.readFileSync(FILE, 'utf8');
const v = fs.readFileSync(V53, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const stamped = programBody(x, UNL.PROG) || fail(UNL.PROG);
const gen = UNL.build({ S01, S05, PREFIX: 'L2S11 Macaroni Load: ', STA: 11, VISION: '\\TC_MacaroniVerify.' });

let drift = 0;
const rt = (b, rn) => rungList(getRoutine(b, rn) || fail(rn)).map(rungText);
for (const rn of ['R00_Main', 'R01_Inputs', 'R02_StateTransitions', 'R03_StateLogic', 'R04_XAxisServo', 'R20_Alarms']) {
  const a = rt(stamped, rn), b = rt(gen, rn);
  const n = Math.max(a.length, b.length);
  let bad = 0;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) { bad++; if (bad <= 3) console.log('  ' + rn + ' rung ' + i + '\n    stamp: ' + (a[i] || '-').slice(0, 200) + '\n    gen  : ' + (b[i] || '-').slice(0, 200)); }
  drift += bad;
  console.log(rn + ': ' + a.length + ' stamped / ' + b.length + ' generated rungs, ' + bad + ' differ');
}
const tagsOf = (p) => { const m = new Map(); const sec = (p.match(/<Tags>([\s\S]*?)<\/Tags>/) || [])[1] || ''; for (const t of sec.matchAll(/<Tag\b[^>]*\bName="([^"]+)"[^>]*?(?:\/>|>[\s\S]*?<\/Tag>)/g)) m.set(t[1], t[0]); return m; };
const head = (t) => { const o = (t.match(/<Tag\b[^>]*>/) || [''])[0].replace(/\s+/g, ' '); const d = (t.match(/<Description>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || ''; return o + ' desc=' + d.trim(); };
const ta = tagsOf(stamped), tb = tagsOf(gen);
let tbad = 0;
for (const [n, t] of ta) { if (!tb.has(n)) { tbad++; console.log('  tag only in the stamp: ' + n); } else if (head(t) !== head(tb.get(n))) { tbad++; console.log('  tag differs: ' + n + '\n    stamp: ' + head(t) + '\n    gen  : ' + head(tb.get(n))); } }
for (const n of tb.keys()) if (!ta.has(n)) { tbad++; console.log('  tag only in the generator: ' + n); }
console.log('tags: ' + ta.size + ' stamped / ' + tb.size + ' generated, ' + tbad + ' differ (declaration and description; data and order are Studio\'s)');
drift += tbad;
console.log('\n' + path.basename(FILE) + ': ' + (drift ? drift + ' drift(s)' : '0 drift, the generator is level with the stamp'));
process.exit(drift ? 1 : 0);
