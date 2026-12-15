#!/usr/bin/env node
'use strict';
/**
 * build1163_v033.cjs — 1163 v0.33: Jason's L2_S07 return (2026-12-15, three program exports) rolled out to every sibling, on the 0.32 stamp.
 *   InsertRobot (S06 S07 S08 S09 S12 S13): Force = counts scaled + LoadCellZeroOffset (S07 0.6222, the others 0 until zeroed); the
 *     MovingAverage is sampled every 50 ms (MovingAverageTimer); the three force-watch latches capture the filtered force on a one-shot
 *     (EngagedForce ONS.9, MaxForce ONS.10, InsertReachedForce ONS.11); q_StartOK needs the robot Ready or Running; new state 17
 *     Wait For Dispenser Ready between 16 and 19 (alarm 13 on 17 or 22, AtDispenser dropped); the manual robot stop takes HMI_Hold.1;
 *     Proceed To Robot moves from HMI_Momentary.4 to HMI_Hold.4; AlarmTimerHandshakes / AlarmTimerProgramStart 3 s, state 106 fault time 5 s.
 *   Dispenser (S03 Upstream / Downstream, S06 S07 S08 S09 S12 S13): PlcModeEntered gone (Initialized = Ready, no alarm, adapter at position);
 *     100 -> 103 on no alarm alone; 103 -> 106 also from state 4 when READY drops for 8 s (DispenserNotReadyDelay); START held for the whole
 *     of 7, 10 and 106; RESET held for the whole of 103; adapter mismatch in state 4 on its own 10 s timer (AdapterMismatchDelay).
 *   SoftCapGripper (S06 S07 S08 S09): the gripper closes on state 10 or its own seal - the HoldingCap branch is gone.
 * Guard: the transformed S07 programs equal the returned ones in logic (rungs, comments, tags, operand comments, presets).
 * Generators ported to the same form (lib/s6/robot, lib/s6/dispenser, lib/s3/dispenser, lib/s6/gripper).
 *   node scripts/build1163_v033.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.33.L5X --version 0.33 --base 0.32
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml, tagXml, replaceTagIn, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', RET = D + '/returned';
const VERSION = '0.33', SHORT = 'Dec 15', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.32_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.32 stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const CRLF = (s) => s.replace(/\r?\n/g, '\r\n');
const count = (s, sub) => s.split(sub).length - 1;
const once = (s, from, to, what) => { must(count(s, from) === 1, what + ': expected once, got ' + count(s, from)); return s.replace(from, () => to); };
const times = (s, from, to, n, what) => { must(count(s, from) === n, what + ': expected ' + n + ', got ' + count(s, from)); return s.split(from).join(to); };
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
const removeTag = (body, name) => { const t = tagXml(body, name) || fail('tag ' + name); return once(body, t + '\r\n', '', 'tag remove ' + name); };
const setPre = (xml, from, to) => { let t = once(xml, '[0,' + from + ',0]', '[0,' + to + ',0]', 'PRE l5k'); return once(t, 'Name="PRE" DataType="DINT" Radix="Decimal" Value="' + from + '"', 'Name="PRE" DataType="DINT" Radix="Decimal" Value="' + to + '"', 'PRE decorated'); };
// one rung edited by text, optionally re-commented, optionally followed by new rungs
const editRung = (body, rn, fromText, toText, comment, after = []) => replaceRungs(body, rn, (rungs) => {
  let hit = 0;
  const out = rungs.flatMap((r) => { if (rungText(r) !== fromText) return [r]; hit++; let e = setText(r, toText); if (comment !== undefined) e = setComment(e, comment); return [e, ...after]; });
  must(hit === 1, rn + ': rung found once: ' + fromText.slice(0, 70));
  return out;
});

// ---------- InsertRobot ----------
const ROBOTS = ['L2_S06_InsertRobot', 'L2_S07_InsertRobot', 'L2_S08_InsertRobot', 'L2_S09_InsertRobot', 'L2_S12_InsertRobot', 'L2_S13_InsertRobot'];
const CPT_OLD = 'CPT(Force,(2048-LoadCellCounts)*0.00244);', CPT_NEW = 'CPT(Force,((2048-LoadCellCounts)*0.00244)+LoadCellZeroOffset);';
const MA_OLD = 'MovingAverage(ForceFilter,Force,10);', MA_TON = 'XIO(MovingAverageTimer.DN)TON(MovingAverageTimer,?,?);', MA_NEW = 'XIC(MovingAverageTimer.DN)MovingAverage(ForceFilter,Force,10);';
const T16_OLD = st(16) + 'EQ(i_RobotStatus.UserWord[0],0)XIC(i_RobotStatus.UserIn[0].0)XIC(SS_OK)MOVE(19,Control.StateReg);';
const T16_NEW = T16_OLD.replace('MOVE(19,', 'MOVE(17,'), T17 = st(17) + 'XIC(DispenseReady)XIC(SS_OK)MOVE(19,Control.StateReg);';
const F = 'ForceFilter.Average';
function robot(p, { offset, note }) {
  p = replaceRungs(p, 'R01_Inputs', (rungs) => rungs.flatMap((r) => {
    const t = rungText(r);
    if (t === CPT_OLD) return [note ? setComment(setText(r, CPT_NEW), commentOf(r) + '\r\n\r\n' + note) : setText(r, CPT_NEW)];
    if (t === MA_OLD) return [newRung('', MA_TON), setText(r, MA_NEW)];
    return [r];
  }));
  p = editRung(p, 'R02_StateTransitions', T16_OLD, T16_NEW, 'State 17: Wait For Dispenser Ready', [newRung('State 19: Trigger Get Glue Program', T17)]);
  p = once(p, 'XIC(i_RobotStatus.AutoMode)XIO(i_RobotStatus.Error)', 'XIC(i_RobotStatus.AutoMode)[XIC(i_RobotStatus.Ready) ,XIC(i_RobotStatus.Running) ]XIO(i_RobotStatus.Error)', 'q_StartOK');
  p = once(p, 'GE(' + F + ',HMI_EngageForce)OTL(Engaged);', 'GE(' + F + ',HMI_EngageForce)[OTL(Engaged) ,ONS(ONS.9) MOVE(' + F + ',EngagedForce) ];', 'Engaged');
  p = once(p, 'GT(' + F + ',HMI_ForceMax)OTL(OverForce);', 'GT(' + F + ',HMI_ForceMax)[OTL(OverForce) ,ONS(ONS.10) MOVE(' + F + ',MaxForce) ];', 'OverForce');
  p = once(p, 'XIC(AtInsert)OTL(InsertReached);', 'XIC(AtInsert)[OTL(InsertReached) ,ONS(ONS.11) MOVE(' + F + ',InsertReachedForce) ];', 'InsertReached');
  p = once(p, '[XIO(SafetyOK) ,XIC(Status.State[1]) ,XIC(Status.State[43]) ,XIC(Status.State[127]) ]TON(AutoStopRobotTimer', '[XIO(SafetyOK) ,XIC(Status.State[1]) XIC(HMI_Hold.1) ,XIC(Status.State[43]) ,XIC(Status.State[127]) ]TON(AutoStopRobotTimer', 'stop');
  p = once(p, ',XIC(Status.State[1]) XIC(HMI_Momentary.4) ]OTE(q_RobotControl.UserOut[0].5);', ',XIC(Status.State[1]) XIC(HMI_Hold.4) ]OTE(q_RobotControl.UserOut[0].5);', 'proceed');
  p = once(p, '[' + st(106) + ' MOVE(1000,Control.FaultTime)', '[' + st(106) + ' MOVE(5000,Control.FaultTime)', 'alarm 6');
  p = once(p, '[' + st(22) + ' MOVE(10000,Control.FaultTime) XIC(Status.TimeoutFlt) XIC(AtDispenser) XIO(DispenseReady) ,', '[[' + st(17) + ' ,' + st(22) + ' ] MOVE(10000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(DispenseReady) ,', 'alarm 13');
  for (const n of ['AlarmTimerHandshakes', 'AlarmTimerProgramStart']) p = replaceTagIn(p, n, setPre(tagXml(p, n), 1000, 3000));
  p = replaceTagIn(p, 'HMI_Hold', once(tagXml(p, 'HMI_Hold'), '<![CDATA[Turn Robot Motors Off]]>\r\n</Comment>\r\n', '<![CDATA[Turn Robot Motors Off]]>\r\n</Comment>\r\n<Comment Operand=".4">\r\n<![CDATA[Proceed To Robot]]>\r\n</Comment>\r\n', 'HMI_Hold.4'));
  p = once(p, '<Comment Operand=".STATE[19]">', '<Comment Operand=".STATE[17]">\r\n<![CDATA[Wait For Dispenser Ready]]>\r\n</Comment>\r\n<Comment Operand=".STATE[19]">', 'STATE[17]');
  p = addTagsBefore(p, 'FaultReset', [H.realTag('EngagedForce', 0)]);
  p = addTagsBefore(p, 'i_LoadCellByte0', [H.realTag('InsertReachedForce', 0)]);
  p = addTagsBefore(p, 'LocalSSONS', [H.realTag('LoadCellZeroOffset', offset)]);
  p = addTagsBefore(p, 'NestNumCurrent', [H.realTag('MaxForce', 0), H.timerTag('MovingAverageTimer', 50, '')]);
  return p;
}

// ---------- Dispenser ----------
const DISPS = ['L2_S03_DispenserUpstream', 'L2_S03_DispenserDownstream', 'L2_S06_Dispenser', 'L2_S07_Dispenser', 'L2_S08_Dispenser', 'L2_S09_Dispenser', 'L2_S12_Dispenser', 'L2_S13_Dispenser'];
const START_OLD = '[XIO(Status.State[1]) [[' + st(7) + ' ,' + st(10) + ' ] ,' + st(106) + ' XIO(StartPulseDelay.DN) ,XIC(q_DispenserStart) XIO(TubeOut) XIO(Status.State[106]) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.0) ,XIC(q_DispenserStart) XIO(ManualStartDelay.DN) ] ]XIC(SafetyOK)XIO(q_DispenserReset)OTE(q_DispenserStart);';
const START_NEW = '[XIO(Status.State[1]) [' + st(7) + ' ,' + st(10) + ' ,' + st(106) + ' ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.0) ,XIC(q_DispenserStart) XIO(ManualStartDelay.DN) ] ]XIC(SafetyOK)XIO(q_DispenserReset)OTE(q_DispenserStart);';
const RESET_OLD = '[XIO(Status.State[1]) ' + st(103) + ' XIO(ResetPulseDelay.DN) ,XIC(Status.State[1]) [XIC(HMI_Momentary.1) ,XIC(q_DispenserReset) XIO(ManualResetDelay.DN) ] ]XIC(SafetyOK)OTE(q_DispenserReset);';
const RESET_NEW = '[XIO(Status.State[1]) ' + st(103) + ' ,XIC(Status.State[1]) [XIC(HMI_Momentary.1) ,XIC(q_DispenserReset) XIO(ManualResetDelay.DN) ] ]XIC(SafetyOK)OTE(q_DispenserReset);';
const PLC_RUNG = '[' + st(109) + ' XIC(i_DispenserReady) XIC(AdapterAtPosition) ,XIC(PlcModeEntered) [XIC(i_DispenserReady) ,XIC(i_DispenserAlarmOK) ] ]XIO(g_MachineBasic.PowerUpCP)OTE(PlcModeEntered);';
function dispenser(p) {
  p = once(p, 'XIC(PlcModeEntered)XIC(i_DispenserReady)XIC(i_DispenserAlarmOK)XIC(AdapterAtPosition)OTE(Initialized);', 'XIC(i_DispenserReady)XIC(i_DispenserAlarmOK)XIC(AdapterAtPosition)OTE(Initialized);', 'Initialized');
  p = once(p, st(100) + 'XIC(i_DispenserReady)XIC(i_DispenserAlarmOK)XIC(SS_OK)MOVE(103,Control.StateReg);', st(100) + 'XIC(i_DispenserAlarmOK)XIC(SS_OK)MOVE(103,Control.StateReg);', '100 -> 103');
  p = once(p, st(103) + 'XIC(ResetPulseDelay.DN)XIC(SS_OK)MOVE(106,Control.StateReg);', '[' + st(103) + ' XIC(ResetPulseDelay.DN) ,' + st(4) + ' XIO(i_DispenserReady) TON(DispenserNotReadyDelay,?,?) XIC(DispenserNotReadyDelay.DN) ]XIC(SS_OK)MOVE(106,Control.StateReg);', '103 -> 106');
  p = once(p, START_OLD, START_NEW, 'START');
  p = once(p, RESET_OLD, RESET_NEW, 'RESET');
  p = replaceRungs(p, 'R03_StateLogic', (rungs) => { const out = rungs.filter((r) => rungText(r) !== PLC_RUNG); must(out.length === rungs.length - 1, 'PlcModeEntered rung removed'); return out; });
  p = once(p, '[[' + st(4) + ' ,' + st(109) + ' ] MOVE(5000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(AdapterAtPosition) ,XIC(Alarm[3].Active)', '[[' + st(4) + ' XIO(AdapterAtPosition) TON(AdapterMismatchDelay,?,?) XIC(AdapterMismatchDelay.DN) ,' + st(109) + ' XIC(Status.TimeoutFlt) XIO(AdapterAtPosition) ] ,XIC(Alarm[3].Active)', 'alarm 3');
  p = removeTag(p, 'PlcModeEntered');
  p = addTagsBefore(p, 'Alarm', [H.timerTag('AdapterMismatchDelay', 10000, '')]);
  p = addTagsBefore(p, 'DryRun', [H.timerTag('DispenserNotReadyDelay', 8000, '')]);
  return p;
}

// ---------- SoftCapGripper ----------
const GRIPS = ['L2_S06_SoftCapGripper', 'L2_S07_SoftCapGripper', 'L2_S08_SoftCapGripper', 'L2_S09_SoftCapGripper'];
const gripper = (p) => once(p, '[XIO(Status.State[1]) [[' + st(10) + ' ,XIC(HoldingCap) XIO(Status.State[106]) ] ,XIC(q_CloseSoftCapGripper) XIO(Status.State[31]) XIO(Status.State[106]) ] ,',
  '[XIO(Status.State[1]) [' + st(10) + ' ,XIC(q_CloseSoftCapGripper) XIO(Status.State[31]) XIO(Status.State[106]) ] ,', 'gripper close');

// ---------- the logic signature: what a returned program and a built one must share ----------
const LIVE = ['Force', 'EngagedForce', 'MaxForce', 'InsertReachedForce', 'p_CycleTime']; // written by the load cell, the force watch and the cycle timer while the machine runs
function sig(prog) {
  const out = [];
  for (const m of prog.matchAll(/<Routine\b[^>]*\bName="([^"]+)"[\s\S]*?<\/Routine>/g)) {
    out.push('ROUTINE ' + m[1]);
    // rung text without spaces: Studio re-serializes "a) XIC(b" as "a)XIC(b" on export, same logic
    for (const r of rungList(m[0])) out.push('  ' + JSON.stringify([((r.match(/<Comment>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '').replace(/\r\n/g, '\n').trim(), rungText(r).replace(/\s+/g, '')]));
  }
  const sec = (prog.match(/<Tags>([\s\S]*?)<\/Tags>/) || [])[1] || '';
  // tags by name: Studio sorts them on import, the stamp keeps them where a build put them
  const tags = [...sec.matchAll(/<Tag\b[^>]*\bName="([^"]+)"[^>]*?(?:\/>|>[\s\S]*?<\/Tag>)/g)].sort((a, b) => a[1].toLowerCase() < b[1].toLowerCase() ? -1 : 1);
  for (const t of tags) {
    const xml = t[0], name = t[1], head = (xml.match(/<Tag\b[^>]*>/) || [''])[0].replace(/\s+/g, ' ');
    const desc = ((xml.match(/<Description>\s*<!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || '').trim();
    const cm = [...xml.matchAll(/<Comment Operand="([^"]+)">\s*<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((c) => c[1] + '=' + c[2].trim());
    const pre = /DataType="TIMER"/.test(head) ? ' PRE=' + (xml.match(/Name="PRE"[^>]*Value="(\d+)"/) || [])[1] : '';
    // values: only the REAL presets a build sets; every other scalar (HMI selections included) is a live machine value in a returned export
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
const PROGS = [...ROBOTS, ...DISPS, ...GRIPS];
const countTags = (p) => H.countOf(p, '<Tag Name=');
let total = 0;
for (const prog of PROGS) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  let p = stamp, dr = 0, dt = 0, want = 0, added = [], removed = [];
  if (ROBOTS.includes(prog)) {
    const s07 = prog === 'L2_S07_InsertRobot';
    p = robot(p, { offset: s07 ? 0.6222 : 0, note: s07 ? '+0.6222 added to zero Force value' : '' });
    dr = 2; dt = 5; want = 11; added = [MA_TON, T17];
    must(count(p, 'ONS(ONS.9)') === 1 && count(p, 'ONS(ONS.10)') === 1 && count(p, 'ONS(ONS.11)') === 1, prog + ': ONS.9-11 used once each');
    must(count(p, 'HMI_Momentary.4') === 0 || !/XIC\(HMI_Momentary\.4\)/.test(p), prog + ': HMI_Momentary.4 no longer read');
    must(count(p, '<Comment Operand=".STATE[17]">') === 1 && count(p, 'MOVE(17,Control.StateReg)') === 1, prog + ': state 17 entered once, commented');
  } else if (DISPS.includes(prog)) {
    p = dispenser(p); dr = -1; dt = 1; want = 6; removed = [PLC_RUNG];
    must(count(p, 'PlcModeEntered') === 0, prog + ': PlcModeEntered gone');
  } else {
    p = gripper(p); want = 1;
    must(!/XIC\(HoldingCap\) XIO\(Status\.State\[106\]\)/.test(p), prog + ': HoldingCap branch gone');
  }
  must(rungList(p).length === rungList(stamp).length + dr, prog + ': rung count ' + (dr >= 0 ? '+' : '') + dr);
  must(countTags(p) === countTags(stamp) + dt, prog + ': tag count +' + dt);
  const a = rungList(stamp).map(rungText), b = rungList(p).map(rungText);
  const changed = a.filter((t) => !b.includes(t) && !removed.includes(t)).length, newOnes = b.filter((t) => !a.includes(t) && !added.includes(t)).length;
  must(changed === want && newOnes === want, prog + ': ' + want + ' rungs changed, got ' + changed + ' / ' + newOnes);
  total += want;
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': ' + want + ' rungs changed' + (dr ? ', ' + (dr > 0 ? '+' : '') + dr + ' rungs' : '') + (dt ? ', +' + dt + ' tags' : '') + ' (' + rungList(p).length + ' rungs / ' + countTags(p) + ' tags)');
}
must(total === 6 * 11 + 8 * 6 + 4, 'rung edits in all: ' + total);
// the guard: the built S07 programs are Jason's returned programs, logic for logic
sameLogic(programBody(x, 'L2_S07_InsertRobot'), returnedTarget('L2_S07_InsertRobot.L5X'), 'L2_S07_InsertRobot vs returned');
sameLogic(programBody(x, 'L2_S07_Dispenser'), returnedTarget('L2_S07_Dispenser.L5X'), 'L2_S07_Dispenser vs returned');
sameLogic(programBody(x, 'L2_S07_SoftCapGripper'), returnedTarget('L2_S07_SoftCapGripper.L5X'), 'L2_S07_SoftCapGripper vs returned');
log.push('guard: the built L2_S07 InsertRobot / Dispenser / SoftCapGripper equal the returned programs in every rung, comment, tag, operand comment and preset (live values excepted)');
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!PROGS.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the eighteen programs changed');
  must(count(x, 'PlcModeEntered') === 0, 'project-wide: no PlcModeEntered left');
  log.push('untouched: ' + (names.length - PROGS.length) + ' programs, every module and controller tag byte-identical to the 0.32 stamp');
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
  // idempotent: an edit already applied (from gone, to present) is skipped, so a re-run after a later step failed does not stop here
  const g = (f, edits) => { let s = fs.readFileSync(path.join(ROOT, f), 'utf8'); for (const [from, to, what] of edits) { if (!count(s, from) && (to === '' || s.includes(to))) continue; s = once(s, from, to, f + ' ' + what); } fs.writeFileSync(path.join(ROOT, f), s); };
  g('scripts/lib/s6/robot.cjs', [
    ["16: 'Wait For Pick Program Complete',", "16: 'Wait For Pick Program Complete', 17: 'Wait For Dispenser Ready',", 'state 17'],
    ["H.copyTag(S08, 'AlarmTimerProgramStart', 'AlarmTimerProgramStart'), H.copyTag(S08, 'AlarmTimerHandshakes', 'AlarmTimerHandshakes'),", "H.timerTag('AlarmTimerProgramStart', 3000, ''), H.timerTag('AlarmTimerHandshakes', 3000, ''),", 'alarm timers 3 s'],
    ["[3, 'Turn Robot Motors Off']]),", "[3, 'Turn Robot Motors Off'], [4, 'Proceed To Robot']]),", 'HMI_Hold.4'],
    ["H.copyTag(IDXB, 'MovingAverageA', 'ForceFilter', ''),", "H.copyTag(IDXB, 'MovingAverageA', 'ForceFilter', ''), H.timerTag('MovingAverageTimer', 50, ''), H.realTag('LoadCellZeroOffset', 0),", 'filter tags'],
    ["H.boolTag('Engaged'), H.boolTag('OverForce'), H.boolTag('InsertReached'),", "H.boolTag('Engaged'), H.boolTag('OverForce'), H.boolTag('InsertReached'), H.realTag('EngagedForce', 0), H.realTag('MaxForce', 0), H.realTag('InsertReachedForce', 0),", 'force captures'],
    ["'CPT(Force,(2048-LoadCellCounts)*0.00244);'", "'CPT(Force,((2048-LoadCellCounts)*0.00244)+LoadCellZeroOffset);'", 'zero offset'],
    ["['', 'MovingAverage(ForceFilter,Force,10);'],", "['', 'XIO(MovingAverageTimer.DN)TON(MovingAverageTimer,?,?);'],\n    ['', 'XIC(MovingAverageTimer.DN)MovingAverage(ForceFilter,Force,10);'],", 'sampled filter'],
    ["['State 19: Tube lifted out, trigger the get glue program', st(16) + idle + 'XIC(SS_OK)MOVE(19,Control.StateReg);'],", "['State 17: Wait For Dispenser Ready', st(16) + idle + 'XIC(SS_OK)MOVE(17,Control.StateReg);'],\n    ['State 19: Trigger Get Glue Program', st(17) + 'XIC(DispenseReady)XIC(SS_OK)MOVE(19,Control.StateReg);'],", 'state 17'],
    ["'XIC(' + R + 'AutoMode)XIO(' + R + 'Error)", "'XIC(' + R + 'AutoMode)[XIC(' + R + 'Ready) ,XIC(' + R + 'Running) ]XIO(' + R + 'Error)", 'q_StartOK'],
    ["',HMI_EngageForce)OTL(Engaged);'", "',HMI_EngageForce)[OTL(Engaged) ,ONS(ONS.9) MOVE(' + F + ',EngagedForce) ];'", 'Engaged'],
    ["',HMI_ForceMax)OTL(OverForce);'", "',HMI_ForceMax)[OTL(OverForce) ,ONS(ONS.10) MOVE(' + F + ',MaxForce) ];'", 'OverForce'],
    ["'XIC(AtInsert)OTL(InsertReached);'", "'XIC(AtInsert)[OTL(InsertReached) ,ONS(ONS.11) MOVE(' + F + ',InsertReachedForce) ];'", 'InsertReached'],
    ["'[XIO(SafetyOK) ,XIC(Status.State[1]) ,XIC(Status.State[43]) ,XIC(Status.State[127]) ]TON(AutoStopRobotTimer", "'[XIO(SafetyOK) ,XIC(Status.State[1]) XIC(HMI_Hold.1) ,XIC(Status.State[43]) ,XIC(Status.State[127]) ]TON(AutoStopRobotTimer", 'stop'],
    ["XIC(HMI_Momentary.4) ]OTE(' + Q + 'UserOut[0].5);'", "XIC(HMI_Hold.4) ]OTE(' + Q + 'UserOut[0].5);'", 'proceed'],
    ['waitAlarm(6, [106], 1000,', 'waitAlarm(6, [106], 5000,', 'alarm 6'],
    ["waitAlarm(13, [22], 10000, 'XIC(AtDispenser) XIO(DispenseReady) ', A + 13)", "waitAlarm(13, [17, 22], 10000, 'XIO(DispenseReady) ', A + 13)", 'alarm 13']]);
  const dispEdits = [
    ["H.boolTag('AdapterAtPosition'), H.boolTag('PlcModeEntered'), H.boolTag('DispenseRequest'),", "H.boolTag('AdapterAtPosition'), H.boolTag('DispenseRequest'),", 'PlcModeEntered tag'],
    ["H.timerTag('ManualResetDelay', 200, 'Manual Reset Pulse'),", "H.timerTag('ManualResetDelay', 200, 'Manual Reset Pulse'), H.timerTag('AdapterMismatchDelay', 10000, ''), H.timerTag('DispenserNotReadyDelay', 8000, ''),", 'timers'],
    ["initialized: 'XIC(PlcModeEntered)XIC(i_DispenserReady)", "initialized: 'XIC(i_DispenserReady)", 'Initialized'],
    ["st(100) + 'XIC(i_DispenserReady)XIC(i_DispenserAlarmOK)XIC(SS_OK)MOVE(103,Control.StateReg);'", "st(100) + 'XIC(i_DispenserAlarmOK)XIC(SS_OK)MOVE(103,Control.StateReg);'", '100 -> 103'],
    ["st(103) + 'XIC(ResetPulseDelay.DN)XIC(SS_OK)MOVE(106,Control.StateReg);'", "'[' + st(103) + ' XIC(ResetPulseDelay.DN) ,' + st(4) + ' XIO(i_DispenserReady) TON(DispenserNotReadyDelay,?,?) XIC(DispenserNotReadyDelay.DN) ]XIC(SS_OK)MOVE(106,Control.StateReg);'", '103 -> 106'],
    ["'[XIO(Status.State[1]) [' + states([7, 10]) + ' ,' + st(106) + ' XIO(StartPulseDelay.DN) ,XIC(q_DispenserStart) XIO(TubeOut) XIO(Status.State[106]) ] ,XIC(Status.State[1])", "'[XIO(Status.State[1]) ' + states([7, 10, 106]) + ' ,XIC(Status.State[1])", 'START'],
    ["'[XIO(Status.State[1]) ' + st(103) + ' XIO(ResetPulseDelay.DN) ,XIC(Status.State[1])", "'[XIO(Status.State[1]) ' + st(103) + ' ,XIC(Status.State[1])", 'RESET'],
    ["    ['PLC mode entered, held until the dispenser reboots with both outputs low', '[' + st(109) + ' XIC(i_DispenserReady) XIC(AdapterAtPosition) ,XIC(PlcModeEntered) [XIC(i_DispenserReady) ,XIC(i_DispenserAlarmOK) ] ]XIO(g_MachineBasic.PowerUpCP)OTE(PlcModeEntered);'],\n", '', 'PlcModeEntered rung'],
    ["waitAlarm(3, [4, 109], 5000, 'XIO(AdapterAtPosition) ', A + 3)", "sealedAlarm(3, '[' + st(4) + ' XIO(AdapterAtPosition) TON(AdapterMismatchDelay,?,?) XIC(AdapterMismatchDelay.DN) ,' + st(109) + ' XIC(Status.TimeoutFlt) XIO(AdapterAtPosition) ]', A + 3)", 'alarm 3']];
  g('scripts/lib/s6/dispenser.cjs', dispEdits);
  g('scripts/lib/s3/dispenser.cjs', dispEdits);
  g('scripts/lib/s6/gripper.cjs', [["outputRung('q_CloseSoftCapGripper', '[' + st(10) + ' ,XIC(HoldingCap) XIO(Status.State[106]) ]', ", "outputRung('q_CloseSoftCapGripper', st(10), ", 'gripper close']]);
  console.log('generators ported: lib/s6/robot, lib/s6/dispenser, lib/s3/dispenser, lib/s6/gripper');
}

// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Jason&rsquo;s L2_S07 return (Dec 15, three program exports) on every sibling. <b>InsertRobot</b> S06&ndash;S09, S12, S13: Force takes a per-cell <code>LoadCellZeroOffset</code> (S07 0.6222, the others 0 until zeroed); the force filter samples every 50 ms; each force-watch latch captures the force it fired at (<code>EngagedForce</code>, <code>MaxForce</code>, <code>InsertReachedForce</code>); q_StartOK needs the robot Ready or Running; new state 17 Wait For Dispenser Ready before the get-glue trigger (alarm 13 on 17 or 22); the manual robot stop takes HMI_Hold.1; Proceed To Robot is HMI_Hold.4; handshake / program-start alarm timers 3 s, state 106 fault 5 s. <b>Dispenser</b> S03 Upstream / Downstream, S06&ndash;S09, S12, S13: PlcModeEntered gone, 100 &rarr; 103 on no alarm alone, 103 &rarr; 106 also from Auto Idle when READY drops for 8 s, START held through 7 / 10 / 106 and RESET through 103, adapter mismatch in Auto Idle on its own 10 s timer. <b>SoftCapGripper</b> S06&ndash;S09: the gripper closes on state 10 or its own seal (HoldingCap branch gone). The built S07 programs equal the returned ones rung for rung.</td><td>Jason, Dec 15: the three L2_S07 programs returned from the running machine.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  if (!bk.includes('<tr><td>123</td>')) {
    const anchor = bk.lastIndexOf('</tr>', bk.indexOf('<tr><td>122</td>') + 1 + bk.slice(bk.indexOf('<tr><td>122</td>')).indexOf('</tr>'));
    must(anchor > 0, 'ask 122 row');
    bk = bk.slice(0, anchor + 5) + '\n<tr><td>123</td><td><code>LoadCellZeroOffset</code> (0.33) ships at 0.6222 on L2_S07_InsertRobot as returned and at 0 on S06, S08, S09, S12 and S13 &ndash; each cell is zeroed from its own idle Force reading in Studio. Say if one value is to be shared.</td><td>Jason</td></tr>' + bk.slice(anchor + 5);
    fs.writeFileSync(backF, bk);
  }
  let m = fs.readFileSync(metaF, 'utf8');
  m = times(m, 'Enters PLC mode at every boot, then for each dip', 'Enters PLC mode at every boot (RESET then START pulses; re-pulsed from Auto Idle when READY drops for 8 s), then for each dip', 6, 'meta dispensers');
  m = times(m, 'Enters PLC mode at every boot (READY and no ALARM, RESET pulse, START pulse, wheel to the selected adapter), then', 'Enters PLC mode at every boot (no ALARM, RESET pulse, START pulse, wheel to the selected adapter; re-pulsed from Auto Idle when READY drops for 8 s), then', 2, 'meta S03 dispensers');
  m = times(m, 'START is held through a fault until the tube is out.', 'START is held through states 7, 10 and 106.', 4, 'meta START'); // S12 / S13 notes never said it
  m = times(m, 'Momentary 0&ndash;4) and motors (HMI_Hold)', 'Momentary 0&ndash;3), Proceed and motors (HMI_Hold 0&ndash;4)', 4, 'meta robot HMI');
  JSON.parse(m);
  fs.writeFileSync(metaF, m);
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | Jason\'s L2_S07 return rolled out: 6 InsertRobots (11 rungs + 2 each, 5 tags), 8 dispensers (6 rungs, -1, +1 tag), 4 soft cap grippers (1 rung); no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', ask 123, meta (dispensers, robot HMI), cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.32');
