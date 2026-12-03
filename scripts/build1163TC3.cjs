#!/usr/bin/env node
'use strict';
/**
 * build1163TC3.cjs — 1163 v0.20: TC_UnloadPNP on the v0.19.2 stamp (transfer conveyor build 3 of 3).
 *
 *   node scripts/build1163TC3.cjs [--dry] [--version 0.20]
 *
 *   TC_UnloadPNP (scripts/lib/tc/unloadPnp.cjs): one head on a22 / sd22_TCHorizontal (.40, the a15 / sd15 twin) with five positions
 *   Pick, Reject, Storage A, Storage B, Place; Z, nest opener and two gripper sets on VB8 valves 2-5, Z and opener retracted on IN 1
 *   CH1 / CH2, part in storage fixture IN 2 CH1; vision results and the robot interlock declared and unconnected. TC_PalletPlace is
 *   regenerated with the unload handshake read as direct references (Jason 2026-12-03) - its two input parameters go, nothing else in
 *   it changes. Supervisor, Alarms and the schedule take the program. Then gates, deliver, stamp, cover note, plan files.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, countOf, rep1, guid, moduleXml, alarmElemL5K, alarmElemDec } = H;
const PLACE = require('./lib/tc/palletPlace.cjs');
const UNL = require('./lib/tc/unloadPnp.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const BASE = H_ + '/1163_Haemonetics_v0.19.2_2026-12-03.L5X';
const V53 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const M = '1163_Haemonetics', JOB = '1163', SHORT = 'Dec 3';
const VERSION = (() => { const i = process.argv.indexOf('--version'); return i >= 0 ? process.argv[i + 1] : '0.20'; })();
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const SUBNET = '10.68.167.';
const log = [];
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const v = fs.readFileSync(V53, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const DER = programBody(x, 'L2_S01_DereelerUpstream') || fail('L2_S01_DereelerUpstream');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); const m = H.progRe(prog).exec(x); x = x.slice(0, m.index) + b + x.slice(m.index + m[0].length); };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };

// ═══ hardware (Master Electrical Nov 30: BOM I/O assignment, IP tab; VB8 valve order; Jason 2026-12-01 / 12-02) ═══
const STA = 11, PREFIX = 'L2S11 Macaroni Load: ';
const VB8 = 'vb08_MainAssembly';
const SD_FROM = 'sd15_L2S11Horizontal', SD = 'sd22_TCHorizontal', SD_IP = '40', AX_FROM = 'a15_L2S11Horizontal', AX = 'a22_TCHorizontal';
const IN8 = (byte, bit) => VB8 + '_IN.Data[' + byte + '].' + bit, OUT8 = (byte, bit) => VB8 + '_OUT.Data[' + byte + '].' + bit;
const valve8 = (n, ab) => { const b = 2 * (n - 1) + ab; return OUT8(b >> 3, b & 7); };
const U_ = '\\' + UNL.PROG + '.', P_ = '\\' + PLACE.PROG + '.';
{
  must(tagXml(S01, 'StateDurationHistory'), 'S01 is a 5.1 program');
  const ips = [...x.matchAll(/Address="10\.68\.167\.(\d+)" Type="Ethernet"/g)].map((m) => m[1]);
  must(!ips.includes(SD_IP), '.' + SD_IP + ' free');
  must(countOf(x, '<Module Name="' + SD + '"') === 0 && countOf(x, '<Tag Name="' + AX + '"') === 0, 'sd22 / a22 free');
  must(programBody(x, PLACE.PROG) && !programBody(x, UNL.PROG), 'TC_PalletPlace present, TC_UnloadPNP absent');
  must(tagXml(programBody(x, PLACE.PROG), 'i_PalletLoaded') && tagXml(programBody(x, PLACE.PROG), 'i_PnpClearOfPlace'), 'TC_PalletPlace carries the two input parameters as stamped');
  must(!x.includes(P_ + 'i_PalletLoaded"') && !x.includes(P_ + 'i_PnpClearOfPlace"'), 'the two inputs were never connected');
}

// ═══ 1. programs ═════════════════════════════════════════════════════════════
const unl = UNL.build({ S01, S05, PREFIX, STA });
const placeOld = PLACE.build({ S01, DER, PREFIX, STA }), placeNew = PLACE.build({ S01, DER, PREFIX, STA, UNLOAD: U_ });
fs.mkdirSync(PROGDIR, { recursive: true });
{
  const stamped = programBody(base, PLACE.PROG);
  must(placeOld === stamped, 'the 0.19 generator reproduces TC_PalletPlace as stamped');
  // the regenerated program = the stamp less the two input tags, the two handshake rungs reading TC_UnloadPNP directly
  let expect = stamped.replace(tagXml(stamped, 'i_PalletLoaded') + '\n', '').replace(tagXml(stamped, 'i_PnpClearOfPlace') + '\n', '');
  expect = rep1(expect, 'XIC(i_PalletLoaded)OTE(PnpPalletLoaded);', 'XIC(' + U_ + 'p_PalletLoaded)OTE(PnpPalletLoaded);', 'place rung pallet loaded');
  expect = rep1(expect, 'XIC(i_PnpClearOfPlace)OTE(PnpClear);', 'XIC(' + U_ + 'p_PnpClearOfPlace)OTE(PnpClear);', 'place rung PNP clear');
  must(placeNew === expect, 'TC_PalletPlace changes only in the two handshake rungs and the two input tags');
  must(!/\bDL_|Spike|Soft ?Cap|Funnel|Payout|PickLift|PickQueue|PalletAtPick/.test(unl), UNL.PROG + ' carries no other station words');
  must(countOf(unl, 'MOVE(' + STA + ',StaNum)') === 1 && !/p_Data\.Nest\[|q_StationComplete|CycleStation|OTL\(\\L2_Tracking|StaNumPre|NestNum/.test(unl), 'self-actuated: StaNum 11, no tracking writes');
  must(unl.includes('State_Engine_128Max(StateEngine,Control,Status,StateHistory,StateDurationHistory);'), 'state engine 5.1 call');
  must(countOf(unl, 'XIC(CycleRunning)XIC(Lockout)MOVE(99,Control.StateReg);') === 1 && countOf(unl, 'XIC(Status.State[99]) XIO(CycleRunning)') === 1, 'lockout entry and exit');
  must(unl.includes('XIC(' + P_ + 'p_PalletReadyForPlace)OTE(PalletReadyForPlace);') && unl.includes('XIC(' + P_ + 'p_PlaceSafeForPnp)OTE(PlaceSafeForPnp);'), 'reads the place end directly');
  must(unl.includes('OTL(p_PalletLoaded)') && unl.includes('XIO(PalletReadyForPlace) OTU(p_PalletLoaded)') && unl.includes('XIC(i_ZAxisRetracted)OTE(p_PnpClearOfPlace);'), 'publishes the unload handshake');
  must(unl.includes('XIC(i_ZAxisRetracted)XIC(iq_XAxis.AxisHomedStatus)[XIC(XAxisReject.InPos) ,XIC(XAxisStorageA.InPos) ,XIC(XAxisStorageB.InPos) ,XIC(XAxisPlace.InPos) ]OTE(q_ClearOfVisionStation);'), 'clear of the vision station = parked away from the pick with Z up (Jason 2026-12-01)');
  must(countOf(unl, 'OTL(HoldingA)') === 2 && countOf(unl, 'OTU(HoldingA)') === 1 && countOf(unl, 'OTL(BadA)') === 1 && countOf(unl, 'OTU(BadA)') === 1 && countOf(unl, 'OTL(StorageGripperB)') === 1, 'memories');
  must(/XIC\(GripperAOpened\) \] OTU\(HoldingA\)/.test(unl) && /XIC\(GripperBOpened\) \] OTU\(HoldingB\)/.test(unl), 'held-part latch unlatches on the gripper opened bit in parallel (Jason 2026-12-03)');
  must(countOf(unl, 'MOVE(1,Alarm[') === 3 && [...unl.matchAll(/MOVE\(1,Alarm\[(\d+)\]\.Severity\)/g)].map((m) => +m[1]).join() === '0,1,8', 'warnings: inspection, robot and pallet waits only');
  for (let i = 0; i < 11; i++) must(countOf(unl, 'OTE(Alarm[' + i + '].Active)') === 1 && countOf(unl, 'ONS(AlarmONS.' + i + ')') === 1, 'alarm ' + i + ' wired once');
  must(!unl.includes('Alarm[11]'), 'no alarm 11');
  must(!/AlarmTimer(CloseGripper|OpenGripper|Gripper)/.test(unl), 'no fault on the sensorless grippers (Oct 19 rule)');
  for (const m of unl.matchAll(/HMI_Momentary\.(\d+)\)/g)) must(unl.includes('<Comment Operand=".' + m[1] + '">'), 'momentary bit ' + m[1] + ' commented');
  // Rule 16: no two consecutive states both in the X axis MAM list
  const mam = [7, 19, 34, 40, 46, 61, 64, 106];
  for (const m of unl.matchAll(/XIC\(Status\.State\[(\d+)\]\)[^;]*?MOVE\((\d+),Control\.StateReg\)/g)) must(!(mam.includes(+m[1]) && mam.includes(+m[2])), 'consecutive MAM states ' + m[1] + ' -> ' + m[2]);
}
x = insertBefore(x, '</Programs>', unl + '\n', '</Programs>');
replaceProgram(PLACE.PROG, placeNew);
fs.writeFileSync(path.join(PROGDIR, UNL.PROG + '.xml'), unl);
fs.writeFileSync(path.join(PROGDIR, PLACE.PROG + '.xml'), placeNew);
for (const [name, xml] of [[UNL.PROG, unl], [PLACE.PROG, placeNew]]) log.push('program ' + name + ': ' + rungList(xml).length + ' rungs, ' + (xml.match(/<Tag Name=/g) || []).length + ' tags, ' + (xml.match(/OT[LU]\(/g) || []).length + ' latches');
const NEW = [UNL.PROG];

// ═══ 2. drive module + axis (sd15 / a15 cloned: 2198-C1004-ERS single phase, TLP-A070-040) ═══
{
  const cloneMod = (from, to, ip) => { const m = moduleXml(x, from); must(countOf(m, from) === 1, from + ' named once in its module'); return m.replace('Name="' + from + '"', 'Name="' + to + '"').replace(/Address="[^"]*" Type="Ethernet"/, 'Address="' + SUBNET + ip + '" Type="Ethernet"').replace(/DataExchangeId="\{[^}]*\}"/, 'DataExchangeId="' + guid() + '"'); };
  const sdm = moduleXml(x, SD_FROM);
  must(/,33619968,/.test(sdm), SD_FROM + ' is single phase');
  const sd = cloneMod(SD_FROM, SD, SD_IP);
  const maxAxisId = Math.max(...[...x.matchAll(/AxisID="(\d+)"/g)].map((m) => +m[1]));
  let ax = tagXml(x, AX_FROM) || fail('axis ' + AX_FROM);
  must(countOf(ax, AX_FROM) === 1, AX_FROM + ' named once in its tag');
  ax = ax.replace('<Tag Name="' + AX_FROM + '"', '<Tag Name="' + AX + '"');
  ax = rep1(ax, 'MotionModule="' + SD_FROM + ':Ch1"', 'MotionModule="' + SD + ':Ch1"', AX + ' motion module');
  ax = ax.replace(/ AxisID="\d+"/, ' AxisID="' + (maxAxisId + 1) + '"');
  x = x.replace(sdm, sdm + '\n' + sd);
  const lastAx = tagXml(x, AX_FROM) || fail(AX_FROM);
  x = x.replace(lastAx, lastAx + '\n' + ax);
  const ids = [...x.matchAll(/AxisID="(\d+)"/g)].map((m) => m[1]);
  must(new Set(ids).size === ids.length, 'duplicate AxisID');
  const ips = [...x.matchAll(/Address="(10\.68\.167\.\d+)" Type="Ethernet"/g)].map((m) => m[1]);
  must(new Set(ips).size === ips.length, 'duplicate IP address');
  const dx = [...x.matchAll(/DataExchangeId="(\{[^}]*\})"/g)].map((m) => m[1]);
  must(new Set(dx).size === dx.length, 'duplicate DataExchangeId');
  log.push('modules: ' + SD + ' (.' + SD_IP + ', ' + SD_FROM + ' cloned, single phase) + ' + AX + ' (AxisID ' + (maxAxisId + 1) + ', the a15 motor data)');
}

// ═══ 3. supervisor, alarms, schedule ═════════════════════════════════════════
const RET = 'TC_PalletReturn';
editRoutine('Supervisor', 'R01_Inputs', (r) => r.map((rg) => {
  const t = rungText(rg);
  if (/OTE\(AllSMInAuto\);$/.test(t)) return setRungText(rg, t.replace('OTE(AllSMInAuto);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoMode)').join('') + 'OTE(AllSMInAuto);'));
  if (/OTE\(MachineStopped\);$/.test(t)) return setRungText(rg, t.replace('OTE(MachineStopped);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoStopped)').join('') + 'OTE(MachineStopped);'));
  if (t.includes('XIC(\\' + RET + '.q_StartOK)')) return setRungText(rg, rep1(t, 'XIC(\\' + RET + '.q_StartOK)', 'XIC(\\' + RET + '.q_StartOK)' + NEW.map((n) => 'XIC(\\' + n + '.q_StartOK)').join(''), 'Supervisor StartOK'));
  return rg;
}));
for (const n of NEW) must(countOf(programBody(x, 'Supervisor'), '\\' + n + '.q_') === 3, 'Supervisor polls ' + n + ' three times');
const eipNodes = [[SD + 'EIP', SD, 'Loss Of Transfer Conveyor Horizontal Servo EIP', SD_FROM + 'EIP']];
const NODE0 = 44, ALARM0 = 46, ALARM_WAS = 46, ALARM_N = 47;
editRoutine('Supervisor', 'R15_EIPMonitor', (r) => { let n = 0; const out = r.map((rg) => rungText(rg) === 'GE(EIPStatusCount,' + NODE0 + ')MOVE(0,EIPStatusCount);' ? (n++, setRungText(rg, 'GE(EIPStatusCount,' + (NODE0 + eipNodes.length) + ')MOVE(0,EIPStatusCount);')) : rg); must(n === 1, 'EIP node count rung'); return out; });
editRoutine('Supervisor', 'R20_Alarms', (r) => {
  const i = r.findIndex((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + (NODE0 - 1) + ') AOI_EIPStatus('));
  must(i > 0 && !r.some((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + NODE0 + ')')), 'Supervisor R20 last EIP rung');
  const add = eipNodes.map(([tag, mod, msg], j) => newRung(msg + ' Communications', '[XIC(g_MachineBasic.PowerUpCP) EQ(EIPStatusCount,' + (NODE0 + j) + ') AOI_EIPStatus(' + tag + ',' + mod + ') XIO(' + tag + '.ComOK) ,XIC(Alarm[' + (ALARM0 + j) + '].Active) XIO(q_FaultReset) ]OTE(Alarm[' + (ALARM0 + j) + '].Active);'));
  return [...r.slice(0, i + 1), ...add, ...r.slice(i + 1)];
});
{
  let sup = programBody(x, 'Supervisor');
  for (const [tag, , , tpl] of eipNodes) {
    const t = tagXml(sup, tpl) || fail('Supervisor ' + tpl);
    must(!tagXml(sup, tag), 'Supervisor tag free: ' + tag);
    sup = sup.replace(t, t + '\n' + t.replace('Name="' + tpl + '"', 'Name="' + tag + '"'));
  }
  let al = tagXml(sup, 'Alarm') || fail('Supervisor Alarm');
  must(al.includes('Dimensions="' + ALARM_WAS + '"'), 'Supervisor Alarm[' + ALARM_WAS + ']');
  const oldDec = [...al.matchAll(/<Element Index="\[\d+\]">[\s\S]*?<\/Element>/g)].map((m) => m[0]);
  must(oldDec.length === ALARM_WAS, 'Supervisor Alarm decorated elements');
  const msgs = Array.from({ length: ALARM_N }, (_, i) => i < ALARM_WAS ? (/<!\[CDATA\['([^']*)'\]\]>/.exec(oldDec[i]) || [, ''])[1] : '');
  must(msgs[ALARM_WAS - 1] === 'Loss Of Transfer Conveyor Outfeed VFD EIP Communications', 'last Supervisor alarm as stamped');
  eipNodes.forEach(([, , msg], j) => { must(msgs[ALARM0 + j] === '', 'Supervisor Alarm[' + (ALARM0 + j) + '] free'); msgs[ALARM0 + j] = msg + ' Communications'; });
  const head = al.slice(0, al.indexOf('<Data Format="L5K">')).replace('Dimensions="' + ALARM_WAS + '"', 'Dimensions="' + ALARM_N + '"');
  al = head + '<Data Format="L5K">\n<![CDATA[[' + msgs.map(alarmElemL5K).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="AlarmData" Dimensions="' + ALARM_N + '">\n' + msgs.map((s, i) => alarmElemDec(i, s)).join('\n') + '\n</Array>\n</Data>\n</Tag>';
  sup = replaceTagIn(sup, 'Alarm', al);
  replaceProgram('Supervisor', sup);
  log.push('Supervisor: one more program polled, EIP node ' + NODE0 + ' (' + SD + '), Alarm[' + ALARM0 + '], array ' + ALARM_N + ', node count ' + (NODE0 + eipNodes.length));
}
editRoutine('Alarms', 'R01_Logic', (r) => r.map((rg) => {
  const t = rungText(rg);
  if (t.endsWith('OTE(p_NoMachineFaults);')) return setRungText(rg, t.replace('OTE(p_NoMachineFaults);', NEW.map((n) => 'XIO(\\' + n + '.q_AlarmActive)').join('') + 'OTE(p_NoMachineFaults);'));
  if (t.endsWith('OTE(p_NoMachineWarnings);')) return setRungText(rg, t.replace('OTE(p_NoMachineWarnings);', NEW.map((n) => 'XIO(\\' + n + '.q_WarningActive)').join('') + 'OTE(p_NoMachineWarnings);'));
  return rg;
}));
for (const n of NEW) must(countOf(programBody(x, 'Alarms'), '\\' + n + '.q_') === 2, 'Alarms roll-up ' + n);
must(/<ScheduledProgram Name="TC_PalletReturn"\/>\s*<ScheduledProgram Name="Production"\/>/.test(x), 'schedule: TC_PalletReturn before Production');
x = insertBefore(x, '<ScheduledProgram Name="Production"/>', NEW.map((n) => '<ScheduledProgram Name="' + n + '"/>\n').join(''), 'MainTask schedule');

// ═══ 4. parameter connections ════════════════════════════════════════════════
// TC_UnloadPNP: a22; VB8 valves 2 Z, 3 nest opener, 4 gripper set A, 5 gripper set B; inputs IN 1 CH1, IN 1 CH2, IN 2 CH1
const pcs = [
  [U_ + 'iq_XAxis', AX],
  [U_ + 'q_ExtendZAxis', valve8(2, 0)], [U_ + 'q_RetractZAxis', valve8(2, 1)], [U_ + 'q_ExtendNestOpener', valve8(3, 0)], [U_ + 'q_RetractNestOpener', valve8(3, 1)],
  [U_ + 'q_CloseGripperA', valve8(4, 0)], [U_ + 'q_OpenGripperA', valve8(4, 1)], [U_ + 'q_CloseGripperB', valve8(5, 0)], [U_ + 'q_OpenGripperB', valve8(5, 1)],
  [IN8(0, 1), U_ + 'i_ZAxisRetracted'], [IN8(0, 2), U_ + 'i_NestOpenerRetracted'], [IN8(1, 1), U_ + 'i_PartInStorage'],
];
{
  must(valve8(2, 0) === OUT8(0, 2) && valve8(3, 1) === OUT8(0, 5) && valve8(4, 0) === OUT8(0, 6) && valve8(5, 1) === OUT8(1, 1), 'valve bit map');
  const ends = pcs.flat();
  must(new Set(ends).size === ends.length, 'duplicate endpoint');
  for (const e of ends) must(!x.includes('EndPoint1="' + e + '"') && !x.includes('EndPoint2="' + e + '"'), 'endpoint already connected: ' + e);
  for (const e of ends) { const root = e.startsWith('\\') ? null : e.split(/[.[]/)[0]; if (root) must(countOf(x, '<Tag Name="' + root + '"') === 1, 'endpoint tag exists: ' + root); }
  for (const e of ends.filter((s) => s.startsWith('\\'))) { const [, p, t] = /^\\([^.]+)\.(.+)$/.exec(e); must(tagXml(programBody(x, p) || '', t), 'program tag exists: ' + e); }
  x = insertBefore(x, '</ParameterConnections>', pcs.map(([a, b]) => '<ParameterConnection EndPoint1="' + a + '" EndPoint2="' + b + '"/>').join('\n') + '\n', '</ParameterConnections>');
  // unconnected by design: the vision results, the robot interlock and the clear-of-station output until the vision station and the robot exist (the L2S14 precedent)
  const SOFT = new Set(['q_ActuatorsSafe', 'q_StationComplete', 'q_Pause', 'q_AlarmActive', 'q_WarningActive', 'q_AutoMode', 'q_AutoStopped', 'q_StartOK',
    'i_VisionPassedA', 'i_VisionFailedA', 'i_VisionPassedB', 'i_VisionFailedB', 'i_RobotClearOfVisionStation', 'q_ClearOfVisionStation']);
  for (const p of [UNL.PROG, PLACE.PROG]) for (const m of (programBody(x, p).match(/<Tag Name="(i_|q_)[^"]+"[^>]*Usage="(Input|Output)"/g) || [])) { const n = /Name="([^"]+)"/.exec(m)[1]; if (!SOFT.has(n)) must(ends.includes('\\' + p + '.' + n) || x.includes('EndPoint1="\\' + p + '.' + n + '"') || x.includes('EndPoint2="\\' + p + '.' + n + '"'), 'parameter connected: ' + p + '.' + n); }
  log.push('parameter connections: ' + pcs.length + ' (a22; VB8 out 0.2-0.7, 1.0-1.1; in 0.1, 0.2, 1.1); vision results, robot interlock and q_ClearOfVisionStation unconnected until the vision station and the robot exist; TC_PalletPlace reads p_PalletLoaded / p_PnpClearOfPlace directly');
}

// ═══ 5. proof: everything else as stamped ════════════════════════════════════
{
  const EDITED = new Set(['Supervisor', 'Alarms', PLACE.PROG]);
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!EDITED.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [VB8 + '_IN', VB8 + '_OUT', AX_FROM, 'g_L2StationList', 'MotionGroup']) must(tagXml(x, n) === tagXml(base, n), 'tag changed: ' + n);
  for (const n of [VB8, SD_FROM, 'sd21_L1Indexer', 'fd09_TCInfeedConveyor']) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  must(programBody(x, 'MapInputs') === programBody(base, 'MapInputs') && programBody(x, 'MapOutputs') === programBody(base, 'MapOutputs'), 'maps unchanged (a servo drive is not CPS-mapped)');
  must(countOf(x, '<ParameterConnection ') === countOf(base, '<ParameterConnection ') + pcs.length, 'parameter connection count');
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/<Modules>[\s\S]*<\/Modules>/, '').replace(/<ParameterConnections>[\s\S]*<\/ParameterConnections>/, '').replace(/<Tasks>[\s\S]*<\/Tasks>/, '').replace(/<Tags>[\s\S]*?<\/Tags>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing else changed');
  log.push('untouched: ' + (names.length - EDITED.size) + ' programs byte-identical to the stamp; TC_PalletPlace differs only in the two handshake rungs and the two input tags; Supervisor / Alarms take the program');
}

// ═══ 6. write + gates ════════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
for (const n of NEW) must(countOf(x, '<Program Name="' + n + '"') === 1 && countOf(x, '<ScheduledProgram Name="' + n + '"/>') === 1, n + ' scheduled once');
must(countOf(x, '<Tag Name="' + AX + '"') === 1 && countOf(x, '<Module Name="' + SD + '"') === 1, 'hardware once');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
fs.writeFileSync(path.join(PROGDIR, '..', 'controller', 'Tasks.xml'), (/<Tasks>[\s\S]*?<\/Tasks>/.exec(x) || [''])[0]);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, UNL.PROG + '.xml'), path.join(PROGDIR, PLACE.PROG + '.xml')]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS') + '\n' + lint.out.trim().split('\n').slice(-30).map((l) => '    ' + l).join('\n'));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine + template AOIs: ' + eng.out.trim().split('\n').slice(-2).join(' | '));
must(eng.code === 0, 'applyStateEngine');
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict) || process.argv.includes('--verbose')) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW|warn/i.test(l)).slice(0, 80).join('\n'));
const g = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (g.code === 0 ? 'pass' : 'FAIL') + ' - ' + g.out.trim().split('\n').pop());
must(lint.code === 0 && /PASS/.test(verdict) && g.code === 0, 'a gate failed; nothing delivered');
if (DRY) { console.log('--dry: nothing delivered'); process.exit(0); }

// ═══ 7. deliver + stamp ══════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ 8. cover note inputs + document ═════════════════════════════════════════
{
  const rep = (s, a, b, what) => { must(s.split(a).length === 2, 'anchor not found once: ' + what); return s.replace(a, () => b); };
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', frontF = OUT + '/' + JOB + '_CoverNote_front.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8'), fr = fs.readFileSync(frontF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>TC_UnloadPNP</b>, build 3 of 3 for the transfer conveyor. One head on <code>a22_TCHorizontal</code> / <code>sd22_TCHorizontal</code> (.40, the a15 pair cloned) with five positions Pick, Reject, Storage A, Storage B, Place; a Z axis, a nest opener and two gripper sets on VB8 valves 2&ndash;5 with the BOM&rsquo;s IN 1 CH1 / CH2 sensors and the Part In Storage Fixture sensor (IN 2 CH1). It waits at Reject until the vision station reports both parts and the robot is clear, picks both, lifts out and sorts by the results: both good go into the pallet raised at the place end; a failed part is dropped in the bin at height; the good one of a pair goes into the storage fixture, or the stored part is picked back up so the pallet always gets two good parts; after a place it goes straight to the pick when parts are ready, else to Reject. The L2S11 head form with one head and no tracking (S05 servo, S03 pneumatics, the S04 Initialized / re-entry rule: initialization only with no part held, a held part restarts by what it holds, every held-part latch also drops on the gripper opened bit). Vision results (<code>i_VisionPassedA / FailedA / PassedB / FailedB</code>), the robot interlock and <code>q_ClearOfVisionStation</code> are declared and unconnected until the vision station and the robot exist. <b>TC_PalletPlace</b> now reads <code>\\TC_UnloadPNP.p_PalletLoaded</code> / <code>p_PnpClearOfPlace</code> directly in R01 (Jason, Dec 3); its two input parameters are gone, nothing else in it changes (ask 72 closed). Supervisor polls it, EIP node 44, Alarm[46] (array 47). Shape checker 0, import simulation PASS, regression pass; 44 programs byte-identical to 0.19.2 (TC_PalletPlace, Supervisor and Alarms are the three that change).</td><td>Jason, ' + SHORT + ': &ldquo;For 1163, build TC_UnloadPNP next.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'head row');
  }
  fr = rep(fr, 'the Place Pallet Lift raises it for the unload pick and place (build 3)', 'the Place Pallet Lift raises it for <b>TC_UnloadPNP</b>, which loads two good macaroni from the vision station (a failed part goes to the bin, the good one of a pair is kept in the storage fixture for the next pallet)', 'front pallet loop row');
  meta[UNL.PROG] = {
    title: 'TC_UnloadPNP &ndash; Transfer conveyor unload pick and place (vision station to pallet, reject bin, storage fixture)',
    does: 'Takes the two inspected macaroni out of the vision station and loads them into the pallet raised at the place end. It waits at Reject until both parts have a result (Passed or Failed per part) and the robot is clear, moves to Pick, lowers, closes both grippers and lifts out, remembering which part failed. Both good: X to Place with the nest opener extending, waits for the pallet, lowers, retracts the opener to lock the parts in, opens, lifts (p_PalletLoaded), then straight back to Pick when the next parts are ready and the robot is clear, else to Reject. Any failed: X to the bin, the failed gripper opens at height; both failed = cycle complete. One good part: with the storage fixture empty the head puts that gripper over the fixture, lowers, locks the part in and opens; with a part already stored it puts the empty gripper over the fixture, takes the part and places both. Runs on its own, no nest tracking.',
    devices: 'X Axis &ndash; a22_TCHorizontal on sd22_TCHorizontal 10.68.167.40 (2198-C1004-ERS, TLP-A070-040; a15 / sd15 cloned), HMI_XAxis positions 0 Pick, 1 Reject, 2 Storage A, 3 Storage B, 4 Place &middot; Z Axis &ndash; VB8 valve 2, retracted sensor (IN 1 CH1), 300 ms extend &middot; Nest Opener &ndash; valve 3, retracted sensor (IN 1 CH2), 100 ms extend; unlocks the pallet nests and the storage fixture &middot; Gripper Set A / B &ndash; valves 4 / 5, no sensors, 100 ms each way &middot; Part In Storage Fixture &ndash; IN 2 CH1, debounced &middot; Vision results &ndash; i_VisionPassedA / i_VisionFailedA / i_VisionPassedB / i_VisionFailedB (unconnected) &middot; Robot &ndash; i_RobotClearOfVisionStation in, q_ClearOfVisionStation out (unconnected)',
    notes: 'StaNum 11 for the OpStatus reads and the alarm prefix; Lockout = both L2S11 sides locked out. Memories: HoldingA / HoldingB (set at the lift-out, cleared on the open state or the gripper opened bit), BadA / BadB (the Failed bit at the lift-out, cleared when the gripper opens), StorageGripperB (which gripper works the fixture: the good one when storing, the empty one when taking back). State 4 re-enters by what is held: Z down &rarr; 16 lift; both good &rarr; 19; any failed &rarr; 40; one good &rarr; 46 or 64 by the fixture sensor. Initialization runs only with no part held: Z up, grippers open, opener retracted, X to Reject. q_ClearOfVisionStation = Z retracted (raw) and X parked at Reject, Storage A, Storage B or Place &ndash; never at Pick. p_PalletLoaded is latched once both grippers open on the pallet and held until the place end lowers the lift; p_PnpClearOfPlace is the raw Z retracted sensor. Warnings: waiting for inspection results, for the robot clear, for a pallet at the place (30 s). Sealed faults: Z and opener moves (TubeFeed form, 5 s / 1 s), X moves 10 s. The sensorless grippers have no fault of their own. State 19 shares one timer between the X-at-Place fault and the pallet warning; the later rung (30 s) wins.',
    extra: { Form: 'L2_S11_MacaroniLoadPNP with one head and no tracking (S05_ServoPNP one axis, S03 pneumatics, the S04_SpikePNP Initialized / re-entry form) + the TC_PalletPlace self-actuated block, by scripts/lib/tc/unloadPnp.cjs', Logic: '6 &ndash; Jason&rsquo;s Dec 1 answers (asks 1&ndash;7e) as given; the result memories, the storage gripper selector, the handshake latch and the fault times are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (TC build 3 section), TC3_readiness_2026-12-03.md, TC_UnloadPNP_plan.json, DL_TransferConveyor_L2S11_proposal_2026-12-02.md', Ask: '77, 78, 79, 80, 81' },
  };
  must(meta[PLACE.PROG], 'TC_PalletPlace meta');
  meta[PLACE.PROG].does = meta[PLACE.PROG].does.replace('the pick and place loads it (i_PalletLoaded) and clears (i_PnpClearOfPlace)', 'the pick and place loads it (\\TC_UnloadPNP.p_PalletLoaded) and clears (\\TC_UnloadPNP.p_PnpClearOfPlace, read directly in R01)');
  must(meta[PLACE.PROG].does.includes('read directly in R01'), 'TC_PalletPlace meta does updated');
  meta[PLACE.PROG].extra.Ask = '71, 73, 74, 75, 76';
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  bk = bk.replace(/<tr><td>72<\/td><td>[\s\S]*?<\/td><td>Jason<\/td><\/tr>/, () => row(72, 'Closed Dec 3 (0.20): TC_PalletPlace reads <code>\\TC_UnloadPNP.p_PalletLoaded</code> and <code>p_PnpClearOfPlace</code> directly in R01; the two input parameters are gone.', '&ndash;'));
  must(bk.includes('Closed Dec 3 (0.20)'), 'ask 72 closed');
  must(/<tr><td>76<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk) && !bk.includes('<tr><td>77</td>'), 'ask 76 is the last row');
  bk = bk.replace(/(<tr><td>76<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n' + [
    row(77, 'TC_UnloadPNP declares the vision results <code>i_VisionPassedA</code> / <code>i_VisionFailedA</code> / <code>i_VisionPassedB</code> / <code>i_VisionFailedB</code>, the robot interlock <code>i_RobotClearOfVisionStation</code> and the output <code>q_ClearOfVisionStation</code> unconnected until the vision station and the robot exist (ask 2); until then the head waits at Reject (warning after 30 s). To run the loop before then, set one result bit per part and the robot-clear bit in Studio; the result bits must drop once the head has lifted out (7d) or the next pick starts at once.', 'Jason'),
    row(78, '<code>HMI_XAxis</code> positions Pick / Reject / Storage A / Storage B / Place are 0: set them in Studio; a22 / sd22 carry the a15 axis configuration (same drive and motor), CE tunes. Delays: Z extend 300 ms, grippers 100 ms, opener 100 ms. Faults: Z 5 s, opener 1 s, X moves 10 s; waiting for inspection results, for the robot clear and for a pallet at the place are 30 s warnings. State 19 (X to Place, then wait for the pallet) has one timer: the pallet warning sets it to 30 s, so the X-at-Place fault also takes 30 s there. Adjust to the real moves.', 'Jason'),
    row(79, 'Sorting as built: the Failed bits are remembered per gripper at the lift-out (BadA / BadB) because the vision bits drop once the head is out; a held part restarts by what is held (both good &rarr; Place, any failed &rarr; the bin, one good &rarr; the fixture by its sensor). The gripper that works the fixture is remembered (StorageGripperB): the good one when storing, the empty one when taking the part back; the fixture is unlocked by the same nest opener as the pallet, extended while X travels and retracted before the gripper opens. Rejects open at height over the bin. Say if a different order is wanted.', 'Jason'),
    row(80, 'The four transfer conveyor programs share station 11: alarm prefix &ldquo;L2S11 Macaroni Load:&rdquo;, lockout = both L2S11 sides locked out, single step on its bits. Say if the unload end should carry its own name on the HMI.', 'Jason'),
    row(81, 'a22 was reserved for the L1S1 feed axis in the L1 plan; your Dec 2 answer (ask 22) gives a22 / sd22 to the transfer conveyor, so the L1S1 feed takes the next free axis number when it is built.', 'Jason'),
  ].join('\n') + '\n</table>');
  fs.writeFileSync(headF, h); fs.writeFileSync(frontF, fr); fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const cfgF = B + '/intake.json', cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
  if (cfg.title.endsWith('Transfer Conveyor Pick, Place and Return')) { cfg.title = cfg.title.replace(/Transfer Conveyor Pick, Place and Return$/, 'Transfer Conveyor Pick, Place, Return and Unload PNP'); fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 2) + '\n'); }
  const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
  const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', frontF, '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
  console.log(s.out.trim().split('\n').slice(-1).join('\n')); must(s.code === 0, 'sequenceOfOperation');
  const docx = D + '/' + M + '_CoverNote.docx';
  const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8' });
  const wout = (w.stdout || '') + (w.stderr || '');
  console.log(wout.trim().split('\n').slice(-2).join('\n'));
  must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
  fs.copyFileSync(docx, H_ + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note stamped _v' + VERSION + '_' + ISO);
}

// ═══ 9. plan files on the share ══════════════════════════════════════════════
{
  const exF = PLAN + '/station-examples.json', ex = JSON.parse(fs.readFileSync(exF, 'utf8'));
  ex[UNL.PROG] = ex[UNL.PROG] || { example: 'L2_S11_MacaroniLoadPNP with one head and no tracking (S05_ServoPNP one axis + S03_PartLoad pneumatics + the S04_SpikePNP Initialized / re-entry form) + the TC_PalletPlace self-actuated block', reference: 'DL_TransferConveyor_L2S11_proposal_2026-12-02.md rev 3, asks 1-7e, 22' };
  fs.writeFileSync(exF, JSON.stringify(ex, null, 1) + '\n');
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('## TC_UnloadPNP (0.20')) {
    nc = nc.trimEnd() + '\n\n## TC_UnloadPNP (0.20, transfer conveyor build 3 of 3, 2026-12-03)\n| Item | Name |\n|---|---|\n' +
      '| Program | `TC_UnloadPNP`; self-actuated, StaNum 11 for the OpStatus reads, Lockout = both sides, no tracking writes, alarm prefix L2S11 |\n' +
      '| X axis | `a22_TCHorizontal` / `sd22_TCHorizontal` 10.68.167.40 (a15 / sd15 cloned; the L1 plan\'s a22 L1S1 reservation moves to the next free number); `HMI_XAxis.Parameters.Positions` 0 Pick, 1 Reject, 2 Storage A, 3 Storage B, 4 Place (0, CE sets); ranges `XAxisPick / Reject / StorageA / StorageB / Place` |\n' +
      '| Valves (VB8) | 2 Z Axis (out 0.2 ext / 0.3 ret) · 3 Nest Opener (0.4 / 0.5) · 4 Gripper Set A (0.6 close / 0.7 open) · 5 Gripper Set B (1.0 / 1.1) |\n' +
      '| Inputs (VB8) | Z retracted in 0.1 · Nest Opener retracted 0.2 · Part In Storage Fixture 1.1 (debounced On / Off) |\n' +
      '| Unconnected | `i_VisionPassedA` `i_VisionFailedA` `i_VisionPassedB` `i_VisionFailedB` (vision station), `i_RobotClearOfVisionStation` (robot), `q_ClearOfVisionStation` (to the robot: Z retracted raw and X parked at Reject / Storage A / Storage B / Place) |\n' +
      '| Memories | `HoldingA / HoldingB` (OTL 16, OTL 73 for the taken gripper; OTU 28, 43 on a bad one, 55 on the stored one, gripper opened) · `BadA / BadB` (OTL 16 from the Failed bits, OTU gripper opened) · `StorageGripperB` (OTL / OTU at 46 / 64) · `p_PalletLoaded` (OTL 31 after both grippers opened, OTU p_PalletReadyForPlace off) |\n' +
      '| Delays | Z 300 ms, grippers 100 ms, opener 100 ms; faults Z 5 s, opener 1 s, X moves 10 s; inspection / robot / pallet waits 30 s warnings |\n\n' +
      '### Parameters others read\n| Program | Parameter | Read by |\n|---|---|---|\n' +
      '| TC_UnloadPNP | `p_PalletLoaded`, `p_PnpClearOfPlace` | TC_PalletPlace R01, direct references (its `i_PalletLoaded` / `i_PnpClearOfPlace` are gone) |\n' +
      '| TC_PalletPlace | `p_PalletReadyForPlace`, `p_PlaceSafeForPnp` | TC_UnloadPNP R01, direct references |\n' +
      '| TC_UnloadPNP | `q_AutoMode q_AutoStopped q_StartOK q_AlarmActive q_WarningActive p_CycleTime` | Supervisor, Alarms |\n' +
      '| Supervisor | EIP node 44 sd22; Alarm[46]; array 47; node count 45 |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  let led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | TC_UnloadPNP (TC build 3 of 3), sd22 / a22, TC_PalletPlace handshake re-pointed, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('plan files: station-examples.json, NAMES_CONTRACT (TC build 3 section), cost_ledger.md\ndone: v' + VERSION);
}
