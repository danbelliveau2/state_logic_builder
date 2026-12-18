#!/usr/bin/env node
'use strict';
/**
 * build1163_v041.cjs — 1163 v0.41 (Jason, 2026-12-18, after 0.40.2: "I want the blade logic fixed, and the Waiting For Nest Openers To Open
 *   alarms added."), on the 0.40.2 stamp:
 *     - L2_S04_SpikeEscapement: Blade Control in the feeder selector form (rung swap) - one Ok rung writes OkManExtend / OkManRetract /
 *       OkAutoExtend / OkAutoRetractEscapement, the retract branches gated by ShuttleAtLoad, the extend branches free as before; the two coil
 *       rungs set on their Ok bit and seal until the opposite Ok. Four BOOL tags added, one rung more. The series XIC(ShuttleAtLoad) is gone.
 *     - the four L2_S01 / L2_S02 TubePNP programs regenerated from scripts/lib/s1/tubePNP.cjs: alarms 17 / 18 Waiting For Leading / Trailing
 *       Nest Opener To Open (extend commanded, the delay-derived extended bit not made, 5 s), arrays 17 -> 19, two alarm timers.
 *   node scripts/build1163_v041.cjs [--dry] [--no-cover]
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, getRoutine, moduleXml, rep1, countOf, newRung, renumber } = H;
const PNP = require('./lib/s1/tubePNP.cjs');

const ROOT = path.join(__dirname, '..');
const JOB = '1163', M = '1163_Haemonetics';
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const V54 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const VERSION = '0.41', BASEV = '0.40.2', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.40\.2_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const count = (s, sub) => s.split(sub).length - 1;
const v = fs.readFileSync(V54, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const tagNames = (p) => [...p.matchAll(/<Tag Name="([^"]+)"/g)].map((m) => m[1]);
const texts = (p, rn) => rungList(getRoutine(p, rn) || fail(rn)).map(rungText);
fs.mkdirSync(PROGDIR, { recursive: true });
const TOUCHED = [];

// ═══ 1. the escapement blade, by rung swap ══════════════════════════════════
{
  const PROG = 'L2_S04_SpikeEscapement';
  const stamp = programBody(x, PROG) || fail(PROG);
  const OLD_RET = '[XIO(Status.State[1]) XIC(ShuttleAtLoad) [[XIC(Status.State[10]) ,XIC(Status.State[28]) ] ,XIC(q_RetractEscapement) XIO(Status.State[19]) XIO(Status.State[37]) XIO(Status.State[100]) ] ,XIC(Status.State[1]) XIC(ShuttleAtLoad) [XIC(HMI_Momentary.12) ,XIC(q_RetractEscapement) XIO(HMI_Momentary.11) ] ]OTE(q_RetractEscapement);';
  const OLD_EXT = '[XIO(Status.State[1]) [[XIC(Status.State[19]) ,XIC(Status.State[37]) ,XIC(Status.State[100]) ] ,XIC(q_ExtendEscapement) XIO(Status.State[10]) XIO(Status.State[28]) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.11) ,XIC(q_ExtendEscapement) XIO(HMI_Momentary.12) ] ]OTE(q_ExtendEscapement);';
  const [ok, ext, ret] = H.okOutputs('Blade Control, retracted only with the shuttle at a load position', 'Escapement', { ret: 'XIC(ShuttleAtLoad) ' }, H.states([19, 37, 100]), H.states([10, 28]), 11, 12);
  must(ok[1].startsWith('[XIC(Status.State[1]) [XIC(HMI_Momentary.11) OTE(OkManExtendEscapement) ,XIC(ShuttleAtLoad) XIC(HMI_Momentary.12) OTE(OkManRetractEscapement) ] ,XIO(Status.State[1]) [[XIC(Status.State[19]) ,XIC(Status.State[37]) ,XIC(Status.State[100]) ] OTE(OkAutoExtendEscapement) ,XIC(ShuttleAtLoad) [XIC(Status.State[10]) ,XIC(Status.State[28]) ] OTE(OkAutoRetractEscapement) ] ];'), 'blade Ok rung form');
  const m = /(<Routine\b[^>]*\bName="R03_StateLogic"[\s\S]*?<RLLContent>)([\s\S]*?)(<\/RLLContent>)/.exec(stamp) || fail('R03');
  const eol = m[2].startsWith('\r\n') ? '\r\n' : '\n';
  const rungs = rungList(m[2]);
  must(m[2] === eol + rungs.join(eol) + eol, 'R03: rung list round-trips');
  const iR = rungs.findIndex((r) => rungText(r) === OLD_RET), iE = rungs.findIndex((r) => rungText(r) === OLD_EXT);
  must(iR >= 0 && iE === iR + 1, 'the two blade rungs, retract then extend, in the series form');
  const fresh = [ok, ret, ext].map(([c, t]) => newRung(c, t).split('\n').join(eol));
  const out = [...rungs.slice(0, iR), ...fresh, ...rungs.slice(iE + 1)];
  let body = stamp.slice(0, m.index) + m[1] + eol + renumber(out.join(eol)) + eol + m[3] + stamp.slice(m.index + m[0].length);
  // the four Ok bits, sorted (case-insensitive) just before ONS
  const marker = '<Tag Name="ONS"';
  must(count(body, marker) === 1, 'ONS tag once');
  body = body.replace(marker, () => H.okTags('Escapement').map((t) => t.split('\n').join(eol)).join(eol) + eol + marker);
  must(tagNames(body).length === tagNames(stamp).length + 4 && tagNames(body).filter((n) => !tagNames(stamp).includes(n)).sort().join() === 'OkAutoExtendEscapement,OkAutoRetractEscapement,OkManExtendEscapement,OkManRetractEscapement', PROG + ': four Ok tags added');
  for (const rn of ['R00_Main', 'R01_Inputs', 'R02_StateTransitions', 'R04_XAxisServo', 'R20_Alarms']) if (getRoutine(stamp, rn)) must(texts(body, rn).join('\n') === texts(stamp, rn).join('\n'), PROG + ': ' + rn + ' untouched');
  const n3 = texts(body, 'R03_StateLogic'), o3 = texts(stamp, 'R03_StateLogic');
  must(n3.length === o3.length + 1 && n3.slice(0, iR).join('\n') === o3.slice(0, iR).join('\n') && n3.slice(iR + 3).join('\n') === o3.slice(iR + 2).join('\n'), PROG + ': R03 apart from the blade untouched');
  must(n3.slice(iR, iR + 3).join('\n') === [ok[1], ret[1], ext[1]].join('\n'), PROG + ': blade rungs in the selector form');
  must(!/XIC\(ShuttleAtLoad\) \[\[XIC\(Status/.test(body) && count(body, 'XIC(ShuttleAtLoad)') === 2, PROG + ': ShuttleAtLoad read in the Ok rung alone');
  must(/<RLLContent>\r\n/.test(body) === /<RLLContent>\r\n/.test(stamp), PROG + ': line endings kept');
  must(count(x, stamp) === 1, PROG + ': stamp program once');
  x = x.replace(stamp, () => body);
  fs.writeFileSync(path.join(PROGDIR, PROG + '.xml'), body);
  TOUCHED.push(PROG);
  log.push(PROG + ': Blade Control in the selector form (Ok rung + 2 coils), +4 tags / +1 rung');
}

// ═══ 2. the four PNP programs, regenerated ══════════════════════════════════
{
  const STATIONS = [{ sta: 1, staPre: null, prefix: 'L2S01 Tube Load: ' }, { sta: 2, staPre: 1, prefix: 'L2S02 Tube Load: ' }];
  const SIDES = ['Upstream', 'Downstream'], AB = { Upstream: 'A', Downstream: 'B' };
  const CYL = ['Leading', 'Trailing'];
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
      must(was.every((n) => now.includes(n)) && now.filter((n) => !was.includes(n)).sort().join() === 'AlarmTimerNestOpenerLeadingExtended,AlarmTimerNestOpenerTrailingExtended', g.PROG + ': exactly the two nest open alarm timers added');
      for (const t of ['Alarm', 'AlarmList']) must(new RegExp('<Tag Name="' + t + '"[^>]*Dimensions="19"').test(p), g.PROG + ': ' + t + ' sized 19');
      const list = (/<Tag Name="AlarmList"[\s\S]*?<\/Tag>/.exec(p) || [''])[0];
      CYL.forEach((c, i) => must(count(list, "'Waiting For " + c + " Nest Opener To Open$00") === 1 && count(p, 'AlarmList[' + (17 + i) + '],Alarm[' + (17 + i) + '].Message') === 1, g.PROG + ': alarm ' + (17 + i)));
      for (const rn of ['R00_Main', 'R01_Inputs', 'R02_StateTransitions', 'R03_StateLogic']) must(texts(p, rn).join('\n') === texts(stamp, rn).join('\n'), g.PROG + ': ' + rn + ' untouched');
      const n20 = texts(p, 'R20_Alarms'), o20 = texts(stamp, 'R20_Alarms');
      must(n20.length === o20.length + 2 && n20.slice(0, 17).join('\n') === o20.slice(0, 17).join('\n') && n20.slice(19).join('\n') === o20.slice(17).join('\n'), g.PROG + ': alarms 17 / 18 after 16, tail untouched');
      CYL.forEach((c, i) => must(n20[17 + i] === '[XIO(Lockout) XIC(q_ExtendNestOpener) XIO(NestOpener' + c + 'Extended) TON(AlarmTimerNestOpener' + c + 'Extended,?,?) XIC(AlarmTimerNestOpener' + c + 'Extended.DN) ,XIC(Alarm[' + (17 + i) + '].Active) XIO(FaultReset) ][OTE(Alarm[' + (17 + i) + '].Active) ,ONS(AlarmONS.' + (17 + i) + ') CONCAT(g_L2StationList[StaNum],AlarmList[' + (17 + i) + '],Alarm[' + (17 + i) + '].Message) ];', g.PROG + ': alarm ' + (17 + i) + ' form'));
      must(countOf(p, '<Rung ') === countOf(stamp, '<Rung ') + 2 && now.length === was.length + 2, g.PROG + ': +2 rungs / +2 tags');
      must(count(x, stamp) === 1, g.PROG + ': stamp program once');
      x = x.replace(stamp, () => p);
      fs.writeFileSync(path.join(PROGDIR, g.PROG + '.xml'), p);
      TOUCHED.push(g.PROG);
      log.push(g.PROG + ': ' + now.length + ' tags / ' + countOf(p, '<Rung ') + ' rungs (was ' + was.length + ' / ' + countOf(stamp, '<Rung ') + '), alarms 17 / 18 nest opener open');
    }
  }
}
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!TOUCHED.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the five programs changed');
  log.push('untouched: ' + (names.length - TOUCHED.length) + ' programs, every module and controller tag byte-identical to the ' + BASEV + ' stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);

// ═══ gates ═══════════════════════════════════════════════════════════════════
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...TOUCHED.map((p) => path.join(PROGDIR, p + '.xml'))]);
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
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>Escapement blade interlock in the selector form; nest opener open alarms</b> (Jason, Dec 18). <code>L2_S04_SpikeEscapement</code> Blade Control is one Ok rung (<code>OkManExtend</code> / <code>OkManRetract</code> / <code>OkAutoExtend</code> / <code>OkAutoRetractEscapement</code>, the retract branches gated by the shuttle at a load position, the extend branches free as before) and two coil rungs that set on their Ok bit and seal until the opposite one; the series <code>ShuttleAtLoad</code> contact that cleared the retract coil is gone (+4 tags, +1 rung). The four <code>L2_S01</code> / <code>L2_S02 TubePNP</code> programs get alarms 17 / 18 <i>Waiting For Leading / Trailing Nest Opener To Open</i> (open commanded, the delay-derived opened bit not made, 5 s; +2 tags, +2 rungs). 49 programs and every module byte-identical to 0.40.2. No review (Jason, Dec 2).</td></tr>\n</table>\n<h2>What I was given</h2>');
    fs.writeFileSync(headF, h);
  }
  const OLD_A = 'leading and trailing nest close, retainer retract and extend (17 alarms, 5 s).', NEW_A = 'leading and trailing nest close and open, retainer retract and extend (19 alarms, 5 s).';
  const OLD_E = 'blade retracts with the shuttle at a load position', NEW_E = 'blade retracts with the shuttle at a load position (interlock in the selector form: Ok bits gated, coils sealed on them, ' + VERSION + ')';
  if (meta.includes(OLD_A)) {
    must(count(meta, OLD_A) === 4 && count(meta, OLD_E) === 1, 'meta: four PNP entries, one escapement phrase');
    meta = meta.split(OLD_A).join(NEW_A).replace(OLD_E, NEW_E);
    fs.writeFileSync(metaF, meta);
  }
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_S02_TubePNP.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  const OLDNC = '· 16 Waiting For Top Retainer To Extend (0.40.2); one 5 s timer each |';
  if (nc.includes(OLDNC)) { nc = nc.replace(OLDNC, '· 16 Waiting For Top Retainer To Extend (0.40.2) · 17-18 Waiting For Leading / Trailing Nest Opener To Open (' + VERSION + '); one 5 s timer each |'); fs.writeFileSync(ncF, nc); }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | escapement blade interlock in the selector form (rung swap) + PNP alarms 17 / 18 nest opener open, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', meta (5 entries), NAMES_CONTRACT, cost_ledger');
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
