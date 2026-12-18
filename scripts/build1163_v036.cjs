#!/usr/bin/env node
'use strict';
/**
 * build1163_v036.cjs — 1163 v0.36: Jason's second L2_S07 return (2026-12-18, three program exports from the running machine) rolled out to
 * every sibling on the 0.35.1 stamp, plus his five rulings on the review of that return (2026-12-18).
 *   Phase A (the return, proved rung for rung against the exports):
 *     InsertRobot: 22 -> 25 no longer waits on DispenseReady; 25 -> 28 also on DispenseLongDelay (3 s, new TIMER) when the dispenser never
 *       reports complete; R03 runs both timers in state 25; new rung Dispenser Ready -> q_RobotControl.UserOut[0].7 (robot In 599);
 *       alarm 13 Waiting For Dispenser Ready on state 17 only, 30 s; alarm 14 Waiting For Dispense 30 s.
 *     Dispenser: SS_OK off every transition; 7 -> 10 also needs READY off (START accepted); from Auto Idle with READY off 10 s the
 *       re-entry goes to 103 (RESET) instead of 106; DispenserNotReadyDelay 10 s, AdapterMismatchDelay 20 s; alarm 1 Waiting For
 *       Dispenser Ready: states 13 / 100 at 60 s on the timeout alone, 109 at 20 s with READY off.
 *     SoftCapGripper: no logic change (live values only).
 *   Phase B (the rulings, on every robot and dispenser):
 *     1 SS_OK off every dispenser transition (phase A form on all eight).
 *     2 Robot alarm 14 Waiting For Dispense removed (state 25 leaves after 3 s): alarms 15-26 renumbered 14-25, arrays 27 -> 26.
 *     3 Robot rung "State 25" comment loses "and the dispenser ready".
 *     4 Dispenser fault Waiting For Dispenser Start (alarm 4): stuck in state 7 with READY still on for 10 s.
 *     5 Robot initialization with a tube in the gripper resumes the sequence: 3 / 124 -> 4 only with the gripper empty; with a tube
 *       held, -> 17 (get glue) when the sequence left off before the solvent (RestartState < 28), -> 31 (insert) from 28 on;
 *       the init failure of an unfinished nest fires only with the gripper empty.
 * Guard: the phase-A S07 robot and dispenser equal the returned programs in logic (rungs, comments, tags, operand comments, presets).
 *   node scripts/build1163_v036.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.36.L5X --version 0.36 --base 0.35.1
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml, tagXml, replaceTagIn, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', RET = D + '/returned';
const VERSION = '0.36', BASEV = '0.35.1', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.35\.1_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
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
const commentOf = (r) => ((r.match(/<Comment>\r\n<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '');
const newRung = (c, t) => CRLF(H.newRung(c, t));
const addTagsBefore = (body, name, tags) => once(body, '<Tag Name="' + name + '"', tags.map((t) => CRLF(t) + '\r\n').join('') + '<Tag Name="' + name + '"', 'tag insert before ' + name);
const setPre = (xml, from, to) => { let t = once(xml, '[0,' + from + ',0]', '[0,' + to + ',0]', 'PRE l5k'); return once(t, 'Name="PRE" DataType="DINT" Radix="Decimal" Value="' + from + '"', 'Name="PRE" DataType="DINT" Radix="Decimal" Value="' + to + '"', 'PRE decorated'); };
// one rung edited by text, optionally re-commented, optionally followed by new rungs
const editRung = (body, rn, fromText, toText, comment, after = []) => replaceRungs(body, rn, (rungs) => {
  let hit = 0;
  const out = rungs.flatMap((r) => { if (rungText(r) !== fromText) return [r]; hit++; let e = setText(r, toText); if (comment !== undefined) e = setComment(e, comment); return [e, ...after]; });
  must(hit === 1, rn + ': rung found once: ' + fromText.slice(0, 70));
  return out;
});
const dropRung = (body, rn, text) => replaceRungs(body, rn, (rungs) => { const out = rungs.filter((r) => rungText(r) !== text); must(out.length === rungs.length - 1, rn + ': rung dropped once: ' + text.slice(0, 70)); return out; });
// the alarm arrays rebuilt from a message list (the build's own zero-valued form); guarded against the stamp before any change
const alarmMessages = (body) => [...tagXml(body, 'AlarmList').matchAll(/<DataValueMember Name="DATA" DataType="STRING" Radix="ASCII">\r\n<!\[CDATA\[(?:'([^']*)')?\]\]>/g)].map((m) => m[1] || '');
const alarmPrefix = (body, msgs) => { const m0 = (tagXml(body, 'Alarm').match(/<!\[CDATA\[(?:'([^']*)')?\]\]>/) || [])[1] || ''; must(m0.endsWith(msgs[0]), 'Alarm[0] message ends with AlarmList[0]'); return m0.slice(0, m0.length - msgs[0].length); };
// Studio lays the L5K block out one string element per line ("'\r\n\t\t]" after every string); the stamp carries that layout since the 0.29 return
const studioL5K = (tag) => CRLF(tag).replace(/<Data Format="L5K">\r\n<!\[CDATA\[([\s\S]*?)\]\]>/, (m, d) => '<Data Format="L5K">\r\n<![CDATA[' + d.replace(/'\]/g, "'\r\n\t\t]") + ']]>');
const setAlarms = (body, msgs, what) => {
  const old = alarmMessages(body), prefix = alarmPrefix(body, old);
  must(studioL5K(H.alarmArrayTag('Alarm', prefix, old, old.length)) === tagXml(body, 'Alarm') && studioL5K(H.stringArrayTag('AlarmList', old, old.length)) === tagXml(body, 'AlarmList'), what + ': the stamp alarm arrays are the build form');
  body = replaceTagIn(body, 'Alarm', studioL5K(H.alarmArrayTag('Alarm', prefix, msgs, msgs.length)));
  return replaceTagIn(body, 'AlarmList', studioL5K(H.stringArrayTag('AlarmList', msgs, msgs.length)));
};
const renumberAlarm = (text, from, to) => text.split('Alarm[' + from + ']').join('Alarm[' + to + ']').split('AlarmList[' + from + ']').join('AlarmList[' + to + ']').split('AlarmONS.' + from + ')').join('AlarmONS.' + to + ')');

// ---------- InsertRobot ----------
const ROBOTS = ['L2_S06_InsertRobot', 'L2_S07_InsertRobot', 'L2_S08_InsertRobot', 'L2_S09_InsertRobot', 'L2_S12_InsertRobot', 'L2_S13_InsertRobot'];
const RC = 'q_RobotControl.';
const T22_OLD = st(22) + 'XIC(AtDispenser)XIC(DispenseReady)XIC(SS_OK)MOVE(25,Control.StateReg);', T22_NEW = st(22) + 'XIC(AtDispenser)XIC(SS_OK)MOVE(25,Control.StateReg);';
const T25_OLD = st(25) + 'XIC(DispenseComplete)XIC(DispenseDwellDelay.DN)XIC(SS_OK)MOVE(28,Control.StateReg);', T25_NEW = st(25) + '[XIC(DispenseComplete) XIC(DispenseDwellDelay.DN) ,XIC(DispenseLongDelay.DN) ]XIC(SS_OK)MOVE(28,Control.StateReg);';
const DWELL_OLD = st(25) + 'TON(DispenseDwellDelay,?,?);', DWELL_NEW = st(25) + '[TON(DispenseDwellDelay,?,?) ,TON(DispenseLongDelay,?,?) ];';
const STOP_RUNG = 'XIC(OverForce)OTE(' + RC + 'UserOut[0].6);', READY_RUNG = 'XIC(DispenseReady)OTE(' + RC + 'UserOut[0].7);';
const A13_OLD = '[[' + st(17) + ' ,' + st(22) + ' ] MOVE(10000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(DispenseReady) ,XIC(Alarm[13].Active)', A13_NEW = '[' + st(17) + ' MOVE(30000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(DispenseReady) ,XIC(Alarm[13].Active)';
const A14_OLD = '[' + st(25) + ' MOVE(10000,Control.FaultTime) XIC(Status.TimeoutFlt) ,XIC(Alarm[14].Active)', A14_NEW = '[' + st(25) + ' MOVE(30000,Control.FaultTime) XIC(Status.TimeoutFlt) ,XIC(Alarm[14].Active)';
const A14_RUNG = A14_NEW + ' XIO(FaultReset) ][OTE(Alarm[14].Active) ,ONS(AlarmONS.14) CONCAT(g_L2StationList[StaNum],AlarmList[14],Alarm[14].Message) ];';
const COMMENT6 = '<Comment Operand=".USEROUT[0].6">\r\n<![CDATA[Insert Stop, Over Force (In 598)]]>\r\n</Comment>\r\n';
function robotReturn(p) {
  p = editRung(p, 'R02_StateTransitions', T22_OLD, T22_NEW);
  p = editRung(p, 'R02_StateTransitions', T25_OLD, T25_NEW);
  p = editRung(p, 'R03_StateLogic', DWELL_OLD, DWELL_NEW, undefined);
  p = editRung(p, 'R03_StateLogic', STOP_RUNG, STOP_RUNG, undefined, [newRung('Dispenser Ready', READY_RUNG)]);
  p = once(p, A13_OLD, A13_NEW, 'alarm 13');
  p = once(p, A14_OLD, A14_NEW, 'alarm 14');
  p = replaceTagIn(p, 'q_RobotControl', once(tagXml(p, 'q_RobotControl'), COMMENT6, COMMENT6 + '<Comment Operand=".USEROUT[0].7">\r\n<![CDATA[Dispenser Ready (In 599)]]>\r\n</Comment>\r\n', 'UserOut[0].7 comment'));
  p = addTagsBefore(p, 'DispenseReady', [H.timerTag('DispenseLongDelay', 3000, 'Wait At Dispenser Too Long Delay')]);
  return p;
}
// rulings 2, 3, 5
const IDLE = 'EQ(i_RobotStatus.UserWord[0],0)XIC(i_RobotStatus.UserIn[0].0)';
const T4_OLD = '[' + st(3) + ' XIC(Initialized) ,' + st(40) + ' ,' + st(124) + ' ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);';
const T4_NEW = '[[' + st(3) + ' XIC(Initialized) ,' + st(124) + ' ] XIO(TubeInRobotGripper) ,' + st(40) + ' ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);';
const RESUME = (cmp) => '[' + st(3) + ' XIC(Initialized) ,' + st(124) + ' ] XIC(TubeInRobotGripper) ' + cmp + '(RestartState,28) XIC(CycleRunning) XIO(Lockout)';
const T17_OLD = st(16) + IDLE + 'XIC(SS_OK)MOVE(17,Control.StateReg);', T17_NEW = '[' + st(16) + ' ' + IDLE + ' ,' + RESUME('LT') + ' ]XIC(SS_OK)MOVE(17,Control.StateReg);';
const T31_OLD = st(28) + IDLE + 'XIC(SS_OK)MOVE(31,Control.StateReg);', T31_NEW = '[' + st(28) + ' ' + IDLE + ' ,' + RESUME('GE') + ' ]XIC(SS_OK)MOVE(31,Control.StateReg);';
const INITFAIL_OLD = st(100) + 'ONS(ONS.8)XIO(SingleDisableTracking)XIC(', INITFAIL_NEW = st(100) + 'ONS(ONS.8)XIO(TubeInRobotGripper)XIO(SingleDisableTracking)XIC(';
function robotRulings(p) {
  p = editRung(p, 'R02_StateTransitions', T22_NEW, T22_NEW, 'State 25: Tube in the bushing, dispense');
  p = editRung(p, 'R02_StateTransitions', T4_OLD, T4_NEW, 'State 4: Start of sequence with the gripper empty, wait for the index and a part in the nest');
  p = editRung(p, 'R02_StateTransitions', T17_OLD, T17_NEW, 'State 17: Pick finished, or initialized holding a tube with no solvent, wait for the dispenser ready');
  p = editRung(p, 'R02_StateTransitions', T31_OLD, T31_NEW, 'State 31: Tube out of the dispenser, or initialized holding a solvented tube, wait for the soft cap in the funnel gripper');
  p = once(p, INITFAIL_OLD, INITFAIL_NEW, 'init failure');
  p = once(p, 'A cycle left unfinished fails its nest at initialization', 'A cycle left unfinished with the gripper empty fails its nest at initialization', 'init failure comment');
  // alarm 14 out, 15-26 down one
  p = dropRung(p, 'R20_Alarms', A14_RUNG);
  p = replaceRungs(p, 'R20_Alarms', (rungs) => rungs.map((r) => { let t = rungText(r); for (let i = 15; i <= 26; i++) t = renumberAlarm(t, i, i - 1); return t === rungText(r) ? r : setText(r, t); }));
  const msgs = alarmMessages(p); must(msgs.length === 27 && msgs[14] === 'Waiting For Dispense', 'alarm 14 is Waiting For Dispense');
  p = setAlarms(p, [...msgs.slice(0, 14), ...msgs.slice(15)], 'robot');
  return p;
}

// ---------- Dispenser ----------
const DISPS = ['L2_S03_DispenserUpstream', 'L2_S03_DispenserDownstream', 'L2_S06_Dispenser', 'L2_S07_Dispenser', 'L2_S08_Dispenser', 'L2_S09_Dispenser', 'L2_S12_Dispenser', 'L2_S13_Dispenser'];
const D7_OLD = st(4) + 'XIC(DispenseRequest)XIC(i_DispenserReady)XIC(SS_OK)MOVE(7,Control.StateReg);', D7_NEW = st(4) + 'XIC(DispenseRequest)XIC(i_DispenserReady)MOVE(7,Control.StateReg);';
const D10_OLD = st(7) + 'XIC(StartMinDelay.DN)XIC(SS_OK)MOVE(10,Control.StateReg);', D10_NEW = st(7) + 'XIC(StartMinDelay.DN)XIO(i_DispenserReady)MOVE(10,Control.StateReg);';
const D13_OLD = st(10) + 'XIC(TubeOut)XIC(SS_OK)MOVE(13,Control.StateReg);', D13_NEW = st(10) + 'XIC(TubeOut)MOVE(13,Control.StateReg);';
const D100_OLD = 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);', D100_NEW = 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)MOVE(100,Control.StateReg);';
const NOTREADY = st(4) + ' XIO(i_DispenserReady) TON(DispenserNotReadyDelay,?,?) XIC(DispenserNotReadyDelay.DN)';
const D103_OLD = st(100) + 'XIC(i_DispenserAlarmOK)XIC(SS_OK)MOVE(103,Control.StateReg);', D103_NEW = '[' + st(100) + ' ,' + NOTREADY + ' ]XIC(i_DispenserAlarmOK)MOVE(103,Control.StateReg);';
const D106_OLD = '[' + st(103) + ' XIC(ResetPulseDelay.DN) ,' + NOTREADY + ' ]XIC(SS_OK)MOVE(106,Control.StateReg);', D106_NEW = st(103) + 'XIC(ResetPulseDelay.DN)MOVE(106,Control.StateReg);';
const D109_OLD = st(106) + 'XIC(StartPulseDelay.DN)XIC(SS_OK)MOVE(109,Control.StateReg);', D109_NEW = st(106) + 'XIC(StartPulseDelay.DN)MOVE(109,Control.StateReg);';
const DA1_OLD = '[[' + st(13) + ' ,' + st(100) + ' ,' + st(109) + ' ] MOVE(10000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(i_DispenserReady) ,XIC(Alarm[1].Active)';
const DA1_NEW = '[[[' + st(13) + ' ,' + st(100) + ' ] MOVE(60000,Control.FaultTime) ,' + st(109) + ' MOVE(20000,Control.FaultTime) XIO(i_DispenserReady) ] XIC(Status.TimeoutFlt) ,XIC(Alarm[1].Active)';
function dispenserReturn(p) {
  for (const [a, b] of [[D7_OLD, D7_NEW], [D10_OLD, D10_NEW], [D13_OLD, D13_NEW], [D100_OLD, D100_NEW], [D103_OLD, D103_NEW], [D106_OLD, D106_NEW], [D109_OLD, D109_NEW]]) p = editRung(p, 'R02_StateTransitions', a, b);
  p = once(p, DA1_OLD, DA1_NEW, 'alarm 1');
  p = replaceTagIn(p, 'DispenserNotReadyDelay', setPre(tagXml(p, 'DispenserNotReadyDelay'), 8000, 10000));
  p = replaceTagIn(p, 'AdapterMismatchDelay', setPre(tagXml(p, 'AdapterMismatchDelay'), 10000, 20000));
  return p;
}
// ruling 4: stuck in state 7 (START raised, READY never drops)
const DA4 = (side) => 'Waiting For Dispenser ' + (side ? side + ' ' : '') + 'Start';
function dispenserRulings(p, side) {
  const msgs = alarmMessages(p); must(msgs.length === 4 && /Adapter Mismatch$/.test(msgs[3]), 'dispenser alarms 0-3');
  const a4 = H.waitAlarm(4, [7], 10000, 'XIC(i_DispenserReady) ', 'AlarmONS.4');
  p = replaceRungs(p, 'R20_Alarms', (rungs) => rungs.flatMap((r) => /^\[\[XIC\(Status\.State\[4\]\) XIO\(AdapterAtPosition\)/.test(rungText(r)) ? [r, newRung(DA4(side), a4)] : [r]));
  must(count(p, a4) === 1, 'alarm 4 rung once');
  return setAlarms(p, [...msgs, DA4(side)], 'dispenser');
}

// ---------- the logic signature: what a returned program and a built one must share ----------
const LIVE = ['Force', 'EngagedForce', 'MaxForce', 'InsertReachedForce', 'p_CycleTime'];
function sig(prog) {
  const out = [];
  for (const m of prog.matchAll(/<Routine\b[^>]*\bName="([^"]+)"[\s\S]*?<\/Routine>/g)) {
    out.push('ROUTINE ' + m[1]);
    for (const r of rungList(m[0])) out.push('  ' + JSON.stringify([((r.match(/<Comment>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '').replace(/\r\n/g, '\n').trim(), rungText(r).replace(/\s+/g, '')]));
  }
  const sec = (prog.match(/<Tags>([\s\S]*?)<\/Tags>/) || [])[1] || '';
  const tags = [...sec.matchAll(/<Tag\b[^>]*\bName="([^"]+)"[^>]*?(?:\/>|>[\s\S]*?<\/Tag>)/g)].sort((a, b) => a[1].toLowerCase() < b[1].toLowerCase() ? -1 : 1);
  for (const t of tags) {
    const xml = t[0], name = t[1], head = (xml.match(/<Tag\b[^>]*>/) || [''])[0].replace(/\s+/g, ' ');
    const desc = ((xml.match(/<Description>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '').trim();
    const cm = [...xml.matchAll(/<Comment Operand="([^"]+)">\s*<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((c) => c[1] + '=' + c[2].trim());
    const pre = /DataType="TIMER"/.test(head) ? ' PRE=' + (xml.match(/Name="PRE"[^>]*Value="(\d+)"/) || [])[1] : '';
    const val = /DataType="REAL"/.test(head) && !LIVE.includes(name) ? ' =' + ((xml.match(/<DataValue [^>]*Value="([^"]*)"/) || [])[1] || '') : '';
    out.push('TAG ' + head + ' desc=' + desc + ' ' + cm.join('|') + pre + val);
  }
  return out;
}
const returnedTarget = (file) => (fs.readFileSync(RET + '/' + file, 'utf8').match(/<Program Use="Target"[\s\S]*?<\/Program>/) || [null])[0] || fail('target in ' + file);
const sameLogic = (built, returned, what) => {
  const a = sig(built), b = sig(returned);
  for (let i = 0; i < Math.max(a.length, b.length); i++) must(a[i] === b[i], what + ': differs at line ' + i + '\n  built:    ' + a[i] + '\n  returned: ' + b[i]);
};

// ---------- build ----------
const PROGS = [...ROBOTS, ...DISPS];
const countTags = (p) => H.countOf(p, '<Tag Name=');
for (const prog of PROGS) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  let p = stamp, dr, dt, changedWant, note;
  if (ROBOTS.includes(prog)) {
    p = robotReturn(p);
    if (prog === 'L2_S07_InsertRobot') { sameLogic(p, returnedTarget('L2_S07_InsertRobot.L5X'), 'L2_S07_InsertRobot (phase A) vs returned'); log.push('guard: the phase-A L2_S07_InsertRobot equals the returned program in every rung, comment, tag, operand comment and preset (live values excepted)'); }
    p = robotRulings(p);
    dr = 0; dt = 1; changedWant = 5 + 4 + 12 + 1; // return 5 + the rulings (4, 17, 31, init failure) + 12 renumbered alarms + ConsecFails clear
    must(count(p, 'Alarm[26]') === 0 && count(p, 'AlarmONS.26') === 0 && count(p, 'Waiting For Dispense\'') === 0, prog + ': alarm 26 and Waiting For Dispense gone');
    must(count(p, 'Dimensions="26"') === count(stamp, 'Dimensions="26"') + 4 && count(p, 'Dimensions="27"') === count(stamp, 'Dimensions="27"') - 4, prog + ': alarm arrays 27 -> 26');
    must(count(p, 'TubeInRobotGripper') === count(stamp, 'TubeInRobotGripper') + 4, prog + ': the gripper read four more times (4, 17, 31, init failure)');
    note = '5 return rungs, resume on a held tube (3 rungs), init failure gated, alarm 14 out (12 renumbered), +1 rung Dispenser Ready, -1 rung alarm, +1 tag';
  } else {
    p = dispenserReturn(p);
    if (prog === 'L2_S07_Dispenser') { sameLogic(p, returnedTarget('L2_S07_Dispenser.L5X'), 'L2_S07_Dispenser (phase A) vs returned'); log.push('guard: the phase-A L2_S07_Dispenser equals the returned program the same way'); }
    p = dispenserRulings(p, /Upstream|Downstream/.test(prog) ? prog.replace(/.*Dispenser/, '') : '');
    dr = 1; dt = 0; changedWant = 8;
    must(!/XIC\(SS_OK\)/.test(p), prog + ': no SS_OK read');
    must(count(p, 'Dimensions="5"') === count(stamp, 'Dimensions="5"') + 4 && count(p, 'Dimensions="4"') === count(stamp, 'Dimensions="4"') - 4, prog + ': alarm arrays 4 -> 5');
    note = '7 transitions without SS_OK, 7 -> 10 on READY off, idle re-entry to 103, alarm 1 60 / 20 s, presets 10 / 20 s, +1 rung alarm 4 Waiting For Dispenser Start';
  }
  must(rungList(p).length === rungList(stamp).length + dr, prog + ': rung count ' + (dr >= 0 ? '+' : '') + dr);
  must(countTags(p) === countTags(stamp) + dt, prog + ': tag count +' + dt);
  const a = rungList(stamp).map(rungText), b = rungList(p).map(rungText);
  const changed = a.filter((t) => !b.includes(t)).length;
  must(changed === changedWant, prog + ': ' + changedWant + ' stamp rungs changed or gone, got ' + changed);
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': ' + note + ' (' + rungList(p).length + ' rungs / ' + countTags(p) + ' tags)');
}
sameLogic(programBody(x, 'L2_S07_SoftCapGripper'), returnedTarget('L2_S07_SoftCapGripper.L5X'), 'L2_S07_SoftCapGripper (unchanged) vs returned');
log.push('guard: the stamped L2_S07_SoftCapGripper already equals the returned program; untouched');
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!PROGS.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the fourteen programs changed');
  log.push('untouched: ' + (names.length - PROGS.length) + ' programs, every module and controller tag byte-identical to the ' + BASEV + ' stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...PROGS.map((p) => path.join(PROGDIR, p + '.xml'))]);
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

// generators: the same form
{
  const g = (f, edits) => { let s = fs.readFileSync(path.join(ROOT, f), 'utf8'); for (const [from, to, what] of edits) { if (!count(s, from) && (to === '' || s.includes(to))) continue; s = once(s, from, to, f + ' ' + what); } fs.writeFileSync(path.join(ROOT, f), s); };
  g('scripts/lib/s6/robot.cjs', [
    ["H.boolTag('DispenseReady'), H.boolTag('DispenseComplete'), H.timerTag('DispenseDwellDelay', 700, 'Dwell In The Dispenser'),", "H.boolTag('DispenseReady'), H.boolTag('DispenseComplete'), H.timerTag('DispenseDwellDelay', 700, 'Dwell In The Dispenser'), H.timerTag('DispenseLongDelay', 3000, 'Wait At Dispenser Too Long Delay'),", 'long delay tag'],
    ["['State 4: Start of sequence, wait for the index and a part in the nest', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[40]) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],", "['State 4: Start of sequence with the gripper empty, wait for the index and a part in the nest', '[[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[124]) ] XIO(TubeInRobotGripper) ,XIC(Status.State[40]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],", 'state 4'],
    ["['State 17: Wait For Dispenser Ready', st(16) + idle + 'XIC(SS_OK)MOVE(17,Control.StateReg);'],", "['State 17: Pick finished, or initialized holding a tube with no solvent, wait for the dispenser ready', '[' + st(16) + ' ' + idle + ' ,' + resume('LT') + ' ]XIC(SS_OK)MOVE(17,Control.StateReg);'],", 'state 17'],
    ["['State 25: Tube in the bushing and the dispenser ready, dispense', st(22) + 'XIC(AtDispenser)XIC(DispenseReady)XIC(SS_OK)MOVE(25,Control.StateReg);'],", "['State 25: Tube in the bushing, dispense', st(22) + 'XIC(AtDispenser)XIC(SS_OK)MOVE(25,Control.StateReg);'],", 'state 25'],
    ["st(25) + 'XIC(DispenseComplete)XIC(DispenseDwellDelay.DN)XIC(SS_OK)MOVE(28,Control.StateReg);'],", "st(25) + '[XIC(DispenseComplete) XIC(DispenseDwellDelay.DN) ,XIC(DispenseLongDelay.DN) ]XIC(SS_OK)MOVE(28,Control.StateReg);'],", 'state 28'],
    ["['State 31: ' + held.wait, st(28) + idle + 'XIC(SS_OK)MOVE(31,Control.StateReg);'],", "['State 31: ' + held.wait + ', or initialized holding a solvented tube', '[' + st(28) + ' ' + idle + ' ,' + resume('GE') + ' ]XIC(SS_OK)MOVE(31,Control.StateReg);'],", 'state 31'],
    ["  const idle = 'EQ(' + ECHO + ',0)XIC(' + DONE + ')';", "  const idle = 'EQ(' + ECHO + ',0)XIC(' + DONE + ')';\n  // initialization with a tube in the gripper resumes the sequence (Jason, 1163 0.36): get glue when it left off before the solvent, insert from state 28 on\n  const resume = (cmp) => '[' + st(3) + ' XIC(Initialized) ,' + st(124) + ' ] XIC(TubeInRobotGripper) ' + cmp + '(RestartState,28) XIC(CycleRunning) XIO(Lockout)';", 'resume helper'],
    ["['A cycle left unfinished fails its nest at initialization', 'XIC(Status.State[100])ONS(ONS.8)XIO(SingleDisableTracking)XIC(", "['A cycle left unfinished with the gripper empty fails its nest at initialization', 'XIC(Status.State[100])ONS(ONS.8)XIO(TubeInRobotGripper)XIO(SingleDisableTracking)XIC(", 'init failure'],
    ["['Dispense dwell', st(25) + 'TON(DispenseDwellDelay,?,?);'],", "['Dispense dwell', st(25) + '[TON(DispenseDwellDelay,?,?) ,TON(DispenseLongDelay,?,?) ];'],", 'dwell'],
    ["['Insert Stop To Robot: over force', 'XIC(OverForce)OTE(' + Q + 'UserOut[0].6);'],", "['Insert Stop To Robot: over force', 'XIC(OverForce)OTE(' + Q + 'UserOut[0].6);'],\n    ['Dispenser Ready', 'XIC(DispenseReady)OTE(' + Q + 'UserOut[0].7);'],", 'ready to robot'],
    ["waitAlarm(13, [17, 22], 10000, 'XIO(DispenseReady) ', A + 13)", "waitAlarm(13, [17], 30000, 'XIO(DispenseReady) ', A + 13)", 'alarm 13'],
    ["    [alarms[14], waitAlarm(14, [25], 10000, '', A + 14)],\n", '', 'alarm 14 rung'],
    ["    [alarms[15], waitAlarm(15, [28], 10000, '', A + 15)],\n    [alarms[16], waitAlarm(16, [31], 10000, '', A + 16)],\n    [alarms[17], waitAlarm(17, [34], 1000, '', A + 17)],\n    [alarms[18], waitAlarm(18, [37], 15000, '', A + 18)],\n    [alarms[19], waitAlarm(19, [100], 5000, '', A + 19)],\n    [alarms[20], H.deviceAlarm(20, 'Lockout', 'q_ExtendTubeNestOpener', 'TubeNestOpenerExtended', 'AlarmTimerTubeNestOpenerExtended', A + 20)],\n    [alarms[21], H.deviceAlarm(21, 'Lockout', 'q_RetractTubeNestOpener', 'TubeNestOpenerRetracted', 'AlarmTimerTubeNestOpenerRetracted', A + 21)],\n    [alarms[22], sealedAlarm(22, st(40) + 'XIO(DryRun)EQ(' + FT + ',' + code(1) + ')', A + 22)],\n    [alarms[23], failWarn(23, 2)],\n    [alarms[24], failWarn(24, 3)],\n    [alarms[25], warnAlarm(25, st(100) + 'EQ(' + FT + ',' + code(4) + ')', A + 25)],\n    [alarms[26], sealedAlarm(26, 'GT(ConsecFails.Count,ConsecFails.Setpoint)', A + 26)],\n    ['', 'XIC(Alarm[26].Active)MOVE(0,ConsecFails.Count);'],",
      "    [alarms[14], waitAlarm(14, [28], 10000, '', A + 14)],\n    [alarms[15], waitAlarm(15, [31], 10000, '', A + 15)],\n    [alarms[16], waitAlarm(16, [34], 1000, '', A + 16)],\n    [alarms[17], waitAlarm(17, [37], 15000, '', A + 17)],\n    [alarms[18], waitAlarm(18, [100], 5000, '', A + 18)],\n    [alarms[19], H.deviceAlarm(19, 'Lockout', 'q_ExtendTubeNestOpener', 'TubeNestOpenerExtended', 'AlarmTimerTubeNestOpenerExtended', A + 19)],\n    [alarms[20], H.deviceAlarm(20, 'Lockout', 'q_RetractTubeNestOpener', 'TubeNestOpenerRetracted', 'AlarmTimerTubeNestOpenerRetracted', A + 20)],\n    [alarms[21], sealedAlarm(21, st(40) + 'XIO(DryRun)EQ(' + FT + ',' + code(1) + ')', A + 21)],\n    [alarms[22], failWarn(22, 2)],\n    [alarms[23], failWarn(23, 3)],\n    [alarms[24], warnAlarm(24, st(100) + 'EQ(' + FT + ',' + code(4) + ')', A + 24)],\n    [alarms[25], sealedAlarm(25, 'GT(ConsecFails.Count,ConsecFails.Setpoint)', A + 25)],\n    ['', 'XIC(Alarm[25].Active)MOVE(0,ConsecFails.Count);'],", 'alarms 15-26 down one'],
  ]);
  // the alarm name list: 'Waiting For Dispense' out
  let rs = fs.readFileSync(path.join(ROOT, 'scripts/lib/s6/robot.cjs'), 'utf8');
  if (count(rs, "'Waiting For Dispense',") === 1) { rs = once(rs, "'Waiting For Dispenser Ready', 'Waiting For Dispense',", "'Waiting For Dispenser Ready',", 'robot alarm names'); fs.writeFileSync(path.join(ROOT, 'scripts/lib/s6/robot.cjs'), rs); }
  must(count(rs, 'Waiting For Dispense\'') === 0, 'robot generator: Waiting For Dispense gone');
  // operand comment for UserOut[0].7
  if (count(rs, "Dispenser Ready (In 599)") === 0) { rs = once(rs, "'.USEROUT[0].6': 'Insert Stop, Over Force (In 598)' }", "'.USEROUT[0].6': 'Insert Stop, Over Force (In 598)', '.USEROUT[0].7': 'Dispenser Ready (In 599)' }", 'UserOut[0].7 comment'); fs.writeFileSync(path.join(ROOT, 'scripts/lib/s6/robot.cjs'), rs); }
  const dispEdits = (side) => [
    ["H.timerTag('AdapterMismatchDelay', 10000, ''), H.timerTag('DispenserNotReadyDelay', 8000, ''), H.timerTag('AdapterMismatchDelay', 10000, ''), H.timerTag('DispenserNotReadyDelay', 8000, ''),", "H.timerTag('AdapterMismatchDelay', 20000, ''), H.timerTag('DispenserNotReadyDelay', 10000, ''),", 'timers (duplicate pair of 0.33 gone)'],
    ["XIC(DispenseRequest)XIC(i_DispenserReady)XIC(SS_OK)MOVE(7,Control.StateReg);'],", "XIC(DispenseRequest)XIC(i_DispenserReady)MOVE(7,Control.StateReg);'],", '4 -> 7'],
    ["st(7) + 'XIC(StartMinDelay.DN)XIC(SS_OK)MOVE(10,Control.StateReg);'],", "st(7) + 'XIC(StartMinDelay.DN)XIO(i_DispenserReady)MOVE(10,Control.StateReg);'],", '7 -> 10'],
    ["st(10) + 'XIC(TubeOut)XIC(SS_OK)MOVE(13,Control.StateReg);'],", "st(10) + 'XIC(TubeOut)MOVE(13,Control.StateReg);'],", '10 -> 13'],
    ["'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],", "'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)MOVE(100,Control.StateReg);'],", '2 -> 100'],
    ["st(100) + 'XIC(i_DispenserAlarmOK)XIC(SS_OK)MOVE(103,Control.StateReg);'],", "'[' + st(100) + ' ,' + st(4) + ' XIO(i_DispenserReady) TON(DispenserNotReadyDelay,?,?) XIC(DispenserNotReadyDelay.DN) ]XIC(i_DispenserAlarmOK)MOVE(103,Control.StateReg);'],", '100 -> 103'],
    ["'[' + st(103) + ' XIC(ResetPulseDelay.DN) ,' + st(4) + ' XIO(i_DispenserReady) TON(DispenserNotReadyDelay,?,?) XIC(DispenserNotReadyDelay.DN) ]XIC(SS_OK)MOVE(106,Control.StateReg);'],", "st(103) + 'XIC(ResetPulseDelay.DN)MOVE(106,Control.StateReg);'],", '103 -> 106'],
    ["st(106) + 'XIC(StartPulseDelay.DN)XIC(SS_OK)MOVE(109,Control.StateReg);'],", "st(106) + 'XIC(StartPulseDelay.DN)MOVE(109,Control.StateReg);'],", '106 -> 109'],
    ["waitAlarm(1, [13, 100, 109], 10000, 'XIO(i_DispenserReady) ', A + 1)", "sealedAlarm(1, '[[' + st(13) + ' ,' + st(100) + ' ] MOVE(60000,Control.FaultTime) ,' + st(109) + ' MOVE(20000,Control.FaultTime) XIO(i_DispenserReady) ] XIC(Status.TimeoutFlt)', A + 1)", 'alarm 1'],
    ["sealedAlarm(3, '[' + st(4) + ' XIO(AdapterAtPosition) TON(AdapterMismatchDelay,?,?) XIC(AdapterMismatchDelay.DN) ,' + st(109) + ' XIC(Status.TimeoutFlt) XIO(AdapterAtPosition) ]', A + 3)],", "sealedAlarm(3, '[' + st(4) + ' XIO(AdapterAtPosition) TON(AdapterMismatchDelay,?,?) XIC(AdapterMismatchDelay.DN) ,' + st(109) + ' XIC(Status.TimeoutFlt) XIO(AdapterAtPosition) ]', A + 3)],\n    [alarms[4], waitAlarm(4, [7], 10000, 'XIC(i_DispenserReady) ', A + 4)],", 'alarm 4'],
    side ? ["'Dispenser ' + side + ' Adapter Mismatch'];", "'Dispenser ' + side + ' Adapter Mismatch', 'Waiting For Dispenser ' + side + ' Start'];", 'alarm names'] : ["'Dispenser Adapter Mismatch'];", "'Dispenser Adapter Mismatch', 'Waiting For Dispenser Start'];", 'alarm names'],
  ];
  g('scripts/lib/s6/dispenser.cjs', dispEdits(false));
  g('scripts/lib/s3/dispenser.cjs', dispEdits(true));
  console.log('generators ported: lib/s6/robot, lib/s6/dispenser, lib/s3/dispenser');
}

// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Jason&rsquo;s second L2_S07 return (Dec 18, three program exports from the running machine) on every sibling, with his five rulings on the review. <b>InsertRobot</b> S06&ndash;S09, S12, S13: the robot no longer re-checks the dispenser READY at the bushing (READY goes to the robot on In 599, <code>UserOut[0].7</code>); a dispense that never reports complete is left after 3 s (<code>DispenseLongDelay</code>) and the cycle goes on; alarm Waiting For Dispenser Ready on state 17 only, 30 s; alarm Waiting For Dispense removed (alarms 15&ndash;26 renumbered 14&ndash;25); initialization with a tube in the gripper resumes the sequence &ndash; gripper empty &rarr; state 4, tube held &rarr; state 17 (get glue) when the fault came before the solvent, state 31 (insert) from state 28 on; the init failure of an unfinished nest fires only with the gripper empty. <b>Dispenser</b> S03 Upstream / Downstream, S06&ndash;S09, S12, S13: no single step &ndash; SS_OK off every transition (the dispenser follows the robot&rsquo;s request); START is held until READY drops; from Auto Idle with READY off 10 s the re-entry goes RESET (103) then START (106); adapter mismatch 20 s; Waiting For Dispenser Ready 60 s in states 13 / 100 and 20 s in 109; new fault Waiting For Dispenser Start when READY stays on 10 s in state 7. <b>SoftCapGripper</b>: unchanged (the export carried live values only). The phase-A S07 programs equal the returned ones rung for rung.</td><td>Jason, Dec 18: the three L2_S07 programs returned from the running machine; his rulings on the review the same morning.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  if (!bk.includes('<tr><td>126</td>')) {
    const i125 = bk.indexOf('<tr><td>125</td>'); must(i125 > 0, 'ask 125 row');
    const anchor = i125 + bk.slice(i125).indexOf('</tr>') + 5;
    bk = bk.slice(0, anchor) + '\n<tr><td>126</td><td>Resume after initialization with a tube in the gripper (0.36): the split is <code>RestartState</code> &lt; 28 &rarr; state 17 (get glue again, the solvent is not on the tube), &ge; 28 &rarr; state 31 (insert). The Get Glue and Insert programs must therefore start from Home with a tube in the gripper. A tube held with no fault on record (RestartState 0) gets the glue. Say if the split point or either program start is wrong.</td><td>Jason</td></tr>\n<tr><td>127</td><td>Waiting For Dispenser Start (0.36, dispenser alarm 4) faults when READY is still on 10 s after START is raised in state 7. Fault time to confirm.</td><td>Jason</td></tr>' + bk.slice(anchor);
    fs.writeFileSync(backF, bk);
  }
  let m = fs.readFileSync(metaF, 'utf8');
  const t = (from, to, n, what) => { if (count(m, from) === 0 && count(m, to) === n) return; must(count(m, from) === n, 'meta ' + what + ': expected ' + n + ', got ' + count(m, from)); m = m.split(from).join(to); };
  t('(RESET then START pulses; re-pulsed from Auto Idle when READY drops for 8 s), then for each dip holds START while the robot has the tub', '(RESET then START pulses; re-pulsed from Auto Idle when READY has been off 10 s), then for each dip holds START until READY drops and the robot has the tub', 6, 'dispensers');
  t('wheel to the selected adapter; re-pulsed from Auto Idle when READY drops for 8 s), then for each dip holds START while the solvent gripper h', 'wheel to the selected adapter; re-pulsed from Auto Idle when READY has been off 10 s), then for each dip holds START until READY drops and the solvent gripper h', 2, 'S03 dispensers');
  JSON.parse(m);
  fs.writeFileSync(metaF, m);
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | Jason\'s second L2_S07 return + five rulings rolled out: 6 InsertRobots (5 return rungs, resume on a held tube, alarm 14 out), 8 dispensers (8 rungs, +1 alarm); no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', asks 126 / 127, meta (dispensers), cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base ' + BASEV);
