#!/usr/bin/env node
'use strict';
/**
 * build1163_v0362.cjs — 1163 v0.36.2: Jason's two corrections to the 0.36.1 resume (2026-12-18, snippet of the State 17 rung):
 *   1. "a XIC \L2_S00_IndexerNoSP.q_WaitStationsComplete must be added to get out of state 4" - the state-4 resume branches of the
 *      17 and 31 transitions wait for the indexer, as 4 -> 7 does.
 *   2. "there could be a situation if initialize completes, gripper is opened, and the attempt bit is set where we get stuck in state 4"
 *      - the unfinished-nest failure was judged once at state 100 with the gripper empty; a gripper that opens during initialization left
 *      Attempt set with no result, CycleStationA false (it needs XIO(Attempt)) and the station complete never true: a deadlock with the
 *      indexer. The judgement moves to state 4, where the gripper is read: at state 4 with the gripper empty, a nest attempted and not
 *      judged is failed (self-sealing on XIO(Failure), no ONS); alarm 24 Cycle Aborted, Nest Failed reads at state 4 with it.
 *   On the 0.36.1 stamp, the six InsertRobots, 4 rungs each, no tag change.
 *   node scripts/build1163_v0362.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.36.2.L5X --version 0.36.2 --base 0.36.1
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out';
const VERSION = '0.36.2', BASEV = '0.36.1', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.36\.1_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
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
const editRung = (body, rn, fromText, toText, comment) => replaceRungs(body, rn, (rungs) => {
  let hit = 0;
  const out = rungs.map((r) => { if (rungText(r) !== fromText) return r; hit++; let e = setText(r, toText); if (comment !== undefined) e = setComment(e, comment); return e; });
  must(hit === 1, rn + ': rung found once: ' + fromText.slice(0, 70));
  return out;
});

const ROBOTS = ['L2_S06_InsertRobot', 'L2_S07_InsertRobot', 'L2_S08_InsertRobot', 'L2_S09_InsertRobot', 'L2_S12_InsertRobot', 'L2_S13_InsertRobot'];
const IDLE = 'EQ(i_RobotStatus.UserWord[0],0)XIC(i_RobotStatus.UserIn[0].0)';
const WAIT = 'XIC(\\L2_S00_IndexerNoSP.q_WaitStationsComplete)';
const N = '\\L2_Tracking.p_Data.Nest[NestNumCurrent].PartStatus.';
const S = N + 'Station[StaNum].';
const T17_OLD = '[' + st(16) + ' ' + IDLE + ' ,' + st(4) + ' XIC(TubeInRobotGripper) XIO(Dipped) ]XIC(SS_OK)MOVE(17,Control.StateReg);';
const T17_NEW = '[' + st(16) + ' ' + IDLE + ' ,' + st(4) + ' ' + WAIT + ' XIC(TubeInRobotGripper) XIO(Dipped) ]XIC(SS_OK)MOVE(17,Control.StateReg);';
const T31_OLD = '[' + st(28) + ' ' + IDLE + ' ,' + st(4) + ' XIC(TubeInRobotGripper) XIC(Dipped) ]XIC(SS_OK)MOVE(31,Control.StateReg);';
const T31_NEW = '[' + st(28) + ' ' + IDLE + ' ,' + st(4) + ' ' + WAIT + ' XIC(TubeInRobotGripper) XIC(Dipped) ]XIC(SS_OK)MOVE(31,Control.StateReg);';
const JUDGE = 'XIO(TubeInRobotGripper)XIO(SingleDisableTracking)XIC(' + S + 'Attempt)XIO(' + S + 'Success)XIO(' + S + 'Failure)XIO(' + S + 'Lockout)OTL(' + S + 'Failure)MOVE(';
function robot(p, prog) {
  p = editRung(p, 'R02_StateTransitions', T17_OLD, T17_NEW);
  p = editRung(p, 'R02_StateTransitions', T31_OLD, T31_NEW);
  const code = ((p.match(/XIC\(Status\.State\[100\]\)ONS\(ONS\.8\)XIO\(TubeInRobotGripper\)[^;]*MOVE\((\d+),/) || fail(prog + ': init failure rung'))[1]);
  const F_OLD = st(100) + 'ONS(ONS.8)' + JUDGE + code + ',' + N + 'FailureType);';
  const F_NEW = st(4) + JUDGE + code + ',' + N + 'FailureType);';
  p = editRung(p, 'R03_StateLogic', F_OLD, F_NEW, 'A nest attempted and not judged fails when the robot is at state 4 with the gripper empty');
  const A_OLD = st(100) + 'EQ(' + N + 'FailureType,' + code + ')[OTE(Alarm[24].Active) ,ONS(AlarmONS.24) MOVE(1,Alarm[24].Severity) CONCAT(g_L2StationList[StaNum],AlarmList[24],Alarm[24].Message) ];';
  p = editRung(p, 'R20_Alarms', A_OLD, A_OLD.replace(st(100), st(4)));
  return [p, code];
}
const countTags = (p) => H.countOf(p, '<Tag Name=');
for (const prog of ROBOTS) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  const [p, code] = robot(stamp, prog);
  must(count(p, WAIT) === count(stamp, WAIT) + 2, prog + ': the indexer wait read twice more');
  must(count(p, 'ONS(ONS.8)') === 0 && count(p, st(100) + 'EQ(') === 0, prog + ': nothing judged at state 100 any more');
  must(rungList(p).length === rungList(stamp).length && countTags(p) === countTags(stamp), prog + ': rung and tag counts unchanged');
  const a = rungList(stamp).map(rungText), b = rungList(p).map(rungText);
  must(a.filter((t) => !b.includes(t)).length === 4, prog + ': 4 rungs changed');
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': 17 / 31 resume waits on the indexer, unfinished nest (code ' + code + ') judged at state 4, alarm 24 at state 4 (' + rungList(p).length + ' rungs / ' + countTags(p) + ' tags)');
}
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!ROBOTS.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the six programs changed');
  log.push('untouched: ' + (names.length - ROBOTS.length) + ' programs, every module and controller tag byte-identical to the ' + BASEV + ' stamp');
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
if (DRY) { console.log('--dry: cover note sources untouched'); process.exit(0); }
// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Insert robots: the state-4 resume branches to 17 and 31 wait for the indexer (<code>q_WaitStationsComplete</code>) as 4 &rarr; 7 does; the unfinished-nest failure is judged at state 4 with the gripper empty instead of once at state 100, so a gripper that opens during initialization with the attempt bit set no longer leaves the station stuck at 4 with the indexer waiting; alarm 24 Cycle Aborted, Nest Failed reads at state 4 with it.</td><td>Jason, Dec 18: the State 17 snippet (&ldquo;a XIC q_WaitStationsComplete must be added to get out of state 4&rdquo;) and &ldquo;if initialize completes, gripper is opened, and the attempt bit is set &hellip; we get stuck in state 4&rdquo;.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  const i126 = bk.indexOf('<tr><td>126</td>');
  const old126 = bk.slice(i126, bk.indexOf('</tr>', i126) + 5);
  must(old126.length > 20, 'ask 126 row');
  if (!old126.includes('0.36.2')) { bk = bk.replace(old126, '<tr><td>126</td><td>Resume after initialization with a tube in the gripper (0.36.2): once the indexer is waiting, a held tube with no solvent goes from state 4 to 17 (get glue again), with the solvent (<code>Dipped</code>, set at 28) to 31 (insert); with the gripper empty an attempted, unjudged nest is failed at state 4. The Get Glue and Insert programs must therefore start from Home with a tube in the gripper. Say if either program start is wrong.</td><td>Jason</td></tr>'); fs.writeFileSync(backF, bk); }
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | indexer wait on the resume branches, unfinished-nest judgement moved to state 4 on the 6 InsertRobots (4 rungs each); no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', ask 126 reworded, cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base ' + BASEV);
