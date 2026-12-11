#!/usr/bin/env node
'use strict';
/**
 * build1163_v027.cjs — 1163 v0.27: Jason's whole-project return of 0.26.1 taken in as is (2026-12-11 11:51 export:
 * L2_S03_SolventGripper DiagonalSlideExtended with the sensor / command terms, HoldingTube cleared on the gripper opened bit only,
 * slide position values; the rest is Studio re-serialization), plus his two consecutive-failure rules on L2_S03_SolventGripper:
 *   - tube-missing failures (31) count toward ConsecFails, not only dip failures (32);
 *   - the count rises at most once per index cycle, whatever and however many sides failed; a cycle with a success and no failure clears it.
 * Form: ConsecFailCounted BOOL latched with the count (OTL), unlatched once neither nest on station carries this station's Failure (new nests);
 * the per-side ADD / MOVE 0 leave the judge rungs. Alarm 18 text "Consecutive Dip Failures" -> "Consecutive Failures".
 *   node scripts/build1163_v027.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.27.L5X --version 0.27 --base 0.26.1
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, insertBefore, countOf, rep1, boolTag } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const VERSION = '0.27', SHORT = 'Dec 11', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const RET = D + '/returned/_1163_Haemonetics.L5X';
const PROG = 'L2_S03_SolventGripper';
const T = (s) => '\\L2_Tracking.p_Data.Nest[NestNumCurrent' + s + '].PartStatus.Station[StaNum].';
const log = [];

const ret = fs.readFileSync(RET, 'utf8');
must(/TargetName="_1163_Haemonetics" TargetType="Controller"/.test(ret) && /ExportDate="Fri Dec 11 11:51:04 2026"/.test(ret), 'the returned file is Jason\'s Dec 11 11:51 controller export');
let x = ret;
const stamp = programBody(ret, PROG) || fail('returned ' + PROG);
let p = stamp;
const CRLF = p.includes('\r\n');

const edit = (rn, fn) => { p = putRungs(p, rn, fn(rungList(getRoutine(p, rn) || fail('no routine ' + rn)))); };
const at = (rs, pick, what) => { const i = rs.findIndex((r) => pick(rungText(r))); must(i >= 0, what + ': rung not found'); return i; };
const sub = (rs, pick, a, b, what) => { const i = at(rs, pick, what); const t = rungText(rs[i]); must(t.split(a).length === 2, what + ': expected once'); rs[i] = setRungText(rs[i], t.replace(a, b)); return i; };

edit('R03_StateLogic', (rs) => {
  must(!rs.some((r) => /ONS\(ONS\.7\)/.test(rungText(r))), 'ONS.7 free');
  for (const s of ['Upstream', 'Downstream']) {
    sub(rs, (t) => t.startsWith('XIC(Status.State[40])') && t.includes('XIC(Work' + s + ')') && t.includes('OTL(' + T(s) + 'Success)'), 'OTL(' + T(s) + 'Success)MOVE(0,ConsecFails.Count);', 'OTL(' + T(s) + 'Success);', 'success ' + s);
    sub(rs, (t) => t.startsWith('XIC(Status.State[40])') && t.includes('XIC(Work' + s + ')') && t.includes('MOVE(32,'), 'OTL(' + T(s) + 'Failure)ADD(ConsecFails.Count,1,ConsecFails.Count);', 'OTL(' + T(s) + 'Failure);', 'dip failure ' + s);
  }
  const i = at(rs, (t) => t.startsWith('XIC(Status.State[40])ONS(ONS.11)'), 'last judge rung');
  rs.splice(i + 1, 0,
    newRung('Consecutive failures: one count per cycle on any side failed here (tube missing or dip), kept while those nests are on station',
      '[XIC(CycleStationBUpstream) XIC(' + T('Upstream') + 'Failure) ,XIC(CycleStationBDownstream) XIC(' + T('Downstream') + 'Failure) ]XIO(ConsecFailCounted)XIO(SingleDisableTracking)[ADD(ConsecFails.Count,1,ConsecFails.Count) ,OTL(ConsecFailCounted) ];'),
    newRung('', 'XIO(' + T('Upstream') + 'Failure)XIO(' + T('Downstream') + 'Failure)OTU(ConsecFailCounted);'),
    newRung('A cycle with a success and no failure ends the run', 'XIC(q_StationComplete)ONS(ONS.7)XIO(ConsecFailCounted)[XIC(CycleStationBUpstream) XIC(' + T('Upstream') + 'Success) ,XIC(CycleStationBDownstream) XIC(' + T('Downstream') + 'Success) ]MOVE(0,ConsecFails.Count);'));
  return rs;
});
// tag + alarm text
{
  const dipped = tagXml(p, 'Dipped') || fail('Dipped');
  p = insertBefore(p, dipped, boolTag('ConsecFailCounted', 0, { desc: 'Consec Fail Counted This Cycle' }) + (CRLF ? '\r\n' : '\n'), 'ConsecFailCounted before Dipped');
  for (const n of ['Alarm', 'AlarmList']) {
    const t = tagXml(p, n) || fail(n);
    let u = t, k = 0;
    u = u.replace(/\[(\d+),('[^']*?)Consecutive Dip Failures/g, (m, len, pre) => { k++; return '[' + (+len - 4) + ',' + pre + 'Consecutive Failures$00$00$00$00'; });
    u = u.replace(/(Name="LEN"[^>]*Value=")(\d+)("\/>\s*<DataValueMember Name="DATA"[^>]*>\s*<!\[CDATA\[)('[^']*?)Consecutive Dip Failures/g, (m, a, len, b, pre) => { k++; return a + (+len - 4) + b + pre + 'Consecutive Failures'; });
    must(k === 2 && !u.includes('Consecutive Dip Failures'), n + ': alarm 18 text renamed in L5K and decorated data (' + k + ')');
    p = p.replace(t, () => u);
  }
}
if (CRLF) p = p.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
{
  must(countOf(p, 'ADD(ConsecFails.Count') === 1 && countOf(p, 'MOVE(0,ConsecFails.Count)') === 2 && countOf(p, 'ConsecFailCounted') === 5, 'counter references');
  must(rungList(p).length === rungList(stamp).length + 3 && countOf(p, '<Tag Name=') === countOf(stamp, '<Tag Name=') + 1, 'three rungs and one tag added');
  x = x.replace(stamp, () => p);
  fs.mkdirSync(PROGDIR, { recursive: true });
  fs.writeFileSync(path.join(PROGDIR, PROG + '.xml'), p);
  const names = [...ret.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (n !== PROG) must(programBody(x, n) === programBody(ret, n), 'program changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(ret), 'nothing outside ' + PROG + ' changed');
  log.push(PROG + ': ' + rungList(p).length + ' rungs / ' + countOf(p, '<Tag Name=') + ' tags (return ' + rungList(stamp).length + ' / ' + countOf(stamp, '<Tag Name=') + '); per-side ADD / MOVE 0 off the four judge rungs, three counter rungs, ConsecFailCounted, alarm 18 Consecutive Failures');
  log.push('untouched: ' + (names.length - 1) + ' programs, every module and controller tag byte-identical to Jason\'s return');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.26\.1_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.26.1 stamp'); })();
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, PROG + '.xml')]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-20).join('\n')));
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

// Jason's export stamped; cover note sources
{
  const stampRet = H_ + '/1163_Haemonetics_v0.26.1_JasonExport_' + ISO + '.L5X';
  if (!fs.existsSync(stampRet)) fs.copyFileSync(RET, stampRet);
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md', ncF = PLAN + '/NAMES_CONTRACT_L2S03.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Jason&rsquo;s whole-project return of 0.26.1 taken in as is (<b>L2_S03_SolventGripper</b>: DiagonalSlideExtended also needs the retract sensor off and the extend command on, HoldingTube clears on the gripper opened bit only, slide position values; the rest re-serialized by Studio), plus his two rules on the S03 <b>consecutive failures</b>: tube-missing failures (31) count as well as dip failures (32), and the count rises at most once per index cycle whatever sides failed &ndash; <code>ConsecFailCounted</code> latched with the count until those nests have left; a cycle with a success and no failure clears the count at station complete. Alarm 18 reads Consecutive Failures.</td><td>Jason, Dec 11: return + 31 counted, once per cycle.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  if (!bk.includes('<tr><td>119</td>')) {
    bk = bk.replace(/(<tr><td>118<\/td>[\s\S]*?<\/tr>)\n<\/table>/, (m, p1) => p1 + '\n<tr><td>119</td><td>L2S03 consecutive failures now count once per index cycle, tube missing (31) included, cleared by a cycle with a success and no failure (Dec 11). <b>L2_S04_SpikePNP</b> still adds once per failed side at its judge; the one-nest programs count once per cycle by nature. Say if the S04 PNP should take the S03 form.</td><td>Jason</td></tr>\n</table>');
    must(bk.includes('<tr><td>119</td>'), 'ask 119 row');
    fs.writeFileSync(backF, bk);
  }
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  const m3 = meta[PROG] || fail('meta ' + PROG);
  must(m3.notes.includes('ConsecFails fault (setpoint 3)'), 'S03 meta wording');
  m3.notes = m3.notes.replace('ConsecFails fault (setpoint 3)', 'ConsecFails fault (setpoint 3): one count per index cycle on any side failed here, 31 or 32, cleared by a cycle with a success and no failure (0.27)');
  m3.extra = { ...(m3.extra || {}), Ask: ((m3.extra || {}).Ask ? (m3.extra.Ask + ', ') : '') + '119' };
  fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  if (fs.existsSync(ncF)) {
    let nc = fs.readFileSync(ncF, 'utf8');
    if (!nc.includes('ConsecFailCounted')) { nc = nc.trimEnd() + '\n\n## Consecutive failures (0.27, Jason 2026-12-11)\n| Item | Name |\n|---|---|\n| Count | `ConsecFails.Count` +1 once per index cycle when a cycling side carries `Station[StaNum].Failure` (31 tube missing or 32 dip), guarded by `ConsecFailCounted` (OTL with the count, OTU once neither nest carries `Station[StaNum].Failure`) |\n| Clear | `MOVE(0,ConsecFails.Count)` on `q_StationComplete` rising (ONS.7) with no count this cycle and a cycling side with `Success` |\n| Alarm | 18 Consecutive Failures, `GT(ConsecFails.Count,ConsecFails.Setpoint)`, setpoint 3 |\n'; fs.writeFileSync(ncF, nc); }
  }
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | Jason\'s 0.26.1 project return taken in + S03 consecutive failures once per cycle with 31; no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', ask 119, S03 meta, NAMES_CONTRACT_L2S03, cost_ledger; Jason\'s export stamped');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.26.1');
