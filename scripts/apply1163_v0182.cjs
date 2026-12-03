#!/usr/bin/env node
'use strict';
/**
 * apply1163_v0182.cjs — 1163 v0.18.2 on Jason's 2026-12-03 return of 0.18.1 (returnIntake --apply).
 *
 *   node scripts/apply1163_v0182.cjs [--file <L5X>] [--baseline <L5X>] [--no-notes]
 *
 * Jason, 2026-12-03:
 *   "I want confirmation that all latches in any program that are based upon grippers closed / opened are coded like
 *    rungs 9 & 10 in L2_S11_MacaroniLoadPNP-R03, using the gripper opened coils in parallel."
 *   "TC_PalletPick-R20_Alarms, Alarms 7-9 must not be warnings. For states 25 and 28, there should be individual faults
 *    for each sensor condition that cannot make."
 *
 * 1. Every held-part latch unlatches on the open state OR the gripper opened bit (the L2_S11 rung 9 / 10 form):
 *    L2_S04_SpikePNP HoldingPart{Side} (55 / SpikeGripper{Side}Opened), L2_S04_SpikeEscapement PartLoaded{Side}
 *    (52, 70 or 79 / RotaryGripper{Side}Opened), L2_S06..S09 HoldingCap (31 / SoftCapGripperOpened), L2_S10 / L2_S14
 *    CoilStarted{Side} seal drops on SpikeGripper{Side}Opened. RejectPending (S04 escapement) is a blow-off memory, not
 *    a gripper latch, and stays.
 * 2. TC_PalletPick R20: 19 alarms - the two pallet waits and the parts-picked wait stay warnings; the three escapements
 *    get the lift-form device faults (extend / retract, 5 s timers AlarmTimerEscapement{Name}{Dir} - a 40-char name limit); state 25 gets one sealed fault per sensor (parts
 *    still in pallet Upstream / Downstream, process position), state 28 one per pallet seat; PNP clear is a fault.
 * Then self-gates: import simulation vs the returned stamp, shape lint on the changed programs, the regression script.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, setRungComment, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, countOf } = H;

const ROOT = path.join(__dirname, '..');
const argv = process.argv.slice(2);
const argOf = (k) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : undefined; };
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', HIST = D + '/_history', OUT = D + '/build-inputs/out';
const FILE = argOf('file') || D + '/1163_Haemonetics.L5X';
const BASELINE = argOf('baseline') || (() => {
  const s = fs.readdirSync(HIST).filter((f) => /^1163_Haemonetics_v0\.18\.1_returned_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort();
  return s.length ? HIST + '/' + s[s.length - 1] : fail('no 0.18.1 returned stamp in ' + HIST);
})();
const NOTES = !argv.includes('--no-notes');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
let x = fs.readFileSync(FILE, 'utf8');
const log = [];
const changed = [];
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); changed.push(name); };

// ═══ 1. held-part latches: open state OR gripper opened, in parallel ═════════════════════════════════════════════
const relatch = (prog, routine, edits) => {
  let b = programBody(x, prog) || fail(prog);
  const rungs = rungList(getRoutine(b, routine) || fail(prog + ' ' + routine));
  for (const e of edits) {
    const hits = rungs.map((r, i) => (rungText(r) === e.from ? i : -1)).filter((i) => i >= 0);
    must(hits.length === 1, prog + ' ' + routine + ': expected one rung "' + e.from.slice(0, 60) + '...", found ' + hits.length);
    rungs[hits[0]] = setRungText(rungs[hits[0]], e.to);
    if (e.comment) { must(/<Comment>/.test(rungs[hits[0]]), prog + ' rung has no comment to set'); rungs[hits[0]] = setRungComment(rungs[hits[0]], e.comment); }
    log.push(prog + ' ' + routine + ' rung ' + hits[0] + ': ' + e.what);
  }
  b = putRungs(b, routine, rungs);
  replaceProgram(prog, b);
};
const S = ['Upstream', 'Downstream'];

// L2_S04_SpikePNP - HoldingPart{Side}: set at 16 with the head working, cleared at 55 (open the spike grippers) or the gripper opened
relatch('L2_S04_SpikePNP', 'R03_StateLogic', S.map((s, i) => ({
  from: '[XIC(Status.State[16]) XIC(Work' + s + ') OTL(HoldingPart' + s + ') ,[XIC(Status.State[55]) ,XIC(Status.State[103]) ] OTU(HoldingPart' + s + ') ];',
  to: '[XIC(Status.State[16]) XIC(Work' + s + ') OTL(HoldingPart' + s + ') ,[XIC(Status.State[55]) ,XIC(SpikeGripper' + s + 'Opened) ] OTU(HoldingPart' + s + ') ];',
  comment: i === 0 ? 'Holding a spike from the pick until the gripper opens on the tube (kept through every stop)' : null,
  what: 'HoldingPart' + s + ' unlatch = state 55 or SpikeGripper' + s + 'Opened (103 covered by the opened bit)',
})));

// L2_S04_SpikeEscapement - PartLoaded{Side}: set on the cap check, cleared at 52 (open the rotary grippers), the side's reject open (70 / 79) or the gripper opened
{
  const b = programBody(x, 'L2_S04_SpikeEscapement') || fail('escapement');
  must(/\[XIC\(PartLoadedUpstream\) ,XIC\(RejectPendingUpstream\) \]OTE\(HeldUpstream\)/.test(b.replace(/\s+/g, ' ')), 'HeldUpstream = PartLoaded or RejectPending');
  must(/\[XIC\(HeldUpstream\) ,XIC\(HeldDownstream\) \]OTE\(AnyHeld\)/.test(b.replace(/\s+/g, ' ')), 'AnyHeld = either side held');
}
relatch('L2_S04_SpikeEscapement', 'R03_StateLogic', S.map((s, i) => {
  const rej = i === 0 ? 70 : 79, chk = i === 0 ? 22 : 40;
  return {
    from: '[XIC(Status.State[' + chk + ']) XIC(CapCheckDelay.DN) [XIC(CapPresent) ,XIC(DryRun' + s + ') ] OTL(PartLoaded' + s + ') ,[XIC(Status.State[52]) ,XIC(Status.State[' + rej + ']) ,XIC(Status.State[103]) ] OTU(PartLoaded' + s + ') ];',
    to: '[XIC(Status.State[' + chk + ']) XIC(CapCheckDelay.DN) [XIC(CapPresent) ,XIC(DryRun' + s + ') ] OTL(PartLoaded' + s + ') ,[XIC(Status.State[52]) ,XIC(Status.State[' + rej + ']) ,XIC(RotaryGripper' + s + 'Opened) ] OTU(PartLoaded' + s + ') ];',
    comment: i === 0 ? 'Good part held in each rotary gripper until it opens (kept through every stop)' : null,
    what: 'PartLoaded' + s + ' unlatch = state 52, ' + rej + ' or RotaryGripper' + s + 'Opened (103 runs only with nothing held)',
  };
}));

// L2_S06..S09 SoftCapGripper - HoldingCap: set at 16, cleared at 31 (open the gripper) or the gripper opened.
// Was 34 / 106: at 31 the held-cap close branch and the open command were both on, so the derived opened bit never came.
for (const n of [6, 7, 8, 9]) relatch('L2_S0' + n + '_SoftCapGripper', 'R03_StateLogic', [{
  from: '[XIC(Status.State[16]) OTL(HoldingCap) ,[XIC(Status.State[34]) ,XIC(Status.State[106]) ] OTU(HoldingCap) ];',
  to: '[XIC(Status.State[16]) OTL(HoldingCap) ,[XIC(Status.State[31]) ,XIC(SoftCapGripperOpened) ] OTU(HoldingCap) ];',
  what: 'HoldingCap unlatch = state 31 or SoftCapGripperOpened (was 34 / 106)',
}]);

// L2_S10 / L2_S14 coilers - CoilStarted{Side} (OTE seal): the spike gripper holds the tube; the seal also drops when the gripper opens
for (const prog of ['L2_S10_BlueTubeCoiler', 'L2_S14_ClearTubeCoiler']) relatch(prog, 'R03_StateLogic', S.map((s) => ({
  from: '[XIC(Status.State[10]) XIC(Work' + s + ') ,XIC(CoilStarted' + s + ') XIO(Status.State[46]) XIO(Status.State[103]) XIO(Status.State[127]) ]OTE(CoilStarted' + s + ');',
  to: '[XIC(Status.State[10]) XIC(Work' + s + ') ,XIC(CoilStarted' + s + ') XIO(Status.State[46]) XIO(Status.State[103]) XIO(Status.State[127]) XIO(SpikeGripper' + s + 'Opened) ]OTE(CoilStarted' + s + ');',
  what: 'CoilStarted' + s + ' seal also drops on SpikeGripper' + s + 'Opened',
})));

// L2_S11 is the reference: prove the form is there as Jason left it
{
  const b = programBody(x, 'L2_S11_MacaroniLoadPNP') || fail('S11');
  for (const s of S) must(b.replace(/\s+/g, ' ').includes('[XIC(Status.State[13]) XIC(Work' + s + ') OTL(HoldingPart' + s + ') ,[XIC(Status.State[31]) ,XIC(Gripper' + s + 'Opened) ] OTU(HoldingPart' + s + ') ]'), 'S11 HoldingPart' + s + ' reference form');
}

// ═══ 2. TC_PalletPick alarms ══════════════════════════════════════════════════════════════════════════════════════
{
  const PROG = 'TC_PalletPick';
  let b = programBody(x, PROG) || fail(PROG);
  const oldAlarm = tagXml(b, 'Alarm'), oldList = tagXml(b, 'AlarmList');
  must(oldAlarm.includes('Dimensions="10"') && oldList.includes('Dimensions="10"'), 'Alarm / AlarmList [10] as stamped');
  const PREFIX = (/\[51,'(.*?)Waiting For Pallet At Far Pick/.exec(oldAlarm) || fail('alarm prefix'))[1];
  must(PREFIX === 'L2S11 Macaroni Load: ', 'alarm prefix: ' + PREFIX);
  must(tagXml(b, 'AlarmONS') && !tagXml(b, 'AlarmTimerEscapementUpstreamExtended'), 'AlarmONS present, escapement timers absent');

  const ESC = [['PickEscapementUpstream', 'Pick Escapement Upstream'], ['PickEscapementDownstream', 'Pick Escapement Downstream'], ['PickQueueEscapement', 'Queue Escapement']];
  const A = []; // { msg, rung(i) }
  const keep = (comment) => ({ msg: comment, keep: true });
  A.push(keep('Waiting For Pallet At Far Pick'), keep('Waiting For Pallet At Near Pick'));
  A.push(keep('Waiting For Lift Upstream To Raise'), keep('Waiting For Lift Downstream To Raise'), keep('Waiting For Lift Upstream To Lower'), keep('Waiting For Lift Downstream To Lower'));
  for (const [tag, name] of ESC) for (const [verb, dir] of [['Extend', 'Extended'], ['Retract', 'Retracted']])
    A.push({ msg: 'Waiting For ' + name + ' To ' + verb, timer: 'AlarmTimer' + tag.replace(/^Pick/, '') + dir, rung: (i) => H.deviceAlarm(i, 'Lockout', 'q_' + verb + tag, tag + dir, 'AlarmTimer' + tag.replace(/^Pick/, '') + dir, 'AlarmONS.' + i) });
  A.push({ msg: 'Waiting For Parts To Be Picked', rung: (i) => H.warnAlarm(i, 'XIC(Status.State[19])XIO(PartsPicked)MOVE(60000,Control.FaultTime)XIC(Status.TimeoutFlt)', 'AlarmONS.' + i) });
  for (const s of S) A.push({ msg: 'Parts Still In Pallet ' + s, rung: (i) => H.waitAlarm(i, [25], 5000, 'XIC(PartsInPallet' + s + ') XIO(Lockout' + s + ') XIO(DryRun' + s + ') ', 'AlarmONS.' + i) });
  A.push({ msg: 'Waiting For Process Position To Clear', rung: (i) => H.waitAlarm(i, [25], 5000, 'XIC(PalletAtProcessPositionUpstream) ', 'AlarmONS.' + i) });
  for (const [s, seat] of [['Upstream', 'Far'], ['Downstream', 'Near']]) A.push({ msg: 'Waiting For Pallet To Leave ' + seat + ' Pick', rung: (i) => H.waitAlarm(i, [28], 30000, 'XIC(PickEscapementUpstreamRetracted) XIC(PickEscapementDownstreamRetracted) XIC(PalletAtPick' + s + ') ', 'AlarmONS.' + i) });
  A.push({ msg: 'Waiting For PNP Clear Of The Pick', rung: (i) => H.sealedAlarm(i, '[XIC(Status.State[13]) XIC(PickQueueEscapementExtended) ,XIC(Status.State[19]) XIC(PartsPicked) ] MOVE(30000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(PnpClear)', 'AlarmONS.' + i) });
  must(A.length === 19, 'alarm count ' + A.length);
  A.forEach((a) => must((PREFIX + a.msg).length <= 82, 'message too long: ' + a.msg));

  // tags
  b = replaceTagIn(b, 'Alarm', H.alarmArrayTag('Alarm', PREFIX, A.map((a) => a.msg), 19));
  b = replaceTagIn(b, 'AlarmList', H.stringArrayTag('AlarmList', A.map((a) => a.msg), 19));
  b = insertBefore(b, '<Tag Name="AlarmTimerPickLiftDownstreamExtended"', A.filter((a) => a.timer).map((a) => H.alarmTimerTag(a.timer)).join('\n') + '\n', 'lift timer tag');

  // R20: keep rungs 0-5 as stamped, rebuild 6-9, keep the handler and the two output rungs
  const rungs = rungList(getRoutine(b, 'R20_Alarms') || fail('R20'));
  must(rungs.length === 13, 'R20 has 13 rungs as stamped: ' + rungs.length);
  const comment = (r) => ((/<Comment>\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(r) || [])[1] || '').trim();
  A.slice(0, 6).forEach((a, i) => must(comment(rungs[i]) === a.msg && rungText(rungs[i]).includes('Alarm[' + i + '].Active'), 'rung ' + i + ' as stamped: ' + comment(rungs[i])));
  must(comment(rungs[10]) === 'Station Alarm Handler' && comment(rungs[11]) === 'Alarm/Warning Active Outputs', 'R20 tail as stamped');
  const fresh = A.map((a, i) => (a.keep ? rungs[i] : newRung(a.msg, a.rung(i))));
  b = putRungs(b, 'R20_Alarms', [...fresh, ...rungs.slice(10)]);

  // checks
  must((b.match(/OTE\(Alarm\[\d+\]\.Active\)/g) || []).length === 19, 'one OTE per alarm');
  for (let i = 0; i < 19; i++) must(countOf(b, 'OTE(Alarm[' + i + '].Active)') === 1 && countOf(b, 'ONS(AlarmONS.' + i + ')') === 1 && countOf(b, 'AlarmList[' + i + ']') === 1, 'alarm ' + i + ' wired once');
  must(!b.includes('Alarm[19]'), 'no alarm 19');
  const warnings = [...b.matchAll(/MOVE\(1,Alarm\[(\d+)\]\.Severity\)/g)].map((m) => +m[1]);
  must(warnings.join() === '0,1,12', 'warnings are 0, 1, 12 only: ' + warnings.join());
  must(countOf(b, 'XIO(FaultReset)') === 16, 'sixteen sealed faults: ' + countOf(b, 'XIO(FaultReset)'));
  for (const t of [...getRoutine(b, 'R20_Alarms').matchAll(/<Text>\s*<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((m) => m[1])) {
    let paren = 0; const legs = [];
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (ch === '(') paren++; else if (ch === ')') paren--; else if (paren) continue;
      else if (ch === '[' && !/[A-Za-z0-9_\].]/.test(t[i - 1] || '')) legs.push(1);
      else if (ch === ',' && legs.length) legs[legs.length - 1]++;
      else if (ch === ']' && legs.length && !/[A-Za-z0-9_]/.test(t[i - 1] || '')) must(legs.pop() > 1, 'single-leg branch in ' + t.slice(0, 120));
    }
  }
  replaceProgram(PROG, b);
  log.push(PROG + ' R20: 19 alarms (3 warnings, 10 device faults, 6 state faults), 6 escapement alarm timers');
}

fs.writeFileSync(FILE, x);
console.log('apply v0.18.2 on ' + FILE);
for (const l of log) console.log('  - ' + l);

// ═══ 3. gates ═════════════════════════════════════════════════════════════════════════════════════════════════════
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
fs.mkdirSync(PROGDIR, { recursive: true });
const files = [...new Set(changed)].map((p) => { const f = path.join(PROGDIR, p + '.xml'); fs.writeFileSync(f, programBody(x, p)); return f; });
const lint = run(['scripts/shapeLint.cjs', ...files]);
const lintLine = (lint.out.match(/shapeLint[^\n]*/) || [lint.out.trim().split('\n').pop()])[0];
console.log('- shape lint (' + [...new Set(changed)].join(', ') + '): ' + lintLine);
must(/ 0 finding/.test(lintLine), 'shape lint findings');
const v = run(['scripts/validate1160.cjs', FILE, '--baseline', BASELINE, '--json', OUT + '/apply_v0.18.2.validate.json']);
const verdict = (v.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
const newVs = (v.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim();
console.log('- import simulation vs ' + path.basename(BASELINE) + ': ' + verdict + (newVs ? ' - ' + newVs : ''));
must(/VERDICT: PASS/.test(verdict), 'validate1160 did not pass');
const g = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (g.code === 0 ? 'pass' : 'FAIL') + ' - ' + g.out.trim().split('\n').pop());
must(g.code === 0, 'regression failed');

// ═══ 4. cover note back matter and station notes ══════════════════════════════════════════════════════════════════
if (NOTES) {
  const backF = OUT + '/1163_CoverNote_back.html';
  let bk = fs.readFileSync(backF, 'utf8');
  if (!bk.includes('<tr><td>70</td>')) {
    must(/<\/table>\r?\n<h2>Referenced<\/h2>/.test(bk), 'asks table end');
    bk = bk.replace(/<\/table>\r?\n<h2>Referenced<\/h2>/, '<tr><td>70</td><td>TC_PalletPick fault times (Dec 3): escapement timers 5 s (the lift value); parts still in a pallet and the process position 5 s after the lifts are down; pallets leaving the seats 30 s; PNP clear 30 s (state 19 shares one timer with the 60 s parts-picked warning, the later rung wins). Adjust to the real moves.</td><td>Jason</td></tr>\n</table>\n<h2>Referenced</h2>');
    fs.writeFileSync(backF, bk);
    console.log('- ask 70 added');
  }
  const metaF = OUT + '/1163_CoverNote_meta.json';
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  const tc = meta.TC_PalletPick || fail('meta TC_PalletPick');
  tc.notes = tc.notes
    .replace(', lifts up &rarr; 19 (whatever the pallet sensors say), one lift up &rarr; 16.', ', lifts up &rarr; 19 (whatever the pallet sensors say); lifts mid-travel wait at 4.')
    .replace('Waiting for a pallet (30 s), parts picked (60 s), pallets empty / process position (30 s), pallets leaving (30 s) and PNP clear are warnings; lift faults 5 s.',
      'Waiting for a pallet (30 s) and for the parts to be picked (60 s) are warnings; everything else is a sealed fault - lift and escapement moves 5 s, parts still in a pallet and the process position 5 s, each pallet leaving its seat 30 s, PNP clear 30 s.');
  must(tc.notes.includes('lifts mid-travel wait at 4') && tc.notes.includes('everything else is a sealed fault'), 'TC_PalletPick notes updated');
  tc.extra.Ask = '61, 67, 68, 69, 70';
  fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  console.log('- TC_PalletPick cover-note notes updated');
}
console.log('done');
