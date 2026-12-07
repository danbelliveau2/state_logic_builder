#!/usr/bin/env node
'use strict';
/**
 * build1163TC4.cjs — 1163 v0.21: TC_MacaroniVerify (the DLD Macaroni Forming Verify station) on the v0.20.2 stamp.
 *
 *   node scripts/build1163TC4.cjs [--dry] [--version 0.21]
 *
 *   TC_MacaroniVerify (scripts/lib/tc/macaroniVerify.cjs): the robot loads two macaroni, the flipper slide extends, both grippers close,
 *   both rotaries turn the parts to orientation 2, the grippers open, the slide retracts, camera 2 of cam01_L1Inspections (Keyence CV-X400)
 *   is triggered and the results latched as publics for TC_UnloadPNP, which unlatch once its head has been in the fixture and is clear
 *   again (Jason, 2026-12-07). Valve bank not configured: the pneumatic points and the robot bits are parameters, unconnected (the L2S14
 *   precedent); the six camera parameters connect to their elements of cam01_L1Inspections_IN / _OUT, which MapInputs / MapOutputs now
 *   copy from the module. TC_UnloadPNP reads the results directly (its four i_Vision inputs go). Supervisor, Alarms and the schedule take
 *   the program; Supervisor watches the camera's EIP node. Then gates, deliver, stamp, cover note, plan files.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, countOf, rep1, moduleXml, alarmElemL5K, alarmElemDec } = H;
const MV = require('./lib/tc/macaroniVerify.cjs');
const UNL = require('./lib/tc/unloadPnp.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const BASE = H_ + '/1163_Haemonetics_v0.20.2_2026-12-04.L5X';
const V53 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const M = '1163_Haemonetics', JOB = '1163', SHORT = 'Dec 7';
const VERSION = (() => { const i = process.argv.indexOf('--version'); return i >= 0 ? process.argv[i + 1] : '0.21'; })();
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const log = [];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const commentIs = (tag, op, c) => new RegExp('<Comment Operand="' + esc(op) + '">\\r?\\n<!\\[CDATA\\[' + esc(c) + '\\]\\]>').test(tag); // Jason's export is CRLF
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const v = fs.readFileSync(V53, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const S04 = programBody(x, 'L2_S04_SpikePNP') || fail('L2_S04_SpikePNP');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); const m = H.progRe(prog).exec(x); x = x.slice(0, m.index) + b + x.slice(m.index + m[0].length); };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };

// ═══ hardware (BOM 1163-DLD-000; cam01_L1Inspections from Jason's 0.20.2; Jason 2026-12-07 asks 82-88) ═══
const STA = 11, PREFIX = 'L2S11 Macaroni Load: ';
const CAM = 'cam01_L1Inspections', CAM_IN = CAM + '_IN', CAM_OUT = CAM + '_OUT';
const V_ = '\\' + MV.PROG + '.', U_ = '\\' + UNL.PROG + '.';
{
  must(tagXml(S01, 'StateDurationHistory'), 'S01 is a 5.1 program');
  must(tagXml(S04, 'ConsecFails'), 'S04 carries ConsecFails');
  must(countOf(x, '<Module Name="' + CAM + '"') === 1 && countOf(x, '<Tag Name="' + CAM_IN + '"') === 1 && countOf(x, '<Tag Name="' + CAM_OUT + '"') === 1, 'camera module and tags present');
  must(moduleXml(x, CAM).includes('Dimensions="124"') && tagXml(x, CAM_IN).includes('DataType="DINT" Dimensions="124"'), 'camera data DINT[124]');
  for (const [op, c] of [['[0].9', 'READY2'], ['[0].17', 'ACK2'], ['[1].10', 'Tool Judge Value10'], ['[1].11', 'Tool Judge Value11'], ['[4]', 'Total Count']]) must(commentIs(tagXml(x, CAM_IN), op, c), 'camera IN ' + op + ' is ' + c);
  must(commentIs(tagXml(x, CAM_OUT), '[0].9', 'TRG2'), 'camera OUT [0].9 is TRG2');
  must(!x.includes(CAM + ':I') && !x.includes(CAM + ':O'), 'camera not mapped yet');
  must(programBody(x, UNL.PROG) && !programBody(x, MV.PROG), 'TC_UnloadPNP present, TC_MacaroniVerify absent');
  for (const n of ['i_VisionPassedA', 'i_VisionFailedA', 'i_VisionPassedB', 'i_VisionFailedB']) must(tagXml(programBody(x, UNL.PROG), n) && !x.includes(U_ + n + '"'), UNL.PROG + '.' + n + ' declared and never connected');
}

// ═══ 1. programs ═════════════════════════════════════════════════════════════
const mv = MV.build({ S01, S04, PREFIX, STA });
fs.mkdirSync(PROGDIR, { recursive: true });
{
  must(!/\bDL_|Spike|Soft ?Cap|Funnel|Payout|PickLift|PickQueue|PalletAtPick|XAxis|NestOpener/.test(mv), MV.PROG + ' carries no other station words');
  must(countOf(mv, 'MOVE(' + STA + ',StaNum)') === 1 && !/p_Data\.Nest\[|q_StationComplete|CycleStation|OTL\(\\L2_Tracking|StaNumPre|NestNum/.test(mv), 'self-actuated: StaNum 11, no tracking writes');
  must(mv.includes('State_Engine_128Max(StateEngine,Control,Status,StateHistory,StateDurationHistory);'), 'state engine 5.1 call');
  must(countOf(mv, 'XIC(CycleRunning)XIC(Lockout)MOVE(99,Control.StateReg);') === 1 && countOf(mv, 'XIC(Status.State[99]) XIO(CycleRunning)') === 1, 'lockout entry and exit');
  must(mv.includes('XIC(' + U_ + 'q_ClearOfVisionStation)OTE(PnpClear);'), 'reads the PNP clear-of-station output directly (Jason, ask 86)');
  must(countOf(mv, 'OTL(p_VisionPassedA)') === 1 && countOf(mv, 'OTU(p_VisionPassedA)') === 2, 'results latched once, unlatched at the trigger and on the PNP leaving');
  must(/XIC\(PnpInFixture\) XIC\(PnpClear\) OTU\(p_VisionPassedA\)/.test(mv), 'unlatch on q_ClearOfVisionStation returning');
  must(mv.includes('NE(i_CameraTotalCount,CameraTotalCountPre)'), 'results read on the total count changing (Jason, ask 83)');
  must(/XIC\(i_CameraPassA\) OTL\(p_VisionPassedA\) ,XIO\(i_CameraPassA\) OTL\(p_VisionFailedA\)/.test(mv), 'pass / fail from one judgment bit per part');
  must(!/Command Request|ErrorReset|i_CameraError|ExecCond/.test(mv), 'no program select, no error reset (camera 1 owns it)');
  must(countOf(mv, 'MOVE(1,Alarm[') === 1 && /MOVE\(1,Alarm\[0\]\.Severity\)/.test(mv), 'one warning: the robot load');
  for (let i = 0; i < 13; i++) must(countOf(mv, 'OTE(Alarm[' + i + '].Active)') === 1 && countOf(mv, 'ONS(AlarmONS.' + i + ')') === 1, 'alarm ' + i + ' wired once');
  must(!mv.includes('Alarm[13]'), 'no alarm 13');
  must(!/AlarmTimer(CloseGripper|OpenGripper|Gripper)/.test(mv), 'no fault on the sensorless grippers (Oct 19 rule)');
  must(countOf(mv, 'GT(ConsecFails.Count,ConsecFails.Setpoint)') === 1 && countOf(mv, 'MOVE(0,ConsecFails.Count)') === 2, 'ConsecFails: sealed alarm, cleared on two passes and on the active alarm');
  for (const m of mv.matchAll(/HMI_Momentary\.(\d+)\)/g)) must(mv.includes('<Comment Operand=".' + m[1] + '">'), 'momentary bit ' + m[1] + ' commented');
  must(!/i_Vision|q_Vision/.test(mv), 'results are publics');
  must(mv.includes('OTE(q_FixtureReadyForLoad);') && mv.includes('OTE(q_CameraTrigger);'), 'device-facing outputs are q_ parameters (Jason, ask 88)');
}
x = insertBefore(x, '</Programs>', mv + '\n', '</Programs>');
fs.writeFileSync(path.join(PROGDIR, MV.PROG + '.xml'), mv);
// TC_UnloadPNP, Jason's 0.20.1 program as stamped: the four i_Vision tags go, the twelve references in four rungs read the publics (ask 86 / 2026-12-03 rule)
let unl;
{
  const stamped = programBody(x, UNL.PROG);
  unl = stamped;
  for (const n of ['i_VisionPassedA', 'i_VisionFailedA', 'i_VisionPassedB', 'i_VisionFailedB']) { const t = tagXml(unl, n) || fail(n); const re = new RegExp(esc(t) + '\\r?\\n'); must(countOf(unl, t) === 1 && re.test(unl), n + ' tag once'); unl = unl.replace(re, ''); }
  for (const n of MV.VIS) { const i = 'i_' + n.slice(2); must(countOf(unl, i) === 3, i + ' referenced three times (R01 once, R03 twice)'); unl = unl.split(i).join(V_ + n); }
  must(countOf(unl, V_ + 'p_Vision') === 12 && !unl.includes('i_Vision'), 'twelve direct references');
  // the generator with VISION says the same rungs (tag order and data are Studio's, as the 0.20.1 proof notes)
  const gen = UNL.build({ S01, S05, PREFIX, STA, VISION: V_ });
  const rt = (b, rn) => rungList(getRoutine(b, rn) || fail(rn)).map(rungText);
  for (const rn of ['R00_Main', 'R01_Inputs', 'R02_StateTransitions', 'R03_StateLogic', 'R04_XAxisServo', 'R20_Alarms']) { const a = rt(unl, rn), b = rt(gen, rn); must(a.length === b.length && a.every((t, i) => t === b[i]), UNL.PROG + '/' + rn + ' equals the generator with VISION'); }
  must(!tagXml(gen, 'i_VisionPassedA') && countOf(gen, V_ + 'p_Vision') === 12, 'generator with VISION drops the inputs');
  replaceProgram(UNL.PROG, unl);
  fs.writeFileSync(path.join(PROGDIR, UNL.PROG + '.xml'), unl);
}
for (const [name, xml] of [[MV.PROG, mv], [UNL.PROG, unl]]) log.push('program ' + name + ': ' + rungList(xml).length + ' rungs, ' + (xml.match(/<Tag Name=/g) || []).length + ' tags, ' + (xml.match(/OT[LU]\(/g) || []).length + ' latches');
const NEW = [MV.PROG];

// ═══ 2. MapInputs / MapOutputs: the camera module copied to its controller tags (Jason, 2026-12-07) ═══
editRoutine('MapInputs', 'R01_Logic', (r) => { let n = 0; const out = r.map((rg) => { const t = rungText(rg); if (!t.includes('CPS(vb08_MainAssembly:I,vb08_MainAssembly_IN,1) ];')) return rg; n++; return setRungText(rg, rep1(t, 'CPS(vb08_MainAssembly:I,vb08_MainAssembly_IN,1) ];', 'CPS(vb08_MainAssembly:I,vb08_MainAssembly_IN,1) ,CPS(' + CAM + ':I.Data,' + CAM_IN + ',124) ];', 'MapInputs CPS')); }); must(n === 1, 'MapInputs branch rung once'); return out; });
editRoutine('MapOutputs', 'R01_Logic', (r) => { let n = 0; const out = r.map((rg) => { const t = rungText(rg); if (!t.includes('CPS(vb08_MainAssembly_OUT,vb08_MainAssembly:O,1) ];')) return rg; n++; return setRungText(rg, rep1(t, 'CPS(vb08_MainAssembly_OUT,vb08_MainAssembly:O,1) ];', 'CPS(vb08_MainAssembly_OUT,vb08_MainAssembly:O,1) ,CPS(' + CAM_OUT + ',' + CAM + ':O.Data,124) ];', 'MapOutputs CPS')); }); must(n === 1, 'MapOutputs branch rung once'); return out; });
log.push('MapInputs / MapOutputs: ' + CAM + ':I.Data -> ' + CAM_IN + ', ' + CAM_OUT + ' -> ' + CAM + ':O.Data (CPS, 124 DINT)');

// ═══ 3. supervisor, alarms, schedule ═════════════════════════════════════════
editRoutine('Supervisor', 'R01_Inputs', (r) => r.map((rg) => {
  const t = rungText(rg);
  if (/OTE\(AllSMInAuto\);$/.test(t)) return setRungText(rg, t.replace('OTE(AllSMInAuto);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoMode)').join('') + 'OTE(AllSMInAuto);'));
  if (/OTE\(MachineStopped\);$/.test(t)) return setRungText(rg, t.replace('OTE(MachineStopped);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoStopped)').join('') + 'OTE(MachineStopped);'));
  if (t.includes('XIC(' + U_ + 'q_StartOK)')) return setRungText(rg, rep1(t, 'XIC(' + U_ + 'q_StartOK)', 'XIC(' + U_ + 'q_StartOK)' + NEW.map((n) => 'XIC(\\' + n + '.q_StartOK)').join(''), 'Supervisor StartOK'));
  return rg;
}));
for (const n of NEW) must(countOf(programBody(x, 'Supervisor'), '\\' + n + '.q_') === 3, 'Supervisor polls ' + n + ' three times');
const eipNodes = [[CAM + 'EIP', CAM, 'Loss Of L1 Inspections Vision Controller EIP', 'sd22_TCHorizontalEIP']];
const NODE0 = 45, ALARM0 = 47, ALARM_WAS = 47, ALARM_N = 48;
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
  must(msgs[ALARM_WAS - 1] === 'Loss Of Transfer Conveyor Horizontal Servo EIP Communications', 'last Supervisor alarm as stamped');
  eipNodes.forEach(([, , msg], j) => { must(msgs[ALARM0 + j] === '', 'Supervisor Alarm[' + (ALARM0 + j) + '] free'); msgs[ALARM0 + j] = msg + ' Communications'; });
  const head = al.slice(0, al.indexOf('<Data Format="L5K">')).replace('Dimensions="' + ALARM_WAS + '"', 'Dimensions="' + ALARM_N + '"');
  al = head + '<Data Format="L5K">\n<![CDATA[[' + msgs.map(alarmElemL5K).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="AlarmData" Dimensions="' + ALARM_N + '">\n' + msgs.map((s, i) => alarmElemDec(i, s)).join('\n') + '\n</Array>\n</Data>\n</Tag>';
  sup = replaceTagIn(sup, 'Alarm', al);
  replaceProgram('Supervisor', sup);
  log.push('Supervisor: one more program polled, EIP node ' + NODE0 + ' (' + CAM + '), Alarm[' + ALARM0 + '], array ' + ALARM_N + ', node count ' + (NODE0 + eipNodes.length));
}
editRoutine('Alarms', 'R01_Logic', (r) => r.map((rg) => {
  const t = rungText(rg);
  if (t.endsWith('OTE(p_NoMachineFaults);')) return setRungText(rg, t.replace('OTE(p_NoMachineFaults);', NEW.map((n) => 'XIO(\\' + n + '.q_AlarmActive)').join('') + 'OTE(p_NoMachineFaults);'));
  if (t.endsWith('OTE(p_NoMachineWarnings);')) return setRungText(rg, t.replace('OTE(p_NoMachineWarnings);', NEW.map((n) => 'XIO(\\' + n + '.q_WarningActive)').join('') + 'OTE(p_NoMachineWarnings);'));
  return rg;
}));
for (const n of NEW) must(countOf(programBody(x, 'Alarms'), '\\' + n + '.q_') === 2, 'Alarms roll-up ' + n);
must(/<ScheduledProgram Name="TC_UnloadPNP"\/>\s*<ScheduledProgram Name="Production"\/>/.test(x), 'schedule: TC_UnloadPNP before Production');
x = insertBefore(x, '<ScheduledProgram Name="Production"/>', NEW.map((n) => '<ScheduledProgram Name="' + n + '"/>\n').join(''), 'MainTask schedule');

// ═══ 4. parameter connections: camera 2 of cam01_L1Inspections, one element per parameter (Jason, 2026-12-07) ═══
const pcs = [
  [V_ + 'q_CameraTrigger', CAM_OUT + '[0].9'],
  [CAM_IN + '[0].9', V_ + 'i_CameraReady'], [CAM_IN + '[0].17', V_ + 'i_CameraTriggerAck'],
  [CAM_IN + '[1].10', V_ + 'i_CameraPassA'], [CAM_IN + '[1].11', V_ + 'i_CameraPassB'], [CAM_IN + '[4]', V_ + 'i_CameraTotalCount'],
];
{
  const ends = pcs.flat();
  must(new Set(ends).size === ends.length, 'duplicate endpoint');
  for (const e of ends) must(!x.includes('EndPoint1="' + e + '"') && !x.includes('EndPoint2="' + e + '"'), 'endpoint already connected: ' + e);
  for (const e of ends) { const root = e.startsWith('\\') ? null : e.split(/[.[]/)[0]; if (root) must(countOf(x, '<Tag Name="' + root + '"') === 1, 'endpoint tag exists: ' + root); }
  for (const e of ends.filter((s) => s.startsWith('\\'))) { const [, p, t] = /^\\([^.]+)\.(.+)$/.exec(e); must(tagXml(programBody(x, p) || '', t), 'program tag exists: ' + e); }
  x = insertBefore(x, '</ParameterConnections>', pcs.map(([a, b]) => '<ParameterConnection EndPoint1="' + a + '" EndPoint2="' + b + '"/>').join('\n') + '\n', '</ParameterConnections>');
  // unconnected by design: the DLD valve bank is not configured and the robot module does not exist (the L2S14 precedent); TC_UnloadPNP's robot bits likewise
  const SOFT = new Set(['q_ActuatorsSafe', 'q_StationComplete', 'q_Pause', 'q_AlarmActive', 'q_WarningActive', 'q_AutoMode', 'q_AutoStopped', 'q_StartOK',
    'i_RobotClearOfVisionStation', 'q_ClearOfVisionStation',
    'i_FlipperSlideRetracted', 'q_ExtendFlipperSlide', 'q_RetractFlipperSlide',
    'i_FlipperRotaryAOrientation1', 'i_FlipperRotaryAOrientation2', 'q_FlipperRotaryAOrientation1', 'q_FlipperRotaryAOrientation2', 'q_CloseGripperA', 'q_OpenGripperA',
    'i_FlipperRotaryBOrientation1', 'i_FlipperRotaryBOrientation2', 'q_FlipperRotaryBOrientation1', 'q_FlipperRotaryBOrientation2', 'q_CloseGripperB', 'q_OpenGripperB',
    'i_RobotPartsLoaded', 'i_RobotClearOfFixture', 'q_FixtureReadyForLoad']);
  for (const p of [MV.PROG, UNL.PROG]) for (const m of (programBody(x, p).match(/<Tag Name="(i_|q_)[^"]+"[^>]*Usage="(Input|Output)"/g) || [])) { const n = /Name="([^"]+)"/.exec(m)[1]; if (!SOFT.has(n)) must(ends.includes('\\' + p + '.' + n) || x.includes('EndPoint1="\\' + p + '.' + n + '"') || x.includes('EndPoint2="\\' + p + '.' + n + '"'), 'parameter connected: ' + p + '.' + n); }
  log.push('parameter connections: ' + pcs.length + ' (camera 2: TRG2 out 0.9; READY2 in 0.9, ACK2 0.17, Tool Judge 10 / 11, Total Count [4]); the DLD pneumatics (DL1-DL5) and the robot bits unconnected until the valve bank and the robot exist; TC_UnloadPNP reads p_VisionPassed / Failed directly');
}

// ═══ 5. proof: everything else as stamped ════════════════════════════════════
{
  const EDITED = new Set(['Supervisor', 'Alarms', 'MapInputs', 'MapOutputs', UNL.PROG]);
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!EDITED.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [CAM_IN, CAM_OUT, 'vb08_MainAssembly_IN', 'g_L2StationList', 'MotionGroup']) must(tagXml(x, n) === tagXml(base, n), 'tag changed: ' + n);
  for (const n of [CAM, 'vb08_MainAssembly', 'sd22_TCHorizontal', 'sd21_L1Indexer']) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const diffRungs = (p) => { const a = rungList(programBody(base, p)).map(rungText), b = rungList(programBody(x, p)).map(rungText); must(a.length === b.length, p + ' rung count'); return a.filter((t, i) => t !== b[i]).length; };
  must(diffRungs('MapInputs') === 1 && diffRungs('MapOutputs') === 1, 'maps differ in the one CPS rung each');
  must(diffRungs(UNL.PROG) === 4, UNL.PROG + ' differs in the four result rungs');
  must(countOf(x, '<ParameterConnection ') === countOf(base, '<ParameterConnection ') + pcs.length, 'parameter connection count');
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/<Modules>[\s\S]*<\/Modules>/, '').replace(/<ParameterConnections>[\s\S]*<\/ParameterConnections>/, '').replace(/<Tasks>[\s\S]*<\/Tasks>/, '').replace(/<Tags>[\s\S]*?<\/Tags>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing else changed');
  must(x.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/<ParameterConnections>[\s\S]*<\/ParameterConnections>/, '').replace(/<Tasks>[\s\S]*<\/Tasks>/, '').replace(/ExportDate="[^"]*"/, '') === base.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/<ParameterConnections>[\s\S]*<\/ParameterConnections>/, '').replace(/<Tasks>[\s\S]*<\/Tasks>/, '').replace(/ExportDate="[^"]*"/, ''), 'controller tags and modules untouched');
  log.push('untouched: ' + (names.length - EDITED.size) + ' programs byte-identical to the stamp; TC_UnloadPNP differs in the four result rungs and the four input tags; MapInputs / MapOutputs in one CPS leg each; Supervisor / Alarms take the program');
}

// ═══ 6. write + gates ════════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
for (const n of NEW) must(countOf(x, '<Program Name="' + n + '"') === 1 && countOf(x, '<ScheduledProgram Name="' + n + '"/>') === 1, n + ' scheduled once');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
fs.writeFileSync(path.join(PROGDIR, '..', 'controller', 'Tasks.xml'), (/<Tasks>[\s\S]*?<\/Tasks>/.exec(x) || [''])[0]);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, MV.PROG + '.xml')]);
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
    h = rep(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>TC_MacaroniVerify</b>, the DLD Macaroni Forming Verify station. The robot loads two macaroni into the fixture and clears; the flipper slide extends, both parallel grippers close, both rotary actuators turn the parts to orientation 2, the grippers open, the slide retracts and camera 2 of <code>cam01_L1Inspections</code> (Keyence CV-X400) is triggered; the rotaries return to orientation 1 while the camera inspects. Passed / Failed per part (Tool Judge Value10 / 11, read when IN[4] Total Count changes) are latched as <code>p_VisionPassedA / FailedA / PassedB / FailedB</code> for <b>TC_UnloadPNP</b>, which now reads them directly in R01 and R03, four rungs (its four <code>i_Vision</code> inputs are gone); they unlatch once the unload head has been in the fixture and <code>q_ClearOfVisionStation</code> returns (Jason, Dec 7). <code>cam01_L1Inspections_IN / _OUT</code> are copied in MapInputs / MapOutputs and the six camera parameters connect to their elements (TRG2 out 0.9; READY2 in 0.9, ACK2 0.17, judgments 1.10 / 1.11, Total Count [4]). The DLD valve bank is not configured: the flipper slide (DL1, retracted sensor), rotaries A / B (DL2 / DL3, orientation 1 / 2 sensors) and grippers A / B (DL4 / DL5, no sensors) are parameters, unconnected, as are the robot bits <code>i_RobotPartsLoaded</code>, <code>i_RobotClearOfFixture</code> and <code>q_FixtureReadyForLoad</code>. S03 pneumatic forms, S04_PartVerify consecutive failures, the 837 S09 camera sequence on the CV-X PLC link. Supervisor polls it and watches the camera&rsquo;s EIP node 45, Alarm[47] (array 48). Shape checker 0, import simulation PASS, regression pass; 44 programs byte-identical to 0.20.2 (TC_UnloadPNP, MapInputs, MapOutputs, Supervisor and Alarms change).</td><td>Jason, ' + SHORT + ': &ldquo;I would like you to write the code for the Macaroni Forming Verify Station.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'head row');
  }
  fr = rep(fr, 'which loads two good macaroni from the vision station', 'which loads two good macaroni from the vision station (<b>TC_MacaroniVerify</b>: the robot loads two parts, the flipper turns them, camera 2 judges each one)', 'front vision station');
  meta[MV.PROG] = {
    title: 'TC_MacaroniVerify &ndash; Macaroni forming verify station (robot-loaded fixture, flipper, camera 2 of cam01_L1Inspections)',
    does: 'Waits for the robot to load two macaroni into the fixture and clear it, extends the flipper slide, closes both grippers, turns both parts to orientation 2, opens the grippers, retracts the slide and triggers camera 2 of the shared Keyence CV-X400; while the camera inspects the rotaries return to orientation 1. When the controller&rsquo;s Total Count changes, part A and part B are each latched Passed (its Tool Judge bit on) or Failed (off) as publics for TC_UnloadPNP; the results hold until the unload head has been in the fixture and is clear again, then drop. The robot is told the fixture is ready when it is empty and at rest with the unload head clear. Runs on its own, no nest tracking.',
    devices: 'Flipper Slide &ndash; SMC MXS25-30AT, DL1, retracted sensor D-M9PSAPC, 300 ms extend (unconnected) &middot; Flipper Rotary Actuator A / B &ndash; SMC MDSUB20-90D, DL2 / DL3, orientation 1 / 2 sensors D-S7P1SAPC / D-S7P2SAPC (unconnected) &middot; Flipper Parallel Gripper A / B &ndash; SCHUNK 0305521, DL4 / DL5, no sensors, 100 ms each way (unconnected) &middot; Camera 2 &ndash; Keyence CA-H500MX / CA-LAR50 / CA-DSR15 on cam01_L1Inspections 10.68.167.151: q_CameraTrigger &rarr; OUT[0].9 TRG2; i_CameraReady &larr; IN[0].9 READY2, i_CameraTriggerAck &larr; IN[0].17 ACK2, i_CameraPassA / B &larr; IN[1].10 / .11 Tool Judge Value10 / 11, i_CameraTotalCount &larr; IN[4] &middot; Robot &ndash; i_RobotPartsLoaded, i_RobotClearOfFixture in, q_FixtureReadyForLoad out (unconnected) &middot; Unload PNP &ndash; \\TC_UnloadPNP.q_ClearOfVisionStation read directly',
    notes: 'StaNum 11 for the OpStatus reads and the alarm prefix; Lockout = both L2S11 sides locked out. Gripper 1 = A, gripper 2 = B, rotary 1 / 2 with them (Jason, Dec 7). Results: at the trigger the previous results drop and the Total Count is remembered; at state 25 a changed count latches p_VisionPassedX (judge on) or p_VisionFailedX (judge off); PnpInFixture is set when the results are complete and the unload head enters (q_ClearOfVisionStation off) and the four results drop when it is clear again. Consecutive failures (ConsecFails, setpoint 3): a cycle with any failed part adds, two passed parts clear, the active alarm clears. Initialization: rotaries to orientation 1 with the grippers as they are, grippers open, slide retracted; a restart with parts in the fixture inspects again on the robot handshake (Jason, ask 85). No program select and no error reset: the camera 1 program owns Error Reset. Warning: waiting for the robot to load (30 s). Sealed faults: slide and rotaries (TubeFeed form, 5 s), rotary sensors / outputs misconfigured, camera ready and trigger acknowledge (2 s), camera results (5 s). The sensorless grippers have no fault of their own.',
    extra: { Form: 'S03_PartLoad pneumatics (one-sensor slide + extend delay, two-sensor rotaries, sensorless grippers by delay, TubeFeed faults) + S04_PartVerify ConsecFails + the 837 S09Control_SM_SUB camera sequence (ready, trigger, acknowledge, results) on the CV-X PLC link + the TC_UnloadPNP self-actuated block, by scripts/lib/tc/macaroniVerify.cjs', Logic: '6 &ndash; Jason&rsquo;s Dec 7 answers (asks 82&ndash;88) as given; the trigger held until ACK2, the ready check, the delays and the fault times are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (DLD section), DLD_MacaroniVerify_readiness_2026-12-07.md, DLD_MacaroniVerify_plan.json, C:\\1163 AI Code\\AI Inputs\\Macaroni Forming Verify (BOM I/O, two CAD views, S09Control_SM_SUB.L5X)', Ask: '89, 90, 91' },
  };
  must(meta[UNL.PROG], 'TC_UnloadPNP meta');
  meta[UNL.PROG].devices = rep(meta[UNL.PROG].devices, 'Vision results &ndash; i_VisionPassedA / i_VisionFailedA / i_VisionPassedB / i_VisionFailedB (unconnected)', 'Vision results &ndash; \\TC_MacaroniVerify.p_VisionPassedA / p_VisionFailedA / p_VisionPassedB / p_VisionFailedB, read directly in R01 and R03', 'TC_UnloadPNP meta devices');
  meta[UNL.PROG].extra.Ask = '78, 79, 80, 81';
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  bk = bk.replace(/<tr><td>77<\/td><td>[\s\S]*?<\/td><td>Jason<\/td><\/tr>/, () => row(77, 'Closed Dec 7 (0.21): TC_UnloadPNP reads <code>\\TC_MacaroniVerify.p_VisionPassedA</code> / <code>p_VisionFailedA</code> / <code>p_VisionPassedB</code> / <code>p_VisionFailedB</code> directly; the four input parameters are gone. <code>i_RobotClearOfVisionStation</code> and <code>q_ClearOfVisionStation</code> stay unconnected until the robot module exists.', '&ndash;'));
  must(bk.includes('Closed Dec 7 (0.21)'), 'ask 77 closed');
  must(/<tr><td>81<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk) && !bk.includes('<tr><td>82</td>'), 'ask 81 is the last row');
  bk = bk.replace(/(<tr><td>81<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n' + [
    row(82, 'Closed Dec 7: camera 2 judgments are Tool Judge Value10 (part A) and Value11 (part B); a part is Passed with its bit on, Failed with it off.', '&ndash;'),
    row(83, 'Closed Dec 7: results are read when IN[4] Total Count changes from its value at the trigger; no program select; the camera 1 program owns Error Reset. Built: TRG2 held until ACK2 (2 s fault), READY2 checked before the trigger.', '&ndash;'),
    row(84, 'Closed Dec 7: gripper 1 = A, gripper 2 = B, rotary 1 / 2 with them; part A is the part TC_UnloadPNP gripper A picks.', '&ndash;'),
    row(85, 'Closed Dec 7: the robot handshake is the only &ldquo;loaded&rdquo; signal; a restart with parts in the fixture inspects again. Initialization turns the rotaries to orientation 1 with the grippers as they are, then opens them and retracts the slide.', '&ndash;'),
    row(86, 'Closed Dec 7: the results unlatch on <code>\\TC_UnloadPNP.q_ClearOfVisionStation</code> &ndash; remembered dropping with the results complete (head in the fixture), the four publics drop when it returns.', '&ndash;'),
    row(87, 'Closed Dec 7: orientation 1 is the load / pick orientation; the rotate-back runs while the camera inspects (states 25 / 28).', '&ndash;'),
    row(88, 'Closed Dec 7: robot and camera signals are i_ / q_ parameters, each connected to one element; publics only program to program. cam01_L1Inspections_IN / _OUT are copied in MapInputs / MapOutputs.', '&ndash;'),
    row(89, 'The DLD valve bank is not configured: <code>q_ExtendFlipperSlide</code> / <code>q_RetractFlipperSlide</code> / <code>i_FlipperSlideRetracted</code> (DL1), <code>q_FlipperRotaryA/BOrientation1/2</code> and <code>i_FlipperRotaryA/BOrientation1/2</code> (DL2 / DL3), <code>q_Close/OpenGripperA/B</code> (DL4 / DL5) are declared and unconnected; connect them when the bank is assigned. The robot bits <code>i_RobotPartsLoaded</code>, <code>i_RobotClearOfFixture</code>, <code>q_FixtureReadyForLoad</code> wait for the robot module. The robot program should drop its parts-loaded bit once <code>q_FixtureReadyForLoad</code> falls (state 7); the station also refuses a new cycle while the previous results are still latched, so a held bit cannot re-inspect the same parts.', 'Jason / EE'),
    row(90, 'Delays and fault times seeded: slide extend 300 ms, grippers 100 ms, slide and rotary faults 5 s, camera ready / trigger acknowledge 2 s, camera results 5 s, robot load warning 30 s, ConsecFails setpoint 3. Adjust to the real moves.', 'Jason'),
    row(91, 'Supervisor now watches the camera&rsquo;s EIP node (45, Alarm[47]) like every other Ethernet device; say if the vision controller should not fault the machine on a lost connection.', 'Jason'),
  ].join('\n') + '\n</table>');
  fs.writeFileSync(headF, h); fs.writeFileSync(frontF, fr); fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const cfgF = B + '/intake.json', cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
  if (cfg.title.endsWith('Transfer Conveyor Pick, Place, Return and Unload PNP')) { cfg.title = cfg.title + ', DLD Macaroni Forming Verify'; fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 2) + '\n'); }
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
  ex[MV.PROG] = ex[MV.PROG] || { example: 'S03_PartLoad pneumatics + S04_PartVerify ConsecFails + the 837 S09Control_SM_SUB camera sequence on the CV-X PLC link + the TC_UnloadPNP self-actuated block', reference: 'DLD_MacaroniVerify_readiness_2026-12-07.md, asks 82-88 (Jason, 2026-12-07)' };
  fs.writeFileSync(exF, JSON.stringify(ex, null, 1) + '\n');
  fs.writeFileSync(PLAN + '/DLD_MacaroniVerify_plan.json', JSON.stringify({
    station: 'DLD Macaroni Forming Verify', section: '1163-DLD-000 L1 Macaroni Load & Inspect', name: 'Macaroni Forming Verify Station', program: MV.PROG,
    source: 'S03_PartLoad pneumatics + S04_PartVerify ConsecFails + the 837 S09Control_SM_SUB camera sequence on the CV-X PLC link + the TC_UnloadPNP self-actuated block, by scripts/lib/tc/macaroniVerify.cjs (scripts/build1163TC4.cjs)',
    staNum: 11,
    devices: [
      { name: 'FlipperSlide', valve: 'DL1 (bank not configured)', sensor: 'retracted D-M9PSAPC', confirm: 'extend 300 ms, retract sensor', part: 'SMC MXS25-30AT' },
      { name: 'FlipperRotaryA / B', valve: 'DL2 / DL3 (bank not configured)', sensor: 'orientation 1 / 2 D-S7P1SAPC / D-S7P2SAPC', confirm: 'two sensors', part: 'SMC MDSUB20-90D' },
      { name: 'GripperA / B', valve: 'DL4 / DL5 (bank not configured)', sensor: 'none', confirm: '100 ms each way', part: 'SCHUNK 0305521' },
      { name: 'Camera 2', module: 'cam01_L1Inspections 10.68.167.151 (CV-X400, cameras 1 and 2)', connections: 'q_CameraTrigger -> OUT[0].9 TRG2; i_CameraReady <- IN[0].9 READY2; i_CameraTriggerAck <- IN[0].17 ACK2; i_CameraPassA / B <- IN[1].10 / .11; i_CameraTotalCount <- IN[4]', part: 'Keyence CA-H500MX / CA-LAR50 / CA-DSR15' },
      { name: 'Robot', input: 'i_RobotPartsLoaded, i_RobotClearOfFixture (unconnected)', output: 'q_FixtureReadyForLoad (unconnected)' },
      { name: 'Unload PNP', reads: '\\TC_UnloadPNP.q_ClearOfVisionStation (PnpClear)' },
    ],
    steps: '4 wait robot parts loaded + clear, 7 extend slide, 10 close grippers, 13 rotate to orientation 2, 16 open grippers, 19 retract slide, 22 trigger camera 2 (READY2, held until ACK2; previous results drop, Total Count remembered), 25 wait results (Total Count changed: Passed = judge on, Failed = off, per part) while the rotaries return, 28 rotaries at orientation 1, 31 complete; init 100 rotaries to orientation 1, 103 open grippers, 106 retract slide, 124',
    interface: { reads: ['TC_UnloadPNP.q_ClearOfVisionStation (direct reference)', 'Station[11].OpStatus LockoutA / B, DryRunA / B, SingleStepA / B'], publishes: ['p_VisionPassedA / p_VisionFailedA / p_VisionPassedB / p_VisionFailedB -> TC_UnloadPNP R01 / R03 direct references', 'q_FixtureReadyForLoad -> robot (unconnected)'] },
    memories: ['p_VisionPassedX / p_VisionFailedX (OTL 25 on the count change; OTU 22 at the trigger and when PnpInFixture and PnpClear)', 'PnpInFixture (OTL results complete and PnpClear off; OTU with the results)', 'CameraTotalCountPre (MOVE at 22 on ONS.5)'],
    questions: ['89 valve bank and robot module connections', '90 delays and fault times', '91 camera EIP node in Supervisor'],
  }, null, 2) + '\n');
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('## TC_MacaroniVerify (0.21')) {
    nc = nc.trimEnd() + '\n\n## TC_MacaroniVerify (0.21, DLD Macaroni Forming Verify, 2026-12-07)\n| Item | Name |\n|---|---|\n' +
      '| Program | `TC_MacaroniVerify`; self-actuated, StaNum 11 for the OpStatus reads, Lockout = both sides, no tracking, alarm prefix L2S11 |\n' +
      '| Camera | camera 2 of `cam01_L1Inspections` (CV-X400 .151, copied to `cam01_L1Inspections_IN / _OUT` in MapInputs / MapOutputs): `q_CameraTrigger` → OUT[0].9 TRG2; `i_CameraReady` ← IN[0].9 READY2; `i_CameraTriggerAck` ← IN[0].17 ACK2; `i_CameraPassA / B` ← IN[1].10 / .11 Tool Judge Value10 / 11; `i_CameraTotalCount` ← IN[4]. No program select; camera 1\'s program owns Error Reset |\n' +
      '| Pneumatics (DLD bank, unconnected) | `q_ExtendFlipperSlide / q_RetractFlipperSlide / i_FlipperSlideRetracted` (DL1) · `q_FlipperRotaryAOrientation1 / 2`, `i_FlipperRotaryAOrientation1 / 2` (DL2), B (DL3) · `q_CloseGripperA / q_OpenGripperA` (DL4), B (DL5). Gripper 1 = A, 2 = B |\n' +
      '| Robot (unconnected) | `i_RobotPartsLoaded`, `i_RobotClearOfFixture` in; `q_FixtureReadyForLoad` out (fixture empty and at rest, unload head clear) |\n' +
      '| Memories | `p_VisionPassedA / FailedA / PassedB / FailedB` (OTL 25 on the Total Count change; OTU 22 at the trigger, OTU when `PnpInFixture` and `PnpClear`) · `PnpInFixture` (OTL results complete and `\\TC_UnloadPNP.q_ClearOfVisionStation` off; OTU with the results) · `CameraTotalCountPre` |\n' +
      '| Delays | slide extend 300 ms, grippers 100 ms; faults slide / rotaries 5 s, camera ready / ack 2 s, results 5 s; robot load 30 s warning; ConsecFails setpoint 3 |\n\n' +
      '### Parameters others read\n| Program | Parameter | Read by |\n|---|---|---|\n' +
      '| TC_MacaroniVerify | `p_VisionPassedA`, `p_VisionFailedA`, `p_VisionPassedB`, `p_VisionFailedB` | TC_UnloadPNP R01 / R03, direct references (its `i_Vision*` inputs are gone) |\n' +
      '| TC_UnloadPNP | `q_ClearOfVisionStation` | TC_MacaroniVerify R01, direct reference |\n' +
      '| TC_MacaroniVerify | `q_AutoMode q_AutoStopped q_StartOK q_AlarmActive q_WarningActive p_CycleTime` | Supervisor, Alarms |\n' +
      '| Supervisor | EIP node 45 cam01_L1Inspections; Alarm[47]; array 48; node count 46 |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  let led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | TC_MacaroniVerify (DLD), camera map, TC_UnloadPNP results re-pointed, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('plan files: station-examples.json, DLD_MacaroniVerify_plan.json, NAMES_CONTRACT (DLD section), cost_ledger.md\ndone: v' + VERSION);
}
