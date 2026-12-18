#!/usr/bin/env node
'use strict';
/**
 * build1163_v0402.cjs — 1163 v0.40.2: the X axis interlock in the feeder selector form and the retainer extend alarm (Jason, 2026-12-18,
 *   after 0.40.1: "the method used to interlock the x axis is wrong. It must be done like the selector in L2_S01_TubeFeedUpstream rung 12.
 *   Your method will clear the coils every time the interlock contacts turn off." and "Also missing Waiting For Top Retainer To Extend alarm").
 *   The four programs L2_S01 / L2_S02 TubePNPUpstream / Downstream are regenerated from scripts/lib/s1/tubePNP.cjs on the 0.40.1 stamp:
 *     - X Axis Control: one Ok rung gated by both Z cylinders retracted writes OkManExtend / OkManRetract / OkAutoExtend / OkAutoRetractXAxis;
 *       q_ExtendXAxis / q_RetractXAxis set on their Ok bit and seal until the opposite Ok bit (H.okOutputs, the feeder selector form) - the
 *       interlock is out of the coil's seal, so a Z switch dropping mid-stroke never clears a coil
 *     - alarm 16 Waiting For Top Retainer To Extend (command on, delay-derived TopRetainerExtended not made, 5 s), arrays 16 -> 17
 *   +5 tags / +2 rungs per program. Nothing else in the file changes.
 *   node scripts/build1163_v0402.cjs [--dry] [--no-cover]
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, getRoutine, moduleXml, rep1, countOf } = H;
const PNP = require('./lib/s1/tubePNP.cjs');

const ROOT = path.join(__dirname, '..');
const JOB = '1163', M = '1163_Haemonetics';
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const V54 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const VERSION = '0.40.2', BASEV = '0.40.1', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.40\.1_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const count = (s, sub) => s.split(sub).length - 1;
const v = fs.readFileSync(V54, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
fs.mkdirSync(PROGDIR, { recursive: true });

const STATIONS = [{ sta: 1, staPre: null, prefix: 'L2S01 Tube Load: ' }, { sta: 2, staPre: 1, prefix: 'L2S02 Tube Load: ' }];
const SIDES = ['Upstream', 'Downstream'], AB = { Upstream: 'A', Downstream: 'B' };
const NEW_TAGS = ['OkManExtendXAxis', 'OkManRetractXAxis', 'OkAutoExtendXAxis', 'OkAutoRetractXAxis', 'AlarmTimerTopRetainerExtended'];
const OK_RUNG = 'XIC(ZAxisLeadingRetracted)XIC(ZAxisTrailingRetracted)[XIC(Status.State[1]) [XIC(HMI_Momentary.0) OTE(OkManExtendXAxis) ,XIC(HMI_Momentary.1) OTE(OkManRetractXAxis) ] ,XIO(Status.State[1]) [XIC(Status.State[22]) OTE(OkAutoExtendXAxis) ,[XIC(Status.State[37]) ,XIC(Status.State[103]) ] OTE(OkAutoRetractXAxis) ] ];';
const EXT_RUNG = '[XIO(Status.State[1]) [XIC(OkAutoExtendXAxis) ,XIC(q_ExtendXAxis) XIO(OkAutoRetractXAxis) ] ,XIC(Status.State[1]) [XIC(OkManExtendXAxis) ,XIC(q_ExtendXAxis) XIO(OkManRetractXAxis) ] ]OTE(q_ExtendXAxis);';
const RET_RUNG = '[XIO(Status.State[1]) [XIC(OkAutoRetractXAxis) ,XIC(q_RetractXAxis) XIO(OkAutoExtendXAxis) ] ,XIC(Status.State[1]) [XIC(OkManRetractXAxis) ,XIC(q_RetractXAxis) XIO(OkManExtendXAxis) ] ]OTE(q_RetractXAxis);';
const AL16 = '[XIO(Lockout) XIC(q_ExtendTopRetainer) XIO(TopRetainerExtended) TON(AlarmTimerTopRetainerExtended,?,?) XIC(AlarmTimerTopRetainerExtended.DN) ,XIC(Alarm[16].Active) XIO(FaultReset) ][OTE(Alarm[16].Active) ,ONS(AlarmONS.16) CONCAT(g_L2StationList[StaNum],AlarmList[16],Alarm[16].Message) ];';
const tagNames = (p) => [...p.matchAll(/<Tag Name="([^"]+)"/g)].map((m) => m[1]);
const texts = (p, rn) => rungList(getRoutine(p, rn) || fail(rn)).map(rungText);
const NAMES = [];
for (const s of STATIONS) {
  const built = SIDES.map((side) => {
    const cfg = { sta: s.sta, staPre: s.staPre, side, ab: AB[side], feeder: 'L2_S' + String(s.sta).padStart(2, '0') + '_TubeFeed' + side, prefix: s.prefix };
    const g = PNP.build({ S01, S05, TRK, cfg });
    must(g.PROG === PNP.progName(s.sta, side), 'program name');
    return g;
  });
  const strip = (t) => t.replace(/\[\d+,'/g, "[n,'").replace(/\$00/g, '').replace(/Name="LEN"[^>]*Value="\d+"/g, 'LEN');
  must(strip(built[1].xml) === strip(built[0].xml.split('Upstream').join('Downstream').replace(/NestNumA\b/g, 'NestNumB').replace(/(SingleStep|SingleCycle|SingleTrigger|SingleDisableTracking|SingleClearTracking|Lockout|DryRun|Attempts|Successes|Failures|Efficiency|HMIColorStatus)A\b/g, '$1B')), 'L2_S0' + s.sta + ' Downstream is the Upstream twin');
  for (const g of built) {
    const stamp = programBody(x, g.PROG) || fail('program not in the stamp: ' + g.PROG);
    const p = g.xml;
    const was = tagNames(stamp), now = tagNames(p);
    must(was.every((n) => now.includes(n)) && now.filter((n) => !was.includes(n)).sort().join() === [...NEW_TAGS].sort().join(), g.PROG + ': exactly the four Ok bits and the retainer extend alarm timer added');
    for (const t of ['Alarm', 'AlarmList']) must(new RegExp('<Tag Name="' + t + '"[^>]*Dimensions="17"').test(p), g.PROG + ': ' + t + ' sized 17');
    must(count((/<Tag Name="AlarmList"[\s\S]*?<\/Tag>/.exec(p) || [''])[0], "'Waiting For Top Retainer To Extend$00") === 1, g.PROG + ': alarm 16 text once');
    for (const rn of ['R00_Main', 'R01_Inputs', 'R02_StateTransitions']) must(texts(p, rn).join('\n') === texts(stamp, rn).join('\n'), g.PROG + ': ' + rn + ' untouched');
    // R03: the two X output rungs become the Ok rung + two sealed-on-Ok rungs; everything else in place
    const n3 = texts(p, 'R03_StateLogic'), o3 = texts(stamp, 'R03_StateLogic');
    must(n3.length === o3.length + 1, g.PROG + ': R03 +1 rung');
    const isX = (t) => /XAxis\)/.test(t) && /OTE\((q_(Extend|Retract)XAxis|Ok\w+XAxis)\)/.test(t);
    must(n3.filter((t) => !isX(t)).join('\n') === o3.filter((t) => !isX(t)).join('\n'), g.PROG + ': R03 apart from the X rungs untouched');
    must(n3.filter(isX).join('\n') === [OK_RUNG, EXT_RUNG, RET_RUNG].join('\n'), g.PROG + ': X Axis Control in the feeder selector form');
    must(o3.filter(isX).length === 2 && o3.filter(isX).every((t) => count(t, 'XIC(ZAxisLeadingRetracted) XIC(ZAxisTrailingRetracted) ') === 2), g.PROG + ': the stamp had the series-interlock form');
    const i = n3.indexOf(OK_RUNG); must(i === o3.findIndex(isX), g.PROG + ': Ok rung sits where the X rungs were');
    // R20: alarm 16 after alarm 15, tail untouched
    const n20 = texts(p, 'R20_Alarms'), o20 = texts(stamp, 'R20_Alarms');
    must(n20.length === o20.length + 1 && n20.slice(0, 16).join('\n') === o20.slice(0, 16).join('\n') && n20[16] === AL16 && n20.slice(17).join('\n') === o20.slice(16).join('\n'), g.PROG + ': alarm 16 inserted after 15, tail untouched');
    must(countOf(p, '<Rung ') === countOf(stamp, '<Rung ') + 2 && now.length === was.length + 5, g.PROG + ': +2 rungs / +5 tags');
    must(count(x, stamp) === 1, g.PROG + ': stamp program once');
    x = x.replace(stamp, () => p);
    fs.writeFileSync(path.join(PROGDIR, g.PROG + '.xml'), p);
    NAMES.push(g.PROG);
    log.push(g.PROG + ': ' + now.length + ' tags / ' + countOf(p, '<Rung ') + ' rungs (was ' + was.length + ' / ' + countOf(stamp, '<Rung ') + '), X in the selector form, alarm 16');
  }
}
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!NAMES.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the four programs changed');
  log.push('untouched: ' + (names.length - NAMES.length) + ' programs, every module and controller tag byte-identical to the ' + BASEV + ' stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);

// ═══ gates ═══════════════════════════════════════════════════════════════════
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...NAMES.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-25).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict) || process.argv.includes('--verbose')) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW|warn/i.test(l)).slice(0, 80).join('\n'));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: nothing delivered'); process.exit(0); }

// ═══ deliver + stamp ═════════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ cover note ═══════════════════════════════════════════════════════════════
if (!NO_COVER) {
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), meta = fs.readFileSync(metaF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>Tube PNP: X interlock in the selector form, retainer extend alarm</b> (Jason, Dec 18: &ldquo;It must be done like the selector in L2_S01_TubeFeedUpstream rung 12. Your method will clear the coils every time the interlock contacts turn off.&rdquo;). In the four <code>L2_S01</code> / <code>L2_S02 TubePNP</code> programs X Axis Control is now one Ok rung gated by both Z cylinders retracted (<code>OkManExtend</code> / <code>OkManRetract</code> / <code>OkAutoExtend</code> / <code>OkAutoRetractXAxis</code>) and two coil rungs that set on their Ok bit and seal until the opposite one, so a Z switch dropping mid-stroke never clears a coil. New alarm 16 <i>Waiting For Top Retainer To Extend</i> (extend commanded, the delay-derived extended bit not made, 5 s). +5 tags / +2 rungs per program; 50 programs and every module byte-identical to 0.40.1. No review (Jason, Dec 2).</td></tr>\n</table>\n<h2>What I was given</h2>');
    fs.writeFileSync(headF, h);
  }
  const OLD_X = ' X moves only with both Z cylinders retracted;';
  const NEW_X = ' X moves only with both Z cylinders retracted, in the feeder selector form (the interlock gates the Ok bits that set the coil, the coil seals until the opposite Ok, so a dropped Z switch never clears a coil);';
  const OLD_A = 'leading and trailing nest close, retainer retract (16 alarms, 5 s).';
  const NEW_A = 'leading and trailing nest close, retainer retract and extend (17 alarms, 5 s).';
  if (meta.includes(OLD_X)) {
    must(count(meta, OLD_X) === 4 && count(meta, OLD_A) === 4, 'meta: four PNP entries');
    meta = meta.split(OLD_X).join(NEW_X).split(OLD_A).join(NEW_A);
    fs.writeFileSync(metaF, meta);
  }
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_S02_TubePNP.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  const OLDNC = '| Permissives | X extend / retract only with both Z cylinders retracted (0.40); top retainer none (Jason, 0.40.1); state 7 -> 3 with 4 / 40 / 124 on XIO(CycleRunning) (0.40) |';
  if (nc.includes(OLDNC)) {
    nc = nc.replace(OLDNC, '| Interlocks | X only with both Z cylinders retracted, in the L2_S01_TubeFeedUpstream selector form (0.40.2): one Ok rung writes `OkManExtendXAxis` / `OkManRetractXAxis` / `OkAutoExtendXAxis` / `OkAutoRetractXAxis`, the coils set on their Ok bit and seal until the opposite Ok (`H.okOutputs`); top retainer none (Jason, 0.40.1); state 7 -> 3 with 4 / 40 / 124 on XIO(CycleRunning) (0.40) |')
      .replace('· 15 Waiting For Top Retainer To Retract; one 5 s timer each (0.39) |', '· 15 Waiting For Top Retainer To Retract · 16 Waiting For Top Retainer To Extend (0.40.2); one 5 s timer each |');
    must(nc.includes('| Interlocks |') && nc.includes('16 Waiting For Top Retainer To Extend'), 'contract rewritten');
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | tube PNP X interlock in the selector form + alarm 16 retainer extend (4 programs, +5 tags / +2 rungs), cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', meta (4 entries), NAMES_CONTRACT, cost_ledger');
  const cfg = JSON.parse(fs.readFileSync(B + '/intake.json', 'utf8'));
  const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
  const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', OUT + '/' + JOB + '_CoverNote_front.html', '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
  console.log(s.out.trim().split('\n').pop()); must(s.code === 0, 'sequenceOfOperation');
  const docx = D + '/' + M + '_CoverNote.docx';
  const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8', timeout: 600000 });
  const wout = (w.stdout || '') + (w.stderr || '');
  console.log(wout.trim().split('\n').slice(-2).join('\n'));
  must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
  fs.copyFileSync(docx, H_ + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note stamped _v' + VERSION + '_' + ISO);
}
console.log('\ndone: v' + VERSION);
