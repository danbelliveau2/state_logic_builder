#!/usr/bin/env node
'use strict';
/**
 * build1163_v039.cjs — 1163 v0.39: one position bit and one fault per cylinder on the four tube PNP heads (Jason, 2026-12-18, after 0.38:
 *   "For the PNPs, I would like separate local tags for each x, z, and nest opener. For example, instead of XAxisExtended, I want
 *   XAxisTrailingExtended and XAxisLeadingExtended. Then, there must be alarms for every independent cylinder (leading and trailing).").
 *   The four programs L2_S01 / L2_S02 TubePNPUpstream / Downstream are regenerated from scripts/lib/s1/tubePNP.cjs on the 0.38 stamp
 *   (whose PNP programs are byte-identical to the 0.38 generator output):
 *     - X: XAxis{Leading|Trailing}{Extended|Retracted}; Z: ZAxis{c}Retracted / AtPick / AtPlace with a place delay per cylinder;
 *       nest opener: NestOpener{c}Retracted / Extended with an open delay per cylinder; each bit reads its own cylinder's switches
 *     - transitions, Initialized and q_ActuatorsSafe read both cylinders' bits
 *     - 16 alarms: 0 Waiting For Tube Ready; 1-6 X leading / trailing extend, retract, misconfigured; 7-12 Z the same; 13-14 nest opener
 *       close; 15 top retainer retract - one alarm timer each
 *   +16 tags / +14 rungs per program. Nothing else in the file changes.
 *   node scripts/build1163_v039.cjs [--dry] [--no-cover]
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
const VERSION = '0.39', BASEV = '0.38', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.38_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const count = (s, sub) => s.split(sub).length - 1;
const v = fs.readFileSync(V54, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
fs.mkdirSync(PROGDIR, { recursive: true });

// ═══ the four programs, regenerated ═════════════════════════════════════════
const STATIONS = [{ sta: 1, staPre: null, prefix: 'L2S01 Tube Load: ' }, { sta: 2, staPre: 1, prefix: 'L2S02 Tube Load: ' }];
const SIDES = ['Upstream', 'Downstream'], AB = { Upstream: 'A', Downstream: 'B' };
const CYL = ['Leading', 'Trailing'];
const GONE = ['XAxisExtended', 'XAxisRetracted', 'ZAxisRetracted', 'ZAxisAtPick', 'ZAxisAtPlace', 'ZAxisPlaceDelay', 'NestOpenerRetracted', 'NestOpenerExtended', 'NestOpenerExtendedDelay',
  'AlarmTimerXAxisExtended', 'AlarmTimerXAxisRetracted', 'AlarmTimerXAxisMisconfigured', 'AlarmTimerZAxisExtended', 'AlarmTimerZAxisRetracted', 'AlarmTimerZAxisMisconfigured', 'AlarmTimerNestOpenerRetracted'];
const NEW = [
  ...CYL.flatMap((c) => ['XAxis' + c + 'Extended', 'XAxis' + c + 'Retracted', 'ZAxis' + c + 'Retracted', 'ZAxis' + c + 'AtPick', 'ZAxis' + c + 'AtPlace', 'ZAxis' + c + 'PlaceDelay',
    'NestOpener' + c + 'Retracted', 'NestOpener' + c + 'Extended', 'NestOpener' + c + 'ExtendedDelay']),
  ...['XAxis', 'ZAxis'].flatMap((d) => ['Extended', 'Retracted', 'Misconfigured'].flatMap((p) => CYL.map((c) => 'AlarmTimer' + d + c + p))),
  ...CYL.map((c) => 'AlarmTimerNestOpener' + c + 'Retracted')];
const ALARMS = ['Waiting For Tube Ready',
  ...CYL.map((c) => 'Waiting For ' + c + ' X Axis To Extend'), ...CYL.map((c) => 'Waiting For ' + c + ' X Axis To Retract'), ...CYL.map((c) => c + ' X Axis Sensors/Outputs Misconfigured'),
  ...CYL.map((c) => 'Waiting For ' + c + ' Z Axis To Extend'), ...CYL.map((c) => 'Waiting For ' + c + ' Z Axis To Retract'), ...CYL.map((c) => c + ' Z Axis Sensors/Outputs Misconfigured'),
  ...CYL.map((c) => 'Waiting For ' + c + ' Nest Opener To Close'), 'Waiting For Top Retainer To Retract'];
const tagNames = (p) => [...p.matchAll(/<Tag Name="([^"]+)"/g)].map((m) => m[1]);
const texts = (p, rn) => rungList(getRoutine(p, rn) || fail(rn)).map(rungText);
const diffCount = (a, b) => { must(a.length === b.length, 'rung count'); return a.filter((t, i) => t !== b[i]).length; };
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
    // tags: the sixteen combined-device tags gone, thirty-two per-cylinder tags in, nothing else moved
    const was = tagNames(stamp), now = tagNames(p);
    must(was.filter((n) => !now.includes(n)).sort().join() === [...GONE].sort().join(), g.PROG + ': exactly the combined-device tags removed');
    must(now.filter((n) => !was.includes(n)).sort().join() === [...NEW].sort().join(), g.PROG + ': exactly the per-cylinder tags added');
    must(now.length === was.length + 16, g.PROG + ': +16 tags');
    for (const n of GONE) must(!new RegExp('\\b' + n + '\\b').test(p), g.PROG + ': ' + n + ' read nowhere');
    for (const c of CYL) for (const b of ['XAxis' + c + 'Extended', 'XAxis' + c + 'Retracted', 'ZAxis' + c + 'Retracted', 'ZAxis' + c + 'AtPick', 'ZAxis' + c + 'AtPlace', 'NestOpener' + c + 'Retracted', 'NestOpener' + c + 'Extended'])
      must(count(p, 'OTE(' + b + ')') === 1, g.PROG + ': one rung writes ' + b);
    // alarms: sixteen, in order, each once in the list and one sealed rung each
    for (const t of ['Alarm', 'AlarmList']) must(new RegExp('<Tag Name="' + t + '"[^>]*Dimensions="16"').test(p), g.PROG + ': ' + t + ' sized 16');
    const list = (/<Tag Name="AlarmList"[\s\S]*?<\/Tag>/.exec(p) || fail('AlarmList'))[0];
    ALARMS.forEach((t, i) => { must(count(list, "'" + t + '$00') === 1, g.PROG + ': alarm text once: ' + t); must(count(p, 'AlarmList[' + i + '],Alarm[' + i + '].Message') === 1, g.PROG + ': alarm rung ' + i); });
    must(count(p, 'CONCAT(g_L2StationList[StaNum],AlarmList[') === 16, g.PROG + ': 16 alarm rungs');
    // routines: R00 untouched; R01 +7 (14 cylinder rungs for 7, Initialized reads both); R02 same count, eleven transitions read both cylinders; R03 one rung
    // (q_ActuatorsSafe); R20 +7 with the roll-up tail untouched
    must(texts(p, 'R00_Main').join('\n') === texts(stamp, 'R00_Main').join('\n'), g.PROG + ': R00 untouched');
    must(texts(p, 'R01_Inputs').length === texts(stamp, 'R01_Inputs').length + 7, g.PROG + ': R01 +7 rungs');
    must(diffCount(texts(p, 'R02_StateTransitions'), texts(stamp, 'R02_StateTransitions')) === 11, g.PROG + ': eleven transitions changed');
    must(diffCount(texts(p, 'R03_StateLogic'), texts(stamp, 'R03_StateLogic')) === 1, g.PROG + ': only q_ActuatorsSafe changed in R03');
    const a20 = texts(p, 'R20_Alarms'), b20 = texts(stamp, 'R20_Alarms');
    must(a20.length === b20.length + 7 && a20.slice(16).join('\n') === b20.slice(9).join('\n'), g.PROG + ': R20 +7, tail untouched');
    must(countOf(p, '<Rung ') === countOf(stamp, '<Rung ') + 14, g.PROG + ': +14 rungs');
    must(count(x, stamp) === 1, g.PROG + ': stamp program once');
    x = x.replace(stamp, () => p);
    fs.writeFileSync(path.join(PROGDIR, g.PROG + '.xml'), p);
    NAMES.push(g.PROG);
    log.push(g.PROG + ': ' + now.length + ' tags / ' + countOf(p, '<Rung ') + ' rungs (was ' + was.length + ' / ' + countOf(stamp, '<Rung ') + '), 16 alarms');
  }
}
{
  must(!/TubePNP\w+\.(Alarm|AlarmList)\[/.test(x.replace(/<Program Name="L2_S0[12]_TubePNP[\s\S]*?<\/Program>/g, '')), 'no other program reads a PNP alarm by number');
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
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8'), meta = fs.readFileSync(metaF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>Tube PNP: one bit and one fault per cylinder</b> (Jason, Dec 18: &ldquo;separate local tags for each x, z, and nest opener &hellip; alarms for every independent cylinder&rdquo;). In the four <code>L2_S01</code> / <code>L2_S02 TubePNP</code> programs the leading and the trailing cylinder of X, Z and the nest opener each read their own switches into their own bits (<code>XAxisLeadingExtended</code> / <code>XAxisTrailingExtended</code> and the like; Z at pick / at place with a place delay per cylinder, nest opener open delay per cylinder) and each carry their own faults: 16 alarms (0 Waiting For Tube Ready; 1&ndash;6 X leading / trailing extend, retract, misconfigured; 7&ndash;12 Z the same; 13&ndash;14 nest opener close; 15 top retainer retract). Transitions, Initialized and <code>q_ActuatorsSafe</code> read both cylinders. +16 tags / +14 rungs per program; 50 programs and every module byte-identical to 0.38. No review (Jason, Dec 2).</td></tr>\n</table>\n<h2>What I was given</h2>');
    fs.writeFileSync(headF, h);
  }
  const OLD_F = 'Pneumatic faults in the device form (X extend / retract / misconfigured, Z extend (neither pick nor place) / retract / misconfigured, nest close, retainer retract, 5 s).';
  const NEW_F = 'Pneumatic faults per cylinder in the device form: leading and trailing X extend / retract / misconfigured, leading and trailing Z extend (neither pick nor place) / retract / misconfigured, leading and trailing nest close, retainer retract (16 alarms, 5 s).';
  const OLD_Z = 'at the pick the extended switches are made, at the place every switch is off for the 500 ms place delay';
  const NEW_Z = 'one bit per cylinder: at the pick its extended switch is made, at the place both its switches are off for its 500 ms place delay';
  if (meta.includes(OLD_F)) {
    must(count(meta, OLD_F) === 4 && count(meta, OLD_Z) === 4 && count(meta, '128&ndash;138 (answered)') === 4, 'meta: four PNP entries');
    meta = meta.split(OLD_F).join(NEW_F).split(OLD_Z).join(NEW_Z).split('128&ndash;138 (answered)').join('128&ndash;139 (answered)');
    fs.writeFileSync(metaF, meta);
  }
  if (!bk.includes('<tr><td>139</td>')) {
    bk = rep1(bk, '</table>\n<h2>Referenced</h2>', '<tr><td>139</td><td>Leading and trailing cylinders on one valve: one local bit per cylinder per position (<code>XAxisLeadingExtended</code> / <code>XAxisTrailingExtended</code> and the like on X, Z and the nest openers) and a fault for every cylinder, instead of one bit reading both cylinders&rsquo; switches. Ruled Dec 18 (' + VERSION + '); 16 alarms per head.</td><td>Jason</td></tr>\n</table>\n<h2>Referenced</h2>');
    fs.writeFileSync(backF, bk);
  }
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_S02_TubePNP.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('XAxisLeadingExtended')) {
    const i = nc.indexOf('| Derived bits |'), j = nc.indexOf('| Node |');
    must(i > 0 && j > i, 'contract rows');
    nc = nc.slice(0, i) + '| Derived bits | one per cylinder (0.39, Jason): `XAxis{Leading|Trailing}Extended` / `Retracted`, `ZAxis{c}Retracted`, `ZAxis{c}AtPick` (ret off, ext on), `ZAxis{c}AtPlace` (both off + `ZAxis{c}PlaceDelay` 500 ms), `NestOpener{c}Retracted` / `NestOpener{c}Extended` (`NestOpener{c}ExtendedDelay` 500); transitions, Initialized and q_ActuatorsSafe read both cylinders; `TopRetainerRetracted` / `TopRetainerExtended` (delay 500), `GripperClosed` / `GripperOpened` (300 ms) |\n'
      + '| Alarms | 0 Waiting For Tube Ready (warning, state 7, 10 s) · 1-2 Leading / Trailing X extend · 3-4 X retract · 5-6 X misconfigured · 7-8 Z extend (neither pick nor place) · 9-10 Z retract · 11-12 Z misconfigured · 13-14 Leading / Trailing Nest Opener To Close · 15 Waiting For Top Retainer To Retract; one 5 s timer each (0.39) |\n' + nc.slice(j);
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | tube PNP per-cylinder bits and faults (4 programs regenerated, +16 tags / +14 rungs each), cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', meta (4 entries), ask 139, NAMES_CONTRACT, cost_ledger');
  const cfg = JSON.parse(fs.readFileSync(B + '/intake.json', 'utf8'));
  must(new RegExp(cfg.programs).test('L2_S01_TubePNPUpstream') && new RegExp(cfg.programs).test('L2_S02_TubePNPDownstream'), 'intake.json programs regex includes the PNP programs');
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
