#!/usr/bin/env node
'use strict';
/**
 * build1163_v0361.cjs — 1163 v0.36.1: the insert robot's resume after initialization takes the machine's own form (Jason, 2026-12-18:
 * "The RestartState has not been used in other programs for initialization. It is important that there is consistency between programs.").
 *   L2_S03_SolventGripper is the twin: a `Dipped` latch (OTL at state 28, OTU at state 4, kept through every stop) and the sequence re-entered
 *   FROM STATE 4 on the held part - `[XIC(Status.State[4]) XIC(Holding) XIO(Dipped) ...]` to the pre-dip states, `XIC(Dipped)` to the post-dip ones.
 *   So on the six InsertRobots, on the 0.36 stamp: 3 / 124 -> 4 as every program (the gripper gate of 0.36 gone); 4 -> 17 also on a tube in the
 *   gripper with no solvent (XIC(TubeInRobotGripper) XIO(Dipped)); 4 -> 31 also on a tube with the solvent (XIC(Dipped)); R03 carries the Dipped
 *   latch rung after the dispense dwell; new BOOL `Dipped`; no RestartState compare anywhere. 4 -> 7 already needs the gripper empty.
 *   node scripts/build1163_v0361.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.36.1.L5X --version 0.36.1 --base 0.36
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out';
const VERSION = '0.36.1', BASEV = '0.36', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.36_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const CRLF = (s) => s.replace(/\r?\n/g, '\r\n');
const count = (s, sub) => s.split(sub).length - 1;
const once = (s, from, to, what) => { must(count(s, from) === 1, what + ': expected once, got ' + count(s, from)); return s.replace(from, () => to); };
const st = (n) => 'XIC(Status.State[' + n + '])';
const routineInner = (body, rn) => { const m = new RegExp('(<Routine\\b[^>]*\\bName="' + rn + '"[\\s\\S]*?<RLLContent>)([\\s\\S]*?)(</RLLContent>)').exec(body); return m || fail('routine ' + rn); };
const replaceRungs = (body, rn, fn) => {
  const m = routineInner(body, rn);
  const rungs = rungList(m[2]);
  must(m[2] === '\r\n' + rungs.join('\r\n') + '\r\n', rn + ': rung list round-trips');
  let n = 0;
  const out = fn(rungs).map((r) => r.replace(/(<Rung\b[^>]*\bNumber=")\d+(")/, (q, a, b) => a + (n++) + b));
  return body.replace(m[0], () => m[1] + '\r\n' + out.join('\r\n') + '\r\n' + m[3]);
};
const setText = (r, t) => r.replace(/(<Text>\r\n<!\[CDATA\[)[\s\S]*?(\]\]>\r\n<\/Text>)/, (m, p, q) => p + t + q);
const setComment = (r, c) => { must(/<Comment>/.test(r), 'rung has a comment'); return r.replace(/(<Comment>\r\n<!\[CDATA\[)[\s\S]*?(\]\]>\r\n<\/Comment>)/, (m, p, q) => p + c + q); };
const newRung = (c, t) => CRLF(H.newRung(c, t));
const addTagsBefore = (body, name, tags) => once(body, '<Tag Name="' + name + '"', tags.map((t) => CRLF(t) + '\r\n').join('') + '<Tag Name="' + name + '"', 'tag insert before ' + name);
const editRung = (body, rn, fromText, toText, comment, after = []) => replaceRungs(body, rn, (rungs) => {
  let hit = 0;
  const out = rungs.flatMap((r) => { if (rungText(r) !== fromText) return [r]; hit++; let e = setText(r, toText); if (comment !== undefined) e = setComment(e, comment); return [e, ...after]; });
  must(hit === 1, rn + ': rung found once: ' + fromText.slice(0, 70));
  return out;
});

const ROBOTS = ['L2_S06_InsertRobot', 'L2_S07_InsertRobot', 'L2_S08_InsertRobot', 'L2_S09_InsertRobot', 'L2_S12_InsertRobot', 'L2_S13_InsertRobot'];
const IDLE = 'EQ(i_RobotStatus.UserWord[0],0)XIC(i_RobotStatus.UserIn[0].0)';
const RESUME036 = (cmp) => '[' + st(3) + ' XIC(Initialized) ,' + st(124) + ' ] XIC(TubeInRobotGripper) ' + cmp + '(RestartState,28) XIC(CycleRunning) XIO(Lockout)';
const T4_036 = '[[' + st(3) + ' XIC(Initialized) ,' + st(124) + ' ] XIO(TubeInRobotGripper) ,' + st(40) + ' ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);';
const T4_NEW = '[' + st(3) + ' XIC(Initialized) ,' + st(40) + ' ,' + st(124) + ' ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);';
const T17_036 = '[' + st(16) + ' ' + IDLE + ' ,' + RESUME036('LT') + ' ]XIC(SS_OK)MOVE(17,Control.StateReg);';
const T17_NEW = '[' + st(16) + ' ' + IDLE + ' ,' + st(4) + ' XIC(TubeInRobotGripper) XIO(Dipped) ]XIC(SS_OK)MOVE(17,Control.StateReg);';
const T31_036 = '[' + st(28) + ' ' + IDLE + ' ,' + RESUME036('GE') + ' ]XIC(SS_OK)MOVE(31,Control.StateReg);';
const T31_NEW = '[' + st(28) + ' ' + IDLE + ' ,' + st(4) + ' XIC(TubeInRobotGripper) XIC(Dipped) ]XIC(SS_OK)MOVE(31,Control.StateReg);';
const DWELL = st(25) + '[TON(DispenseDwellDelay,?,?) ,TON(DispenseLongDelay,?,?) ];';
const DIPPED = '[' + st(28) + ' OTL(Dipped) ,' + st(4) + ' OTU(Dipped) ];';
function robot(p) {
  p = editRung(p, 'R02_StateTransitions', T4_036, T4_NEW, 'State 4: Start of sequence, wait for the index and a part in the nest; holding a tube it re-enters by the solvent');
  p = editRung(p, 'R02_StateTransitions', T17_036, T17_NEW, 'State 17: Pick finished, or holding a tube with no solvent, wait for the dispenser ready');
  p = editRung(p, 'R02_StateTransitions', T31_036, T31_NEW, 'State 31: Tube out of the dispenser, or holding a solvented tube, wait for the soft cap in the funnel gripper');
  p = editRung(p, 'R03_StateLogic', DWELL, DWELL, undefined, [newRung('Dipped: the solvent is applied (kept through every stop)', DIPPED)]);
  p = addTagsBefore(p, 'DispenseComplete', [H.boolTag('Dipped')]);
  return p;
}
const countTags = (p) => H.countOf(p, '<Tag Name=');
for (const prog of ROBOTS) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  const p = robot(stamp);
  must(count(p, 'RestartState,28') === 0 && count(p, '(RestartState,') === 1, prog + ': RestartState only in the restart placeholder');
  must(count(p, 'Dipped') === 6, prog + ': Dipped read / written six times (tag, 17, 31, latch rung x2, comment)');
  must(rungList(p).length === rungList(stamp).length + 1 && countTags(p) === countTags(stamp) + 1, prog + ': +1 rung, +1 tag');
  const a = rungList(stamp).map(rungText), b = rungList(p).map(rungText);
  must(a.filter((t) => !b.includes(t)).length === 3, prog + ': 3 rungs changed');
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': 4 / 17 / 31 re-entered from state 4 on the gripper and Dipped, Dipped latch rung, +1 tag (' + rungList(p).length + ' rungs / ' + countTags(p) + ' tags)');
}
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!ROBOTS.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the six programs changed');
  // the twin form: the S03 solvent gripper's Dipped latch rung has the same shape
  must(/\[XIC\(Status\.State\[28\]\) OTL\(Dipped\) ,XIC\(Status\.State\[4\]\) OTU\(Dipped\) \];/.test(programBody(x, 'L2_S03_SolventGripper')), 'S03 Dipped latch is the twin form');
  log.push('untouched: ' + (names.length - ROBOTS.length) + ' programs, every module and controller tag byte-identical to the ' + BASEV + ' stamp; Dipped latch rung = the L2_S03_SolventGripper form');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...ROBOTS.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-25).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources and generators untouched'); process.exit(0); }

// generator: the same form
{
  const f = path.join(ROOT, 'scripts/lib/s6/robot.cjs');
  let s = fs.readFileSync(f, 'utf8');
  const g = (from, to, what) => { if (!count(s, from) && s.includes(to)) return; s = once(s, from, to, 'robot.cjs ' + what); };
  g("['State 4: Start of sequence with the gripper empty, wait for the index and a part in the nest', '[[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[124]) ] XIO(TubeInRobotGripper) ,XIC(Status.State[40]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],",
    "['State 4: Start of sequence, wait for the index and a part in the nest; holding a tube it re-enters by the solvent', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[40]) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],", 'state 4');
  g("['State 17: Pick finished, or initialized holding a tube with no solvent, wait for the dispenser ready', '[' + st(16) + ' ' + idle + ' ,' + resume('LT') + ' ]XIC(SS_OK)MOVE(17,Control.StateReg);'],",
    "['State 17: Pick finished, or holding a tube with no solvent, wait for the dispenser ready', '[' + st(16) + ' ' + idle + ' ,' + st(4) + ' XIC(TubeInRobotGripper) XIO(Dipped) ]XIC(SS_OK)MOVE(17,Control.StateReg);'],", 'state 17');
  g("['State 31: ' + held.wait + ', or initialized holding a solvented tube', '[' + st(28) + ' ' + idle + ' ,' + resume('GE') + ' ]XIC(SS_OK)MOVE(31,Control.StateReg);'],",
    "['State 31: ' + held.wait + ', or holding a solvented tube', '[' + st(28) + ' ' + idle + ' ,' + st(4) + ' XIC(TubeInRobotGripper) XIC(Dipped) ]XIC(SS_OK)MOVE(31,Control.StateReg);'],", 'state 31');
  g("  // initialization with a tube in the gripper resumes the sequence (Jason, 1163 0.36): get glue when it left off before the solvent, insert from state 28 on\n  const resume = (cmp) => '[' + st(3) + ' XIC(Initialized) ,' + st(124) + ' ] XIC(TubeInRobotGripper) ' + cmp + '(RestartState,28) XIC(CycleRunning) XIO(Lockout)';\n", '', 'resume helper gone');
  g("['Dispense dwell', st(25) + '[TON(DispenseDwellDelay,?,?) ,TON(DispenseLongDelay,?,?) ];'],",
    "['Dispense dwell', st(25) + '[TON(DispenseDwellDelay,?,?) ,TON(DispenseLongDelay,?,?) ];'],\n    ['Dipped: the solvent is applied (kept through every stop)', '[' + st(28) + ' OTL(Dipped) ,' + st(4) + ' OTU(Dipped) ];'], // the L2_S03_SolventGripper form: a held tube re-enters the sequence from state 4 (Jason, 1163 0.36.1)", 'Dipped rung');
  g("H.boolTag('DispenseReady'), H.boolTag('DispenseComplete'),", "H.boolTag('Dipped'), H.boolTag('DispenseReady'), H.boolTag('DispenseComplete'),", 'Dipped tag');
  must(count(s, 'RestartState,28') === 0, 'robot.cjs: no RestartState compare');
  fs.writeFileSync(f, s);
  console.log('generator ported: lib/s6/robot');
}
// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>The insert robots&rsquo; resume after initialization takes the machine&rsquo;s own form (L2_S03_SolventGripper): a <code>Dipped</code> latch set at state 28 and cleared at state 4, and the sequence re-entered from state 4 on the gripper &ndash; a tube held with no solvent &rarr; 17 (get glue), with the solvent &rarr; 31 (insert); 3 / 124 &rarr; 4 as every program. The 0.36 <code>RestartState</code> compares are gone &ndash; no program on the machine reads RestartState.</td><td>Jason, Dec 18: &ldquo;The RestartState has not been used in other programs for initialization. It is important that there is consistency between programs.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  const old126 = bk.slice(bk.indexOf('<tr><td>126</td>'), bk.indexOf('</tr>', bk.indexOf('<tr><td>126</td>')) + 5);
  must(old126.length > 20, 'ask 126 row');
  if (!old126.includes('Dipped')) { bk = bk.replace(old126, '<tr><td>126</td><td>Resume after initialization with a tube in the gripper (0.36.1): from state 4, a held tube with no solvent goes to 17 (get glue again), with the solvent (<code>Dipped</code>, set at 28) to 31 (insert). The Get Glue and Insert programs must therefore start from Home with a tube in the gripper. Say if either program start is wrong.</td><td>Jason</td></tr>'); fs.writeFileSync(backF, bk); }
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | resume on a held tube in the S03 Dipped form on the 6 InsertRobots (3 rungs + 1, 1 tag); no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', ask 126 reworded, cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base ' + BASEV);
