#!/usr/bin/env node
'use strict';
/**
 * build1163_v028.cjs — 1163 v0.28: Jason's rule "all stations follow the same consecutive-failure rules" (2026-12-11) rolled out
 * from L2_S03_SolventGripper (0.27) to every tracked station that judged per side or per judge rung:
 *   - every failure the station writes counts (the initialization failure 45 / 64 / 74 / 84 / 94 / 124 / 134, the no-pallet-part 111);
 *   - the count rises at most once per index cycle: ConsecFailCounted latched with the count, cleared once no nest on station carries
 *     this station's Failure bit; a cycle with a success and no failure clears the count at station complete.
 * Programs: L2_S04_SpikePNP and L2_S11_MacaroniLoadPNP (two nest sides, the S03 rungs), L2_S06-S09 / S12 / S13_InsertRobot (one nest).
 * Already once per cycle, untouched: L2_S01 / S02 tube feeds (one tube per cycle, good tube clears), L2_S04_SpikeEscapement (one path per
 * cycle), TC_MacaroniVerify (any failed part adds, both passed clears). L2_S10 / S14 write a failure (101 / 141) and have no counter: ask.
 *   node scripts/build1163_v028.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.28.L5X --version 0.28 --base 0.27
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, insertBefore, countOf, rep1, boolTag } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out';
const VERSION = '0.28', SHORT = 'Dec 11', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.27_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.27 stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const ROBOTS = ['L2_S06_InsertRobot', 'L2_S07_InsertRobot', 'L2_S08_InsertRobot', 'L2_S09_InsertRobot', 'L2_S12_InsertRobot', 'L2_S13_InsertRobot'];
const CHANGED = ['L2_S04_SpikePNP', 'L2_S11_MacaroniLoadPNP', ...ROBOTS];

const nest = (s) => '\\L2_Tracking.p_Data.Nest[NestNumCurrent' + s + '].PartStatus.Station[StaNum].';
const counterRungs = (sides, ons, what) => {
  const two = sides.length === 2;
  const count = (two ? '[' + sides.map((s) => 'XIC(CycleStationB' + s + ') XIC(' + nest(s) + 'Failure)').join(' ,') + ' ]' : 'XIC(CycleStationB)XIC(' + nest('') + 'Failure)') +
    'XIO(ConsecFailCounted)XIO(SingleDisableTracking)[ADD(ConsecFails.Count,1,ConsecFails.Count) ,OTL(ConsecFailCounted) ];';
  const clear = sides.map((s) => 'XIO(' + nest(s) + 'Failure)').join('') + 'OTU(ConsecFailCounted);';
  const reset = 'XIC(q_StationComplete)ONS(ONS.' + ons + ')XIO(ConsecFailCounted)' + (two ? '[' + sides.map((s) => 'XIC(CycleStationB' + s + ') XIC(' + nest(s) + 'Success)').join(' ,') + ' ]' : 'XIC(CycleStationB)XIC(' + nest('') + 'Success)') + 'MOVE(0,ConsecFails.Count);';
  return [
    newRung('Consecutive failures: one count per cycle on ' + (two ? 'any side' : 'a nest') + ' failed here (' + what + '), kept while ' + (two ? 'those nests are' : 'that nest is') + ' on station', count),
    newRung('', clear),
    newRung('A cycle with a success and no failure ends the run', reset)];
};

for (const prog of CHANGED) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  let p = stamp;
  const CRLF = p.includes('\r\n');
  const edit = (rn, fn) => { p = putRungs(p, rn, fn(rungList(getRoutine(p, rn) || fail(prog + ': no routine ' + rn)))); };
  const at = (rs, pick, what) => { const i = rs.findIndex((r) => pick(rungText(r))); must(i >= 0, prog + ' ' + what + ': rung not found'); return i; };
  const sub = (rs, pick, a, b, what) => { const i = at(rs, pick, what); const t = rungText(rs[i]); must(t.split(a).length === 2, prog + ' ' + what + ': expected once'); rs[i] = setRungText(rs[i], t.replace(a, b)); return i; };
  const sides = prog.endsWith('InsertRobot') ? [''] : ['Upstream', 'Downstream'];
  let ons, what, removed = 0;
  if (prog === 'L2_S04_SpikePNP') { ons = 10; what = 'spike released or insertion'; }
  else if (prog === 'L2_S11_MacaroniLoadPNP') { ons = 6; what = 'no pallet part or load'; }
  else { ons = 7; what = 'unfinished at initialization or insertion'; }
  edit('R03_StateLogic', (rs) => {
    if (prog === 'L2_S11_MacaroniLoadPNP') {
      const i = at(rs, (t) => t.endsWith('ONS(ONS.6)ADD(ConsecFails.Count,1,ConsecFails.Count);'), 'ONS count rung');
      rs.splice(i, 1, ...counterRungs(sides, ons, what)); removed = 1;
      must(!rs.some((r, k) => k !== i + 2 && /ONS\(ONS\.6\)/.test(rungText(r))), 'ONS.6 free after the swap');
      return rs;
    }
    must(!rs.some((r) => new RegExp('ONS\\(ONS\\.' + ons + '\\)').test(rungText(r))), 'ONS.' + ons + ' free');
    let last = -1;
    for (const s of sides) {
      sub(rs, (t) => t.startsWith('XIC(Status.State[40])') && (s === '' || t.includes('XIC(Work' + s + ')')) && t.endsWith('OTL(' + nest(s) + 'Success)MOVE(0,ConsecFails.Count);'), 'OTL(' + nest(s) + 'Success)MOVE(0,ConsecFails.Count);', 'OTL(' + nest(s) + 'Success);', 'success ' + s);
      last = sub(rs, (t) => t.startsWith('XIC(Status.State[40])') && (s === '' || t.includes('XIC(Work' + s + ')')) && t.endsWith('OTL(' + nest(s) + 'Failure)ADD(ConsecFails.Count,1,ConsecFails.Count);'), 'OTL(' + nest(s) + 'Failure)ADD(ConsecFails.Count,1,ConsecFails.Count);', 'OTL(' + nest(s) + 'Failure);', 'failure ' + s);
    }
    rs.splice(last + 1, 0, ...counterRungs(sides, ons, what));
    return rs;
  });
  if (prog === 'L2_S11_MacaroniLoadPNP') edit('R02_StateTransitions', (rs) => {
    const i = at(rs, (t) => t.includes('MOVE(34,Control.StateReg)'), 'state 34');
    const t = rungText(rs[i]);
    must(t.split(' MOVE(0,ConsecFails.Count)').length === 3, 'two MOVE 0 on the 34 rung');
    rs[i] = setRungText(rs[i], t.split(' MOVE(0,ConsecFails.Count)').join(''));
    return rs;
  });
  const cf = tagXml(p, 'ConsecFails') || fail(prog + ': ConsecFails tag');
  p = insertBefore(p, cf, boolTag('ConsecFailCounted', { desc: 'Consec Fail Counted This Cycle' }) + (CRLF ? '\r\n' : '\n'), prog + ' ConsecFailCounted');
  if (CRLF) p = p.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
  must(countOf(p, 'ADD(ConsecFails.Count') === 1 && countOf(p, 'MOVE(0,ConsecFails.Count)') === 2 && countOf(p, 'ConsecFailCounted') === 5, prog + ': counter references');
  must(rungList(p).length === rungList(stamp).length + 3 - removed && countOf(p, '<Tag Name=') === countOf(stamp, '<Tag Name=') + 1, prog + ': rung / tag counts');
  x = x.replace(stamp, () => p);
  fs.mkdirSync(PROGDIR, { recursive: true });
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': ' + rungList(stamp).length + ' -> ' + rungList(p).length + ' rungs, ' + countOf(p, '<Tag Name=') + ' tags; ONS.' + ons);
}
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!CHANGED.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the eight programs changed');
  log.push('untouched: ' + (names.length - CHANGED.length) + ' programs, every module and controller tag byte-identical to the 0.27 stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...CHANGED.map((n) => path.join(PROGDIR, n + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-30).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict)) console.log(vres.out.split('\n').filter((l) => /error|NEW/i.test(l)).slice(0, 40).join('\n'));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources untouched'); process.exit(0); }

// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>The 0.27 <b>consecutive-failure rules on every station</b> (Jason, Dec 11): every failure the station writes counts, the count rises at most once per index cycle, a cycle with a success and no failure clears it. The S03 rungs (<code>ConsecFailCounted</code> latched with the count until no nest on station carries the Failure bit, MOVE 0 at station complete) went into <b>L2_S04_SpikePNP</b> and <b>L2_S11_MacaroniLoadPNP</b> (two nest sides; the per-side ADD / MOVE 0 left the judge and the 34 rungs) and the six <b>InsertRobot</b> programs (one nest; the initialization failure now counts). Unchanged because already once per cycle: L2_S01 / S02 tube feeds, L2_S04_SpikeEscapement, TC_MacaroniVerify.</td><td>Jason, Dec 11: all stations must follow the same consecutive failure rules.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  bk = bk.replace(/<tr><td>119<\/td><td>[\s\S]*?<\/td><td>Jason<\/td><\/tr>/, '<tr><td>119</td><td>Consecutive failures on every station (Dec 11): once per index cycle, every failure written counts, a cycle with a success and no failure clears. Rolled to L2_S04_SpikePNP, L2_S11_MacaroniLoadPNP and the six InsertRobots in 0.28; the tube feeds, the spike escapement and TC_MacaroniVerify already counted that way.</td><td>Jason &ndash; answered: all stations</td></tr>');
  must(bk.includes('Jason &ndash; answered: all stations'), 'ask 119 answered');
  if (!bk.includes('<tr><td>120</td>')) {
    bk = bk.replace(/(<tr><td>119<\/td>[\s\S]*?<\/tr>)\n<\/table>/, (m, p1) => p1 + '\n<tr><td>120</td><td>Two places the rule cannot reach as built: the tube feeds do not count the prime-cycle slug (code 11, a planned cut, not a process failure) &ndash; say if it should count; L2_S10 / L2_S14 write Failure 101 / 141 only when initialization fails an unfinished nest and have no consecutive counter &ndash; say if the coilers need one.</td><td>Jason</td></tr>\n</table>');
    must(bk.includes('<tr><td>120</td>'), 'ask 120 row');
  }
  fs.writeFileSync(backF, bk);
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  for (const k of CHANGED) {
    const m = meta[k] || fail('meta ' + k);
    if (!/once per index cycle/.test(m.notes)) m.notes = m.notes.trimEnd() + ' ConsecFails (0.28): one count per index cycle on any nest failed here, the initialization failure included, cleared by a cycle with a success and no failure.';
    m.extra = { ...(m.extra || {}), Ask: ((m.extra || {}).Ask ? (m.extra.Ask + ', ') : '') + '119' };
  }
  fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | consecutive-failure rules on every station (S04 PNP, S11, six robots); no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', asks 119 / 120, meta for eight programs, cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.27');
