#!/usr/bin/env node
'use strict';
/**
 * build1163_v0261.cjs — 1163 v0.26.1: Jason's two answers on 0.26 (2026-12-11), exact rung swaps on the 0.26 stamp in L2_S10 and L2_S14.
 *   - ask 118: the X fault stop decelerates at HMI_XAxis.Parameters.Decel[0] (was the decel staged for the move).
 *   - state 121: the resync move to the profile position runs at AutoSpeed[0] like every other auto move (was ManualSpeed).
 *   node scripts/build1163_v0261.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.26.1.L5X --version 0.26.1 --base 0.26
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, setRungComment, programBody, getRoutine, putRungs, moduleXml, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const VERSION = '0.26.1', SHORT = 'Dec 11', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.26_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.26 stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];

for (const prog of ['L2_S10_BlueTubeCoiler', 'L2_S14_ClearTubeCoiler']) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  let p = stamp;
  const edit = (rn, fn) => { p = putRungs(p, rn, fn(rungList(getRoutine(p, rn) || fail('no routine ' + rn)))); };
  const sub = (rs, pick, a, b, what) => { const i = rs.findIndex((r) => pick(rungText(r))); must(i >= 0, what + ': rung'); const t = rungText(rs[i]); must(t.split(a).length === 2, what + ': expected once'); rs[i] = setRungText(rs[i], t.replace(a, b)); return i; };
  // 118: fault stop at Decel[0]
  edit('R04_XAxisServo', (rs) => {
    const i = sub(rs, (t) => t.includes('XAxis_MAS_Fault'), 'MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,XAxisMotionParameters.Decel,Units per sec2,No,0,Units per sec3);', 'MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,HMI_XAxis.Parameters.Decel[0],Units per sec2,No,0,Units per sec3);', 'fault stop');
    rs[i] = setRungComment(rs[i], 'Stop the X move on a fault');
    return rs;
  });
  // 121 at AutoSpeed[0]: the staging branch sets only the position, like 22 and 49
  for (const s of ['Upstream', 'Downstream']) {
    const Z = 'ZAxis' + s, R = 'RAxis' + s;
    edit('R0' + (s === 'Upstream' ? 5 : 6) + '_' + Z + 'Servo', (rs) => {
      const i = sub(rs, (t) => t.startsWith('XIC(SafetyOK)XIO(Status.State[1])[MOVE(0,' + Z + 'MotionParameters.MoveType)'),
        ',XIC(Status.State[121]) [MOVE(HMI_' + Z + '.Parameters.ManualSpeed,' + Z + 'MotionParameters.Speed) ,CPT(' + Z + 'MotionParameters.Position,HMI_' + Z + '.Parameters.Positions[3]+ZProfileOffset) ] ];',
        ',XIC(Status.State[121]) CPT(' + Z + 'MotionParameters.Position,HMI_' + Z + '.Parameters.Positions[3]+ZProfileOffset) ];', 'Z staging ' + s);
      rs[i] = setRungComment(rs[i], 'Auto Mode - 0 pick, 1 place, 2 retract, 3 coil start; 121 back onto the profile');
      return rs;
    });
    edit('R0' + (s === 'Upstream' ? 7 : 8) + '_' + R + 'Servo', (rs) => {
      const i = sub(rs, (t) => t.startsWith('XIC(SafetyOK)XIO(Status.State[1])[MOVE(0,' + R + 'MotionParameters.MoveType)'),
        ',XIC(Status.State[121]) [MOVE(HMI_' + R + '.Parameters.ManualSpeed,' + R + 'MotionParameters.Speed) ,CPT(' + R + 'MotionParameters.Position,HMI_' + R + '.Parameters.Positions[0]+RotaryProfileOffset) ] ];',
        ',XIC(Status.State[121]) CPT(' + R + 'MotionParameters.Position,HMI_' + R + '.Parameters.Positions[0]+RotaryProfileOffset) ];', 'R staging ' + s);
      rs[i] = setRungComment(rs[i], 'Auto Mode - 0 home; 121 back onto the profile');
      return rs;
    });
  }
  must(rungList(p).length === rungList(stamp).length && H.countOf(p, '<Tag Name=') === H.countOf(stamp, '<Tag Name='), prog + ' rung / tag count unchanged');
  must(H.countOf(p, 'ManualSpeed') === H.countOf(stamp, 'ManualSpeed') - 4 && H.countOf(p, 'XAxisMotionParameters.Decel,Units per sec2,No') === 0, prog + ' five rungs changed');
  let changed = 0;
  for (const rn of ['R04_XAxisServo', 'R05_ZAxisUpstreamServo', 'R06_ZAxisDownstreamServo', 'R07_RAxisUpstreamServo', 'R08_RAxisDownstreamServo']) {
    const a = rungList(getRoutine(stamp, rn)).map(rungText), b = rungList(getRoutine(p, rn)).map(rungText);
    changed += a.filter((t, i) => t !== b[i]).length;
  }
  must(changed === 5, prog + ': 5 rungs changed, got ' + changed);
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': 5 rungs swapped (R04 fault stop Decel[0]; R05-R08 121 staging without the ManualSpeed move), ' + rungList(p).length + ' rungs / ' + H.countOf(p, '<Tag Name=') + ' tags unchanged');
}
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!/TubeCoiler$/.test(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the two programs changed');
  log.push('untouched: ' + (names.length - 2) + ' programs, every module and controller tag byte-identical to the 0.26 stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, 'L2_S10_BlueTubeCoiler.xml'), path.join(PROGDIR, 'L2_S14_ClearTubeCoiler.xml')]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-20).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources untouched'); process.exit(0); }

// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md', ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>L2_S10 / L2_S14</b>: Jason&rsquo;s two answers on 0.26 as rung swaps &ndash; the X fault stop decelerates at <code>HMI_XAxis.Parameters.Decel[0]</code> (ask 118), and the state 121 move back onto the profile runs at AutoSpeed[0] like every other auto move (was ManualSpeed). Nothing else moved.</td><td>Jason, Dec 11: 118 use Decel[0]; why manual speed at 121 &rarr; both changed.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  bk = rep1(bk, '<tr><td>118</td><td>A fault stops an X move with MAS Move at <code>XAxisMotionParameters.Decel</code> (the decel entered for that move, Decel[1] for the coil move); a safety stop is category 0 and commands nothing. Say if the stop should use Decel[0] instead.</td><td>Jason</td></tr>',
    '<tr><td>118</td><td>A fault stops an X move with MAS Move at <code>HMI_XAxis.Parameters.Decel[0]</code> (0.26.1; 0.26 used the decel staged for the move); a safety stop is category 0 and commands nothing. The 121 move back onto the profile runs at AutoSpeed[0] (0.26.1; 0.26 used ManualSpeed).</td><td>Jason &ndash; answered: Decel[0], auto speed</td></tr>', 'ask 118');
  fs.writeFileSync(backF, bk);
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  for (const k of ['L2_S10_BlueTubeCoiler', 'L2_S14_ClearTubeCoiler']) {
    must(meta[k].notes.includes('manual speed; R 1.0 deg'), k + ' meta wording');
    meta[k].notes = meta[k].notes.replace('manual speed; R 1.0 deg', 'AutoSpeed[0]; R 1.0 deg').replace('A fault stops the X move at its own decel;', 'A fault stops the X move at Decel[0];');
  }
  fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  let nc = fs.readFileSync(ncF, 'utf8');
  nc = rep1(nc, 'un-cammed working heads MAM to home / coil start + offset at ManualSpeed;', 'un-cammed working heads MAM to home / coil start + offset at AutoSpeed[0] (0.26.1);', 'contract 121');
  nc = rep1(nc, '`MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,XAxisMotionParameters.Decel,...)`', '`MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,HMI_XAxis.Parameters.Decel[0],...)` (0.26.1, ask 118)', 'contract stops');
  fs.writeFileSync(ncF, nc);
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | Jason\'s 118 answer (Decel[0]) + 121 at AutoSpeed[0], five rung swaps per coiler; no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', ask 118 answered, meta, NAMES_CONTRACT, cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.26');
