#!/usr/bin/env node
'use strict';
/**
 * build1163_v040.cjs — 1163 v0.40: permissives and a CycleRunning exit on the four tube PNP heads (Jason, 2026-12-18, after 0.39:
 *   "There must be permissives to prevent the x axes from moving unless the z's are retracted. Retainer must also not be allowed to move
 *   unless z's retracted or x's extended. There must be a way out of state 7 if CycleRunning goes low.").
 *   The four programs L2_S01 / L2_S02 TubePNPUpstream / Downstream are regenerated from scripts/lib/s1/tubePNP.cjs on the 0.39 stamp
 *   (whose PNP programs are byte-identical to the 0.39 generator output):
 *     - q_ExtendXAxis / q_RetractXAxis carry both Z cylinders retracted as the permissive on both modes (the escapement blade form)
 *     - q_ExtendTopRetainer carries [both Z retracted , both X extended]; the retract direction stays unguarded because state 16 retracts the
 *       retainer with Z at the pick and X retracted (the designer's sequence) - ask 140
 *     - state 7 joins 4 / 40 / 124 in the state 3 rung: Auto Idle Ready when CycleRunning drops (the machine's form, C.r02Head)
 *   Same tags, same rung count: 3 rungs in R03 and 1 in R02 per program. Nothing else in the file changes.
 *   node scripts/build1163_v040.cjs [--dry] [--no-cover]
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
const VERSION = '0.40', BASEV = '0.39', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.39_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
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
const Z_RET = 'XIC(ZAxisLeadingRetracted) XIC(ZAxisTrailingRetracted)';
const X_EXT = 'XIC(XAxisLeadingExtended) XIC(XAxisTrailingExtended)';
const tagNames = (p) => [...p.matchAll(/<Tag Name="([^"]+)"/g)].map((m) => m[1]);
const texts = (p, rn) => rungList(getRoutine(p, rn) || fail(rn)).map(rungText);
const changed = (a, b) => { must(a.length === b.length, 'rung count'); return a.map((t, i) => (t !== b[i] ? i : -1)).filter((i) => i >= 0); };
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
    must(tagNames(p).join() === tagNames(stamp).join(), g.PROG + ': tags unchanged');
    must((/<Tags>[\s\S]*?<\/Tags>/.exec(p) || [''])[0] === (/<Tags>[\s\S]*?<\/Tags>/.exec(stamp) || ['x'])[0], g.PROG + ': tag block byte-identical');
    for (const rn of ['R00_Main', 'R01_Inputs', 'R20_Alarms']) must(texts(p, rn).join('\n') === texts(stamp, rn).join('\n'), g.PROG + ': ' + rn + ' untouched');
    // R02: only the state 3 rung, now listing 7 with 4 / 40 / 124
    const r02n = texts(p, 'R02_StateTransitions'), r02o = texts(stamp, 'R02_StateTransitions');
    const c2 = changed(r02n, r02o);
    must(c2.length === 1 && /MOVE\(3,Control\.StateReg\)/.test(r02n[c2[0]]), g.PROG + ': only the state 3 rung changed in R02');
    must(r02n[c2[0]] === '[[XIC(Status.State[2]) ,XIC(CycleStopped) ] XIC(Initialized) ,[XIC(Status.State[4]) ,XIC(Status.State[7]) ,XIC(Status.State[40]) ,XIC(Status.State[124]) ] XIO(CycleRunning) ]MOVE(3,Control.StateReg);', g.PROG + ': state 3 rung form');
    must(r02o[c2[0]] === r02n[c2[0]].replace(',XIC(Status.State[7]) ', ''), g.PROG + ': state 3 rung differs by state 7 alone');
    // R03: the two X output rungs and the retainer extend rung carry the permissive; nothing else moved
    const r03n = texts(p, 'R03_StateLogic'), r03o = texts(stamp, 'R03_StateLogic');
    const c3 = changed(r03n, r03o);
    must(c3.length === 3, g.PROG + ': three rungs changed in R03');
    const outs = c3.map((i) => (/OTE\((q_\w+)\);$/.exec(r03n[i]) || fail('no OTE'))[1]);
    must(outs.join() === 'q_ExtendXAxis,q_RetractXAxis,q_ExtendTopRetainer', g.PROG + ': X extend, X retract, retainer extend changed: ' + outs.join());
    for (const i of c3.slice(0, 2)) {
      must(count(r03n[i], Z_RET + ' ') === 2 && r03n[i].split(Z_RET + ' ').join('') === r03o[i], g.PROG + ': ' + outs[c3.indexOf(i)] + ' = the stamp rung plus the Z-retracted permissive on both modes');
    }
    const rp = '[' + Z_RET + ' ,' + X_EXT + ' ] ';
    must(count(r03n[c3[2]], rp) === 2 && r03n[c3[2]].split(rp).join('') === r03o[c3[2]], g.PROG + ': retainer extend = the stamp rung plus [Z retracted , X extended] on both modes');
    must(!r03n.find((t) => /OTE\(q_RetractTopRetainer\)/.test(t) && /ZAxisLeadingRetracted/.test(t)), g.PROG + ': retainer retract carries no permissive (state 16, ask 140)');
    must(countOf(p, '<Rung ') === countOf(stamp, '<Rung '), g.PROG + ': rung count unchanged');
    must(count(x, stamp) === 1, g.PROG + ': stamp program once');
    x = x.replace(stamp, () => p);
    fs.writeFileSync(path.join(PROGDIR, g.PROG + '.xml'), p);
    NAMES.push(g.PROG);
    log.push(g.PROG + ': 4 rungs changed (state 3 + X extend / retract + retainer extend), tags and rung count unchanged');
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
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8'), meta = fs.readFileSync(metaF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>Tube PNP: permissives and a CycleRunning exit</b> (Jason, Dec 18). In the four <code>L2_S01</code> / <code>L2_S02 TubePNP</code> programs <code>q_ExtendXAxis</code> / <code>q_RetractXAxis</code> move only with both Z cylinders retracted, and <code>q_ExtendTopRetainer</code> only with both Z retracted or both X extended (permissive on the auto and the manual branch, the escapement blade form). The retainer&rsquo;s retract direction carries no permissive: state 16 retracts it with Z at the pick and X retracted, as the sequence says (ask 140). State 7 (waiting for the tube) now falls back to Auto Idle Ready with 4 / 40 / 124 when CycleRunning drops. Four rungs per program, no tag change; 50 programs and every module byte-identical to 0.39. No review (Jason, Dec 2).</td></tr>\n</table>\n<h2>What I was given</h2>');
    fs.writeFileSync(headF, h);
  }
  const ANCHOR = 'leading and trailing nest close, retainer retract (16 alarms, 5 s).';
  const ADD = ' X moves only with both Z cylinders retracted; the top retainer extends only with both Z retracted or both X extended (its retraction at state 16, with Z at the pick, is unguarded); state 7 falls back to Auto Idle Ready with 4 / 40 / 124 when CycleRunning drops.';
  if (!meta.includes(ADD)) {
    must(count(meta, ANCHOR) === 4 && count(meta, '128&ndash;139 (answered)') === 4, 'meta: four PNP entries');
    meta = meta.split(ANCHOR).join(ANCHOR + ADD).split('128&ndash;139 (answered)').join('128&ndash;139 (answered), 140 (open)');
    fs.writeFileSync(metaF, meta);
  }
  if (!bk.includes('<tr><td>140</td>')) {
    bk = rep1(bk, '</table>\n<h2>Referenced</h2>', '<tr><td>140</td><td>Top retainer permissive. Built Dec 18 (' + VERSION + ') on the extend direction only: <code>q_ExtendTopRetainer</code> needs both Z cylinders retracted or both X cylinders extended. The retract direction is unguarded because state 16 retracts the retainer with Z at the pick and X retracted (the designer&rsquo;s sequence); a permissive on both directions would hold the head at 16. Confirm, or name the retract condition.</td><td>Jason</td></tr>\n</table>\n<h2>Referenced</h2>');
    fs.writeFileSync(backF, bk);
  }
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_S02_TubePNP.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('| Permissives |')) {
    nc = rep1(nc, '| Alarms |', '| Permissives | X extend / retract only with both Z cylinders retracted; top retainer extend only with both Z retracted or both X extended (retract unguarded: state 16 with Z at the pick, ask 140); state 7 -> 3 with 4 / 40 / 124 on XIO(CycleRunning) (0.40) |\n| Alarms |');
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | tube PNP X / retainer permissives + state 7 CycleRunning exit (4 programs x 4 rungs), cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', meta (4 entries), ask 140, NAMES_CONTRACT, cost_ledger');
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
