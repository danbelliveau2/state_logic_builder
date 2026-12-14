#!/usr/bin/env node
'use strict';
/**
 * build1163_v031.cjs — 1163 v0.31: single step (Jason, 2026-12-14: "Build with the SS bypass on every index wait, station trigger
 * logic in every dial program. Do not modify TC_ programs."), exact edits on the 0.30 stamp:
 *   A. every R02 transition that waits on the indexer takes the V5.3 template's bypass: [XIC(q_WaitStationsComplete) XIC(CycleStation) ,XIC(SS) ]
 *      - 17 rungs in 11 programs (six InsertRobots, S03 gripper, S04 PNP, S10 / S14 coilers, S11 with its six re-entry branches)
 *   B. the 23 dial programs on the local-only single-step form take the station-trigger block (the S04 PNP / InsertRobot form):
 *      SS from auto idle or local override and SingleStep / SingleCycle, the SingleCycle latch, SS_OK on SingleTrigger{side} or LocalSSONS;
 *      CycleRunning / CycleStopping carry SingleCycle; +5 rungs, +2 tags (SingleCycle, SingleDisableTracking) each.
 *      The eight S01 / S02 programs free ONS.12-15 by moving their Alarm[i] one-shots to AlarmONS.i (the sibling form; servo alarms stay on ONS).
 *   TC_ programs and both indexers untouched (template form: local-only).
 * Generators ported to the same form (lib/s6/robot, lib/s3/solventGripper, lib/s4/pnp, lib/s11/macaroniLoadPnp; the follower modules dial: true).
 *   node scripts/build1163_v031.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.31.L5X --version 0.31 --base 0.30
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml, rep1, tagXml, legs } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out';
const VERSION = '0.31', SHORT = 'Dec 14', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.30_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.30 stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const CRLF = (s) => s.replace(/\r?\n/g, '\r\n');
const count = (s, sub) => s.split(sub).length - 1;
const once = (s, from, to, what) => { must(count(s, from) === 1, what + ': expected once, got ' + count(s, from)); return s.replace(from, () => to); };
const times = (s, from, to, n, what) => { must(count(s, from) === n, what + ': expected ' + n + ', got ' + count(s, from)); return s.split(from).join(to); };

const OP = '\\L2_Tracking.p_Data.Station[StaNum].OpStatus.';
const IDX = '\\L2_S00_IndexerNoSP.';
const W = 'XIC(' + IDX + 'q_WaitStationsComplete)';
const st = (n) => 'XIC(Status.State[' + n + '])';
const WORK = '[XIC(WorkUpstream) ,XIC(WorkDownstream) ]';

// ---------- A. the SS bypass on every indexer wait ----------
const bypass = {};
for (const n of [6, 7, 8, 9, 12, 13]) bypass['L2_S' + String(n).padStart(2, '0') + '_InsertRobot'] = [[W + 'XIC(CycleStationA)XIO(TubeInRobotGripper)', '[' + W + ' XIC(CycleStationA) ,XIC(SS) ]XIO(TubeInRobotGripper)', 1]];
for (const p of ['L2_S03_SolventGripper', 'L2_S04_SpikePNP', 'L2_S11_MacaroniLoadPNP']) bypass[p] = [['XIO(Holding)' + W + WORK, 'XIO(Holding)[' + W + ' ' + WORK + ' ,XIC(SS) ]', 1]];
bypass.L2_S11_MacaroniLoadPNP.push([st(4) + ' XIC(Holding) ' + W + ' ', st(4) + ' XIC(Holding) [' + W + ' ,XIC(SS) ] ', 6]);
for (const p of ['L2_S10_BlueTubeCoiler', 'L2_S14_ClearTubeCoiler']) bypass[p] = [['[' + W + ' ,XIC(Debug.0) ]' + WORK, '[[' + W + ' ,XIC(Debug.0) ] ' + WORK + ' ,XIC(SS) ]', 1]];

// ---------- B. the station-trigger block ----------
const ss = (b) => OP + 'SingleStep' + b, sc = (b) => OP + 'SingleCycle' + b, trig = (b) => OP + 'SingleTrigger' + b;
const oldBlock = (sides) => ({
  run: '[XIC(\\Supervisor.q_CycleStartLatch) ,XIC(HMI_LocalManualOverride) ,' + sides.map((b) => 'XIC(' + ss(b) + ')').join(' ,') + ' ]OTE(CycleRunning);',
  stop: 'XIO(\\Supervisor.q_CycleStartLatch)XIO(HMI_LocalManualOverride)' + sides.map((b) => 'XIO(' + ss(b) + ')').join('') + 'OTE(CycleStopping);',
  ss: legs(sides.map((b) => 'XIC(' + ss(b) + ')')) + 'OTE(SS);',
  ok: '[XIO(SS) ,XIC(LocalSSONS) ONS(ONS.1) ]OTE(SS_OK);',
});
const newBlock = (sides) => ({ // lib/s4/common.cjs logicInputs({ dial: true, nestSides: [] })
  run: '[XIC(\\Supervisor.q_CycleStartLatch) ,XIC(HMI_LocalManualOverride) ,' + sides.map((b) => 'XIC(' + ss(b) + ') ,XIC(' + sc(b) + ')').join(' ,') + ' ]OTE(CycleRunning);',
  stop: 'XIO(\\Supervisor.q_CycleStartLatch)XIO(HMI_LocalManualOverride)' + sides.map((b) => 'XIO(' + ss(b) + ')XIO(' + sc(b) + ')').join('') + 'OTE(CycleStopping);',
  ss: '[XIC(AutoIdle) ,XIC(HMI_LocalManualOverride) ]' + legs(sides.flatMap((b) => ['XIC(' + ss(b) + ')', 'XIC(' + sc(b) + ')'])) + 'OTE(SS);',
  after: [
    'XIC(SS)' + legs(sides.map((b) => 'XIC(' + OP + 'SingleDisableTracking' + b + ')')) + 'OTE(SingleDisableTracking);',
    legs(sides.map((b) => 'XIC(' + ss(b) + ')')) + 'ONS(ONS.12)' + sides.map((b) => 'OTU(' + sc(b) + ')').join('') + ';',
    legs(sides.map((b) => 'XIC(' + sc(b) + ')')) + 'ONS(ONS.13)' + sides.map((b) => 'OTU(' + ss(b) + ')').join('') + ';',
    '[XIC(AutoIdle) ,XIC(HMI_LocalManualOverride) ]' + legs(sides.map((b) => 'XIC(' + sc(b) + ') XIC(' + trig(b) + ')')) + 'ONS(ONS.14)OTL(SingleCycle);',
    'XIC(SingleCycle)[XIO(AutoIdle) XIO(HMI_LocalManualOverride) ,' + sides.map((b) => 'XIO(' + sc(b) + ')').join(' ') + ' ,XIC(q_AlarmActive) ,XIC(Status.State[4]) ONS(ONS.15) ]OTU(SingleCycle);',
  ],
  ok: '[XIO(SS) ,[XIC(AutoIdle) ,XIC(HMI_LocalManualOverride) ] XIC(' + IDX + 'p_OnStation) [[XIC(LocalSSONS) ,' + sides.map((b) => 'XIC(' + trig(b) + ')').join(' ,') + ' ] ONS(ONS.1) ,XIC(SingleCycle) ] ]OTE(SS_OK);',
});
const FOLLOW = ['L2_S01_TubeFeedUpstream', 'L2_S01_TubeFeedDownstream', 'L2_S01_DereelerUpstream', 'L2_S01_DereelerDownstream',
  'L2_S02_TubeFeedUpstream', 'L2_S02_TubeFeedDownstream', 'L2_S02_DereelerUpstream', 'L2_S02_DereelerDownstream',
  'L2_S03_DispenserUpstream', 'L2_S03_DispenserDownstream', 'L2_S04_SpikeEscapement',
  'L2_S06_Dispenser', 'L2_S06_SoftCapGripper', 'L2_S07_Dispenser', 'L2_S07_SoftCapGripper', 'L2_S08_Dispenser', 'L2_S08_SoftCapGripper', 'L2_S09_Dispenser', 'L2_S09_SoftCapGripper',
  'L2_S12_Dispenser', 'L2_S12_YSiteGripper', 'L2_S13_Dispenser', 'L2_S13_YSiteGripper'];
const REBIT = FOLLOW.filter((p) => /^L2_S0[12]_/.test(p)); // the eight one-off S01 / S02 programs put their alarm one-shots on ONS

// every program on the local-only form is one of the 23 or a TC_ / indexer program (left as the template has them)
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  const local = names.filter((n) => /\[XIO\(SS\) ,XIC\(LocalSSONS\) ONS\(ONS\.1\) \]OTE\(SS_OK\);/.test(programBody(base, n)));
  const left = local.filter((n) => !FOLLOW.includes(n));
  must(FOLLOW.every((n) => local.includes(n)), 'every follower is on the local form in the stamp');
  must(left.every((n) => /^TC_|_IndexerNoSP$/.test(n)) && left.length === 7, 'local form left only on TC_ and the indexers: ' + left.join(','));
}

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
const newRung = (t) => CRLF(H.newRung('', t));
const addTagsBefore = (body, name, tags) => once(body, '<Tag Name="' + name + '"', tags.map((t) => CRLF(t) + '\r\n').join('') + '<Tag Name="' + name + '"', 'tag insert before ' + name);

const PROGS = [...Object.keys(bypass), ...FOLLOW];
let total = { bypass: 0, blocks: 0, rebit: 0 };
for (const prog of PROGS) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  let p = stamp;
  let changedWant = 0, added = [];
  if (bypass[prog]) for (const [from, to, n] of bypass[prog]) { p = times(p, from, to, n, prog + ' bypass'); changedWant += n; total.bypass += n; }
  if (FOLLOW.includes(prog)) {
    const ssRung = rungList(routineInner(p, 'R01_Inputs')[2]).find((r) => /OTE\(SS\);/.test(rungText(r)));
    const sides = ((ssRung ? rungText(ssRung) : '').match(/SingleStep([AB])\)/g) || []).map((s) => s.slice(-2, -1));
    must(sides.length >= 1 && sides.length <= 2, prog + ': sides ' + sides.join(''));
    const o = oldBlock(sides), nb = newBlock(sides);
    added = nb.after;
    must(CRLF(H.boolTag('SS')) === tagXml(p, 'SS'), prog + ': boolTag format matches the stamp');
    must(newRung(o.ok) === (rungList(routineInner(p, 'R01_Inputs')[2]).find((r) => rungText(r) === o.ok) || '').replace(/Number="\d+"/, 'Number="0"'), prog + ': newRung format matches the stamp');
    if (REBIT.includes(prog)) {
      must(!tagXml(p, 'AlarmONS'), prog + ': no AlarmONS yet');
      let k = 0;
      p = replaceRungs(p, 'R20_Alarms', (rungs) => rungs.map((r) => {
        const t = rungText(r);
        if (!/ONS\(ONS\.\d+\)/.test(t) || /ServoAlarm\[/.test(t)) return r;
        const idx = [...new Set([...t.matchAll(/Alarm\[(\d+)\]\.Active/g)].map((m) => m[1]))];
        must(idx.length === 1 && count(t, 'ONS(ONS.') === 1, prog + ' R20: one alarm, one one-shot per rung: ' + t.slice(0, 80));
        k++; total.rebit++;
        return setText(r, t.replace(/ONS\(ONS\.\d+\)/, 'ONS(AlarmONS.' + idx[0] + ')'));
      }));
      changedWant += k;
      p = once(p, tagXml(p, 'AlarmList') + '\r\n', tagXml(p, 'AlarmList') + '\r\n' + CRLF(H.dintTag('AlarmONS', 0)) + '\r\n', prog + ' AlarmONS tag');
    }
    const used = [...new Set([...p.matchAll(/ONS\(ONS\.(\d+)\)/g)].map((m) => +m[1]))];
    must(![12, 13, 14, 15].some((b) => used.includes(b)), prog + ': ONS.12-15 free (used ' + used.sort((a, b) => a - b).join(',') + ')');
    p = replaceRungs(p, 'R01_Inputs', (rungs) => {
      const hit = {};
      const out = rungs.flatMap((r) => {
        const t = rungText(r);
        for (const k of ['run', 'stop', 'ss', 'ok']) if (t === o[k]) { must(!hit[k], prog + ': ' + k + ' twice'); hit[k] = 1; return k === 'ss' ? [setText(r, nb.ss), ...nb.after.map(newRung)] : [setText(r, nb[k])]; }
        return [r];
      });
      must(Object.keys(hit).length === 4, prog + ': all four block rungs found (' + Object.keys(hit).join(',') + ')');
      return out;
    });
    changedWant += 4;
    p = addTagsBefore(p, 'SS', [H.boolTag('SingleCycle'), H.boolTag('SingleDisableTracking')]);
    must(rungList(p).length === rungList(stamp).length + 5, prog + ': five rungs added');
    must(H.countOf(p, '<Tag Name=') === H.countOf(stamp, '<Tag Name=') + (REBIT.includes(prog) ? 3 : 2), prog + ': tags added');
    must(/OTE\(SS_OK\);/.test(p) && count(p, 'SingleTrigger') === sides.length * 2, prog + ': station trigger read twice per side');
    total.blocks++;
  } else {
    must(rungList(p).length === rungList(stamp).length && H.countOf(p, '<Tag Name=') === H.countOf(stamp, '<Tag Name='), prog + ': rung / tag count unchanged');
  }
  // every R02 wait on the indexer now carries the bypass
  for (const r of rungList(routineInner(p, 'R02_StateTransitions')[2])) { const t = rungText(r); if (/q_WaitStationsComplete/.test(t)) must(/,XIC\(SS\) \]/.test(t), prog + ': indexer wait without bypass: ' + t.slice(0, 90)); }
  // changed rung texts, counted against the stamp's rungs (added rungs excluded)
  const a = rungList(stamp).map(rungText), b = rungList(p).map(rungText);
  const changed = a.filter((t) => !b.includes(t)).length, newOnes = b.filter((t) => !a.includes(t) && !added.includes(t)).length;
  must(changed === changedWant && newOnes === changedWant, prog + ': ' + changedWant + ' rungs changed, got ' + changed + ' / ' + newOnes);
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': ' + changedWant + ' rung' + (changedWant > 1 ? 's' : '') + ' changed' + (FOLLOW.includes(prog) ? ', 5 added, ' + (REBIT.includes(prog) ? 3 : 2) + ' tags' : '') + ' (' + rungList(p).length + ' rungs / ' + H.countOf(p, '<Tag Name=') + ' tags)');
}
must(total.bypass === 17 && total.blocks === 23, 'seventeen bypasses and twenty-three blocks, got ' + JSON.stringify(total));
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!PROGS.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the thirty-four programs changed');
  // project-wide: no dial program left on the local form but TC_ and the indexers; every local form there intact
  for (const n of names) { const body = programBody(x, n); if (/OTE\(SS_OK\);/.test(body)) must(/SingleTrigger/.test(body) === !/^TC_|_IndexerNoSP$/.test(n), 'SS_OK form wrong on ' + n); }
  log.push('untouched: ' + (names.length - PROGS.length) + ' programs (five TC_, both indexers, Supervisor, HMI, Alarms, trackers, maps, safety, production), every module and controller tag byte-identical to the 0.30 stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);
console.log('  - totals: ' + total.bypass + ' bypasses, ' + total.blocks + ' blocks, ' + total.rebit + ' alarm one-shots moved to AlarmONS');
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...PROGS.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-30).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources and generators untouched'); process.exit(0); }

// generators: the same form
{
  const g = (f, edits) => { let s = fs.readFileSync(path.join(ROOT, f), 'utf8'); for (const [from, to, what] of edits) s = once(s, from, to, f + ' ' + what); fs.writeFileSync(path.join(ROOT, f), s); };
  g('scripts/lib/s6/robot.cjs', [["st(4) + 'XIC(' + C.IDX + 'q_WaitStationsComplete)XIC(CycleStationA)XIO(TubeInRobotGripper)'", "st(4) + '[XIC(' + C.IDX + 'q_WaitStationsComplete) XIC(CycleStationA) ,XIC(SS) ]XIO(TubeInRobotGripper)'", 'state 7']]);
  const two = ["st(4) + 'XIO(Holding)XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(WorkUpstream) ,XIC(WorkDownstream) ]", "st(4) + 'XIO(Holding)[XIC(' + C.IDX + 'q_WaitStationsComplete) [XIC(WorkUpstream) ,XIC(WorkDownstream) ] ,XIC(SS) ]", 'state 7'];
  g('scripts/lib/s3/solventGripper.cjs', [two]);
  g('scripts/lib/s4/pnp.cjs', [two]);
  g('scripts/lib/s11/macaroniLoadPnp.cjs', [two, ["st(4) + ' XIC(Holding) XIC(' + C.IDX + 'q_WaitStationsComplete) ' + cond", "st(4) + ' XIC(Holding) [XIC(' + C.IDX + 'q_WaitStationsComplete) ,XIC(SS) ] ' + cond", 're-entry']]);
  const TAGS = " H.boolTag('SingleCycle'), H.boolTag('SingleDisableTracking'),";
  for (const f of ['scripts/lib/s3/dispenser.cjs', 'scripts/lib/s4/dispenser.cjs']) g(f, [['dial: false,', 'dial: true, nestSides: [],', 'dial'], ['...C.engineTags(S01, PREFIX, stateComments, alarms, []),', '...C.engineTags(S01, PREFIX, stateComments, alarms, []),' + TAGS, 'tags']]);
  for (const f of ['scripts/lib/s6/dispenser.cjs', 'scripts/lib/s6/gripper.cjs', 'scripts/lib/s12/gripper.cjs']) g(f, [['dial: false,', 'dial: true, nestSides: [],', 'dial'], ['...C.engineTags(S01, cfg.prefix, stateComments, alarms, []),', '...C.engineTags(S01, cfg.prefix, stateComments, alarms, []),' + TAGS, 'tags']]);
  g('scripts/lib/s4/escapement.cjs', [["sides: ['A', 'B'], dial: false,", "sides: ['A', 'B'], dial: true, nestSides: [],", 'dial'], ['...C.engineTags(S01, PREFIX, stateComments, alarms, servo.list),', '...C.engineTags(S01, PREFIX, stateComments, alarms, servo.list),' + TAGS, 'tags']]);
  console.log('generators ported: lib/s6/robot, lib/s3/solventGripper, lib/s4/pnp, lib/s11/macaroniLoadPnp (bypass); lib/s3|s4|s6/dispenser, lib/s6|s12/gripper, lib/s4/escapement (dial: true)');
}

// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Single step (Jason, Dec 14: station 7 could not leave state 4). <b>Every transition that waits on the indexer</b> takes the template&rsquo;s bypass <code>[XIC(q_WaitStationsComplete) XIC(CycleStation) ,XIC(SS) ]</code> &ndash; 17 rungs: the six InsertRobots, L2_S03_SolventGripper, L2_S04_SpikePNP, L2_S10 / L2_S14, L2_S11 (state 7 and its six re-entry branches). <b>Every dial program takes the station-trigger block</b> (the InsertRobot / S04 PNP form: SS from auto idle or local override and SingleStep / SingleCycle, the SingleCycle latch, SS_OK on SingleTrigger of its side or LocalSSONS; CycleRunning / CycleStopping carry SingleCycle) &ndash; 23 programs: the S01 / S02 tube feeds and dereelers, the S03 / S06&ndash;S09 / S12 / S13 dispensers, the S04 escapement, the soft cap and Y-site gripper slides; five rungs and two tags each. The eight S01 / S02 programs put their alarm one-shots on <code>AlarmONS</code> like every other station to free ONS.12&ndash;15. TC_ programs and both indexers untouched (local-only, as the template has them).</td><td>Jason, Dec 14: &ldquo;Build with the SS bypass on every index wait, station trigger logic in every dial program. Do not modify TC_ programs.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  if (!bk.includes('<tr><td>122</td>')) {
    bk = rep1(bk, 'every held-part latch in the project now unlatches on the gripper opened bit alone.</td><td>Jason &ndash; answered: yes (0.30)</td></tr>',
      'every held-part latch in the project now unlatches on the gripper opened bit alone.</td><td>Jason &ndash; answered: yes (0.30)</td></tr>\n<tr><td>122</td><td>Single step (0.31): nothing in the PLC writes <code>Station[n].OpStatus.SingleTrigger{A|B}</code> or a program&rsquo;s <code>LocalSSONS</code> &ndash; both are HMI-written, as in the template. One press of the station&rsquo;s trigger now pulses SS_OK in every program of that station (robot, dispenser, gripper slide step in handshake order, one state per press). Confirm the station faceplate writes SingleTrigger of the side; say if the five TC_ programs or the indexers should take the trigger too (left on the local form as instructed).</td><td>Jason</td></tr>', 'ask 122');
    fs.writeFileSync(backF, bk);
  }
  let m = fs.readFileSync(metaF, 'utf8');
  m = times(m, 'Lockout / DryRun / SingleStep A.', 'Lockout / DryRun / SingleStep / SingleCycle / SingleTrigger A.', 3, 'meta slides A');
  m = times(m, 'Lockout / DryRun / SingleStep B.', 'Lockout / DryRun / SingleStep / SingleCycle / SingleTrigger B.', 3, 'meta slides B');
  m = times(m, 'LockoutA / DryRunA / SingleStepA.', 'LockoutA / DryRunA / SingleStepA / SingleCycleA / SingleTriggerA.', 2, 'meta tube feeds');
  m = once(m, 'Lockout / DryRun / SingleStep A and B.', 'Lockout / DryRun / SingleStep / SingleCycle / SingleTrigger A and B.', 'meta escapement');
  JSON.parse(m);
  fs.writeFileSync(metaF, m);
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | single step: SS bypass on 17 indexer waits (11 programs), station-trigger block in 23 dial programs; no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', ask 122, meta notes (slides, tube feeds, escapement), cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.30');
