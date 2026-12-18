#!/usr/bin/env node
'use strict';
/**
 * build1163_v0401.cjs — 1163 v0.40.1: the top retainer permissive removed (Jason, 2026-12-18, after 0.40: "sorry there are no required
 *   permissives for the top retainer."). The four programs L2_S01 / L2_S02 TubePNPUpstream / Downstream are regenerated from
 *   scripts/lib/s1/tubePNP.cjs on the 0.40 stamp (whose PNP programs are byte-identical to the 0.40 generator output): q_ExtendTopRetainer
 *   is the 0.39 rung again. The X permissive (both Z cylinders retracted) and the state 7 CycleRunning exit stay. One rung per program.
 *   node scripts/build1163_v0401.cjs [--dry] [--no-cover]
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
const VERSION = '0.40.1', BASEV = '0.40', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.40_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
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
const RP = '[XIC(ZAxisLeadingRetracted) XIC(ZAxisTrailingRetracted) ,XIC(XAxisLeadingExtended) XIC(XAxisTrailingExtended) ] ';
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
    must((/<Tags>[\s\S]*?<\/Tags>/.exec(p) || [''])[0] === (/<Tags>[\s\S]*?<\/Tags>/.exec(stamp) || ['x'])[0], g.PROG + ': tag block byte-identical');
    for (const rn of ['R00_Main', 'R01_Inputs', 'R02_StateTransitions', 'R20_Alarms']) must(texts(p, rn).join('\n') === texts(stamp, rn).join('\n'), g.PROG + ': ' + rn + ' untouched');
    const n3 = texts(p, 'R03_StateLogic'), o3 = texts(stamp, 'R03_StateLogic');
    must(n3.length === o3.length, g.PROG + ': R03 rung count');
    const c3 = n3.map((t, i) => (t !== o3[i] ? i : -1)).filter((i) => i >= 0);
    must(c3.length === 1 && /OTE\(q_ExtendTopRetainer\);$/.test(n3[c3[0]]), g.PROG + ': only the retainer extend rung changed');
    must(count(o3[c3[0]], RP) === 2 && o3[c3[0]].split(RP).join('') === n3[c3[0]], g.PROG + ': retainer extend = the stamp rung without its permissive');
    must(!n3.find((t) => /OTE\(q_(Extend|Retract)TopRetainer\)/.test(t) && /Axis(Leading|Trailing)/.test(t)), g.PROG + ': no retainer permissive');
    must(n3.filter((t) => /OTE\(q_(Extend|Retract)XAxis\)/.test(t) && count(t, 'XIC(ZAxisLeadingRetracted) XIC(ZAxisTrailingRetracted) ') === 2).length === 2, g.PROG + ': X permissive kept');
    must(count(x, stamp) === 1, g.PROG + ': stamp program once');
    x = x.replace(stamp, () => p);
    fs.writeFileSync(path.join(PROGDIR, g.PROG + '.xml'), p);
    NAMES.push(g.PROG);
    log.push(g.PROG + ': retainer extend rung back to the 0.39 form; tags and every other rung unchanged');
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
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>Tube PNP: top retainer permissive removed</b> (Jason, Dec 18: &ldquo;there are no required permissives for the top retainer&rdquo;). <code>q_ExtendTopRetainer</code> is the 0.39 rung again in the four <code>L2_S01</code> / <code>L2_S02 TubePNP</code> programs; the X permissive (both Z cylinders retracted) and the state 7 CycleRunning exit stay. One rung per program, no tag change; 50 programs and every module byte-identical to 0.40. Ask 140 closed. No review (Jason, Dec 2).</td></tr>\n</table>\n<h2>What I was given</h2>');
    fs.writeFileSync(headF, h);
  }
  const OLD = ' the top retainer extends only with both Z retracted or both X extended (its retraction at state 16, with Z at the pick, is unguarded);';
  const NEW = ' the top retainer has no permissive (Jason, 0.40.1);';
  if (meta.includes(OLD)) {
    must(count(meta, OLD) === 4 && count(meta, '128&ndash;139 (answered), 140 (open)') === 4, 'meta: four PNP entries');
    meta = meta.split(OLD).join(NEW).split('128&ndash;139 (answered), 140 (open)').join('128&ndash;140 (answered)');
    fs.writeFileSync(metaF, meta);
  }
  {
    const i = bk.indexOf('<tr><td>140</td>'); must(i > 0, 'ask 140 row');
    const old = bk.slice(i, bk.indexOf('</tr>', i) + 5);
    if (!old.includes(VERSION)) { bk = bk.replace(old, '<tr><td>140</td><td>Top retainer permissive: 0.40 guarded the extend direction (both Z retracted or both X extended) and asked about the retract direction. Answered Dec 18: no permissive on the top retainer; removed in ' + VERSION + '.</td><td>Jason</td></tr>'); fs.writeFileSync(backF, bk); }
  }
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_S02_TubePNP.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  const OLDNC = '| Permissives | X extend / retract only with both Z cylinders retracted; top retainer extend only with both Z retracted or both X extended (retract unguarded: state 16 with Z at the pick, ask 140); state 7 -> 3 with 4 / 40 / 124 on XIO(CycleRunning) (0.40) |';
  if (nc.includes(OLDNC)) { nc = nc.replace(OLDNC, '| Permissives | X extend / retract only with both Z cylinders retracted (0.40); top retainer none (Jason, 0.40.1); state 7 -> 3 with 4 / 40 / 124 on XIO(CycleRunning) (0.40) |'); fs.writeFileSync(ncF, nc); }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | tube PNP top retainer permissive removed (4 programs x 1 rung), cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', meta (4 entries), ask 140 answered, NAMES_CONTRACT, cost_ledger');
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
