#!/usr/bin/env node
'use strict';
/**
 * build1163TC1.cjs — 1163 v0.18: L2S11 (DLC) Macaroni Load PNP + TC_PalletPick on the v0.17.1 stamp (transfer conveyor build 1 of 3).
 *
 *   node scripts/build1163TC1.cjs [--dry] [--version 0.18]
 *
 *   L2_S11_MacaroniLoadPNP (scripts/lib/s11/macaroniLoadPnp.cjs): two pneumatic heads on a shared X axis (a15 / sd15 at .34, the a14 / sd14
 *   twin), Z / rotary / nest opener / gripper per head on VB6 valves 9-16, X positions Pick A / Pick B / Place; per-side tracking on
 *   Station[11] from Station[10]. TC_PalletPick (scripts/lib/tc/palletPick.cjs): queue escapement, two pick escapements, two lifts on VB8
 *   (.94, EX600 generic SINT in 4 / out 4, cloned from vb06). S12 / S13 VB6 inputs re-pointed to IN 2 CH4-7 (Master Electrical Nov 30).
 *   Indexer, Supervisor, Alarms, MapInputs / MapOutputs, the schedule and g_L2StationList[11] take the programs. Then gates, deliver, stamp.
 *   Cover note: scripts/coverNote1163TC1.cjs.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, countOf, rep1, guid, moduleXml, l5kStr, strElemDec, alarmElemL5K, alarmElemDec } = H;
const PNP = require('./lib/s11/macaroniLoadPnp.cjs');
const TCP = require('./lib/tc/palletPick.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history';
const BASE = H_ + '/1163_Haemonetics_v0.17.1_2026-11-16.L5X';
const V53 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const M = '1163_Haemonetics';
const VERSION = (() => { const i = process.argv.indexOf('--version'); return i >= 0 ? process.argv[i + 1] : '0.18'; })();
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const SUBNET = '10.68.167.';
const log = [];
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const v = fs.readFileSync(V53, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); const m = H.progRe(prog).exec(x); x = x.slice(0, m.index) + b + x.slice(m.index + m[0].length); };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };

// ═══ hardware (Master Electrical Nov 30: BOM, I/O assignment, IP tab; VB6 / VB8 valve orders; Jason 2026-12-01 / 12-02) ═══
const STA = 11, STAPRE = 10, PREFIX = 'L2S11 Macaroni Load: ';
const SD_FROM = 'sd14_L2S10Horizontal', SD = 'sd15_L2S11Horizontal', SD_IP = '34', AX_FROM = 'a14_L2S10Horizontal', AX = 'a15_L2S11Horizontal';
const VB6 = 'vb06_MainAssembly', VB8 = 'vb08_MainAssembly', VB8_IP = '94', VB8_IN = 4, VB8_OUT = 4;
const IN6 = (byte, bit) => VB6 + '_IN.Data[' + byte + '].' + bit, OUT6 = (byte, bit) => VB6 + '_OUT.Data[' + byte + '].' + bit;
const IN8 = (byte, bit) => VB8 + '_IN.Data[' + byte + '].' + bit, OUT8 = (byte, bit) => VB8 + '_OUT.Data[' + byte + '].' + bit;
// VB6 valve n: coil A = output bit 2n-2, B = 2n-1, counted from byte 3 (L2S10 map); VB8 the same from byte 0
const valve6 = (n, ab) => { const b = 2 * (n - 1) + ab; return OUT6(3 + (b >> 3), b & 7); };
const valve8 = (n, ab) => { const b = 2 * (n - 1) + ab; return OUT8(b >> 3, b & 7); };
const P_ = '\\' + PNP.PROG + '.', T_ = '\\' + TCP.PROG + '.';
{
  const m = moduleXml(x, VB6);
  must(m.includes('PrimCxnInputSize="8" PrimCxnOutputSize="8"') && countOf(m, '8Bytes') === 2 && countOf(m, 'Dimensions="8"') === 2, 'vb06 in 8 / out 8 as shipped');
  must(countOf(tagXml(x, VB6 + '_IN'), '<Element Index=') === 8 && countOf(tagXml(x, VB6 + '_OUT'), '<Element Index=') === 8, 'vb06 buffers');
  const ips = [...x.matchAll(/Address="10\.68\.167\.(\d+)" Type="Ethernet"/g)].map((m) => m[1]);
  must(!ips.includes(SD_IP) && !ips.includes(VB8_IP), '.34 and .94 free');
}

// ═══ 1. programs ═════════════════════════════════════════════════════════════
const progs = [[PNP.PROG, PNP.build({ S01, S05, TRK, PREFIX, STA, STAPRE })], [TCP.PROG, TCP.build({ S01, PREFIX, STA })]];
fs.mkdirSync(PROGDIR, { recursive: true });
for (const [name, xml] of progs) {
  must(!programBody(x, name), 'program already present: ' + name);
  must(!/\bDL_|Spike|Soft ?Cap|Funnel|Escapement Blade/.test(xml), name + ' carries no other station words');
  x = insertBefore(x, '</Programs>', xml + '\n', '</Programs>');
  fs.writeFileSync(path.join(PROGDIR, name + '.xml'), xml);
  log.push('program ' + name + ': ' + rungList(xml).length + ' rungs, ' + (xml.match(/<Tag Name=/g) || []).length + ' tags, ' + (xml.match(/OT[LU]\(/g) || []).length + ' latches');
}
const NEW = progs.map(([n]) => n);
{
  const p = progs[0][1];
  must(countOf(p, 'MOVE(' + STA + ',StaNum) MOVE(' + STAPRE + ',StaNumPreUpstream) MOVE(' + STAPRE + ',StaNumPreDownstream)') === 1 && countOf(p, 'MOVE(111,\\L2_Tracking') === 2 && countOf(p, 'MOVE(112,\\L2_Tracking') === 2, 'L2S11 station numbers and failure codes');
  must(p.includes('[XIC(ZAxisUpstreamRetracted)XIC(ZAxisDownstreamRetracted) ,XIC(iq_XAxis.AxisHomedStatus) [XIC(XAxisPickA.InPos) ,XIC(XAxisPickB.InPos) ] ]OTE(q_ActuatorsSafe);'), 'ActuatorsSafe = both Z up or X at a pick (Jason 2026-12-02)');
  must(countOf(progs[1][1], 'MOVE(' + STA + ',StaNum)') === 1 && !/p_Data\.Nest\[|q_StationComplete|CycleStation|OTL\(\\L2_Tracking/.test(progs[1][1]), 'TC_PalletPick: StaNum 11, no tracking writes');
}

// ═══ 2. modules, axis, VB8 buffers ═══════════════════════════════════════════
{
  const cloneMod = (from, to, ip) => { const m = moduleXml(x, from); must(countOf(m, from) === 1, from + ' named once in its module'); return m.replace('Name="' + from + '"', 'Name="' + to + '"').replace(/Address="[^"]*" Type="Ethernet"/, 'Address="' + SUBNET + ip + '" Type="Ethernet"').replace(/DataExchangeId="\{[^}]*\}"/, 'DataExchangeId="' + guid() + '"'); };
  must(countOf(x, '<Module Name="' + SD + '"') === 0 && countOf(x, '<Tag Name="' + AX + '"') === 0 && countOf(x, '<Module Name="' + VB8 + '"') === 0 && countOf(x, '<Tag Name="' + VB8 + '_IN"') === 0, 'sd15 / a15 / vb08 free');
  const sdm = moduleXml(x, SD_FROM);
  must(/,33619968,/.test(sdm), SD_FROM + ' is single phase');
  const sd = cloneMod(SD_FROM, SD, SD_IP);
  const maxAxisId = Math.max(...[...x.matchAll(/AxisID="(\d+)"/g)].map((m) => +m[1]));
  let ax = tagXml(x, AX_FROM) || fail('axis ' + AX_FROM);
  must(countOf(ax, AX_FROM) === 1, AX_FROM + ' named once in its tag');
  ax = ax.replace('<Tag Name="' + AX_FROM + '"', '<Tag Name="' + AX + '"');
  ax = rep1(ax, 'MotionModule="' + SD_FROM + ':Ch1"', 'MotionModule="' + SD + ':Ch1"', AX + ' motion module');
  ax = ax.replace(/ AxisID="\d+"/, ' AxisID="' + (maxAxisId + 1) + '"');
  // VB8: EX600 generic ETHERNET-MODULE cloned from VB6 (8 / 8) and resized to 4 / 4 (three DXPC input bytes + pad; 16 stations x 2 coils)
  let vb = cloneMod(VB6, VB8, VB8_IP);
  vb = vb.replace(/<Description>\s*<!\[CDATA\[[\s\S]*?\]\]>\s*<\/Description>/, '<Description>\n<![CDATA[EX600 with (3) 8 Point Digital Input Modules, 16 Station Valve Bank]]>\n</Description>');
  vb = rep1(vb, 'PrimCxnInputSize="8" PrimCxnOutputSize="8"', 'PrimCxnInputSize="' + VB8_IN + '" PrimCxnOutputSize="' + VB8_OUT + '"', 'vb08 assembly sizes');
  vb = rep1(vb, 'OutputSize="8" InputSize="8"', 'OutputSize="' + VB8_OUT + '" InputSize="' + VB8_IN + '"', 'vb08 connection sizes');
  vb = vb.split('AB:ETHERNET_MODULE_SINT_8Bytes:I:0').join('AB:ETHERNET_MODULE_SINT_' + VB8_IN + 'Bytes:I:0').split('AB:ETHERNET_MODULE_SINT_8Bytes:O:0').join('AB:ETHERNET_MODULE_SINT_' + VB8_OUT + 'Bytes:O:0');
  const sintDec = (n) => Array.from({ length: n }, (_, i) => '<Element Index="[' + i + ']" Value="0"/>').join('\n');
  const resize = (block, n) => block
    .replace(/<Data Format="L5K">\s*<!\[CDATA\[\[\[[0-9,\s]*\]\]\]\]>\s*<\/Data>/, '<Data Format="L5K">\n<![CDATA[[[' + Array(n).fill('0').join(',') + ']]]]>\n</Data>')
    .replace(/<ArrayMember Name="Data" DataType="SINT" Dimensions="\d+" Radix="Decimal">[\s\S]*?<\/ArrayMember>/, '<ArrayMember Name="Data" DataType="SINT" Dimensions="' + n + '" Radix="Decimal">\n' + sintDec(n) + '\n</ArrayMember>');
  vb = vb.replace(/<InputTag[\s\S]*?<\/InputTag>/, (s) => resize(s, VB8_IN)).replace(/<OutputTag[\s\S]*?<\/OutputTag>/, (s) => resize(s, VB8_OUT));
  must(countOf(vb, 'Dimensions="' + VB8_IN + '"') === 2 && VB8_IN === VB8_OUT && countOf(vb, 'Bytes:') === 2 && !/Dimensions="8"|8Bytes/.test(vb), 'vb08 data arrays resized');
  const bufferTag = (name, type, n) => '<Tag Name="' + name + '" Class="Standard" TagType="Base" DataType="' + type + '" Constant="false" ExternalAccess="Read/Write" OpcUaAccess="None">\n<Data Format="L5K">\n<![CDATA[[[' + Array(n).fill('0').join(',') + ']]]]>\n</Data>\n<Data Format="Decorated">\n<Structure DataType="' + type + '">\n<ArrayMember Name="Data" DataType="SINT" Dimensions="' + n + '" Radix="Decimal">\n' + sintDec(n) + '\n</ArrayMember>\n</Structure>\n</Data>\n</Tag>';
  x = x.replace(sdm, sdm + '\n' + sd);
  const vb6m = moduleXml(x, VB6);
  x = x.replace(vb6m, vb6m + '\n' + vb);
  const lastAx = tagXml(x, AX_FROM) || fail(AX_FROM);
  x = x.replace(lastAx, lastAx + '\n' + ax);
  const vb6out = tagXml(x, VB6 + '_OUT') || fail(VB6 + '_OUT');
  x = x.replace(vb6out, vb6out + '\n' + bufferTag(VB8 + '_IN', 'AB:ETHERNET_MODULE_SINT_' + VB8_IN + 'Bytes:I:0', VB8_IN) + '\n' + bufferTag(VB8 + '_OUT', 'AB:ETHERNET_MODULE_SINT_' + VB8_OUT + 'Bytes:O:0', VB8_OUT));
  const ids = [...x.matchAll(/AxisID="(\d+)"/g)].map((m) => m[1]);
  must(new Set(ids).size === ids.length, 'duplicate AxisID');
  const ips = [...x.matchAll(/Address="(10\.68\.167\.\d+)" Type="Ethernet"/g)].map((m) => m[1]);
  must(new Set(ips).size === ips.length, 'duplicate IP address');
  log.push('modules: ' + SD + ' (.' + SD_IP + ', ' + SD_FROM + ' cloned, single phase) + ' + AX + ' (AxisID ' + (maxAxisId + 1) + '); ' + VB8 + ' (.' + VB8_IP + ', vb06 cloned, in ' + VB8_IN + ' / out ' + VB8_OUT + ') + ' + VB8 + '_IN / _OUT');
}
// MapInputs / MapOutputs: the VB8 image next to VB6
editRoutine('MapInputs', 'R01_Logic', (r) => { r[0] = setRungText(r[0], rep1(rungText(r[0]), 'CPS(' + VB6 + ':I,' + VB6 + '_IN,1) ];', 'CPS(' + VB6 + ':I,' + VB6 + '_IN,1) ,CPS(' + VB8 + ':I,' + VB8 + '_IN,1) ];', 'MapInputs vb06')); return r; });
editRoutine('MapOutputs', 'R01_Logic', (r) => { r[0] = setRungText(r[0], rep1(rungText(r[0]), 'CPS(' + VB6 + '_OUT,' + VB6 + ':O,1) ];', 'CPS(' + VB6 + '_OUT,' + VB6 + ':O,1) ,CPS(' + VB8 + '_OUT,' + VB8 + ':O,1) ];', 'MapOutputs vb06')); return r; });

// ═══ 3. g_L2StationList[11] ══════════════════════════════════════════════════
{
  const gl = tagXml(x, 'g_L2StationList') || fail('g_L2StationList');
  const names = [...gl.matchAll(/<Element Index="\[(\d+)\]">[\s\S]*?<!\[CDATA\[(?:'([^']*)')?\]\]>/g)].map((m) => m[2] || '');
  must(names.length === 17 && names[STA] === 'S11 Reject Unload: ' && names[10] === 'L2S10 Tube Coil: ' && names[14] === 'L2S14 Tube Coil: ', 'g_L2StationList elements');
  names[STA] = PREFIX;
  const head = gl.slice(0, gl.indexOf('<Data Format="L5K">'));
  x = replaceTagIn(x, 'g_L2StationList', head + '<Data Format="L5K">\n<![CDATA[[' + names.map((s) => l5kStr(s, 82)).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="STRING" Dimensions="17">\n' + names.map((s, i) => strElemDec(i, s)).join('\n') + '\n</Array>\n</Data>\n</Tag>');
}

// ═══ 4. indexer, supervisor, alarms, schedule ════════════════════════════════
const S14 = 'L2_S14_ClearTubeCoiler';
editRoutine('L2_S00_IndexerNoSP', 'R01_Inputs', (r) => {
  r[2] = setRungText(r[2], rep1(rungText(r[2]), 'XIC(\\' + S14 + '.q_StationComplete)', 'XIC(\\' + S14 + '.q_StationComplete)XIC(' + P_ + 'q_StationComplete)', 'indexer stations complete'));
  r[3] = setRungText(r[3], rep1(rungText(r[3]), 'XIC(\\' + S14 + '.q_ActuatorsSafe)', 'XIC(\\' + S14 + '.q_ActuatorsSafe)XIC(' + P_ + 'q_ActuatorsSafe)', 'indexer actuators safe'));
  r[4] = setRungText(r[4], rep1(rungText(r[4]), 'XIC(\\' + S14 + '.q_Pause) MOVE(14,PauseReason) ]', 'XIC(\\' + S14 + '.q_Pause) MOVE(14,PauseReason) ,XIC(' + P_ + 'q_Pause) MOVE(' + STA + ',PauseReason) ]', 'indexer pause'));
  return r;
});
editRoutine('L2_S00_IndexerNoSP', 'R03_StateLogic', (r) => {
  must(r.length === 15 && rungText(r[14]).includes('StationCompleteTimes[14]'), 'L2_S00 R03');
  const used = new Set([...programBody(x, 'L2_S00_IndexerNoSP').matchAll(/ONS\(ONS\.(\d+)\)/g)].map((m) => +m[1]));
  const bit = 31;
  must(!used.has(bit), 'indexer ONS.' + bit + ' free');
  return [...r, newRung('Record Ok To Index For Each Station', 'XIC(' + P_ + 'q_StationComplete)ONS(ONS.' + bit + ')DIV(CycleTimer.ACC,1000,StationCompleteTimes[' + STA + ']);')];
});
editRoutine('Supervisor', 'R01_Inputs', (r) => r.map((rg) => {
  const t = rungText(rg);
  if (/OTE\(AllSMInAuto\);$/.test(t)) return setRungText(rg, t.replace('OTE(AllSMInAuto);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoMode)').join('') + 'OTE(AllSMInAuto);'));
  if (/OTE\(MachineStopped\);$/.test(t)) return setRungText(rg, t.replace('OTE(MachineStopped);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoStopped)').join('') + 'OTE(MachineStopped);'));
  if (t.includes('XIC(\\' + S14 + '.q_StartOK)')) return setRungText(rg, rep1(t, 'XIC(\\' + S14 + '.q_StartOK)', 'XIC(\\' + S14 + '.q_StartOK)' + NEW.map((n) => 'XIC(\\' + n + '.q_StartOK)').join(''), 'Supervisor StartOK'));
  return rg;
}));
for (const n of NEW) must(countOf(programBody(x, 'Supervisor'), '\\' + n + '.q_') === 3, 'Supervisor polls ' + n + ' three times');
const eipNodes = [[SD + 'EIP', SD, 'Loss Of L2S11 Horizontal Servo EIP', SD_FROM + 'EIP'], [VB8 + 'EIP', VB8, 'Loss Of VB8 Valve Bank EIP', VB6 + 'EIP']];
const NODE0 = 40, ALARM0 = 42, ALARM_WAS = 42, ALARM_N = 44;
editRoutine('Supervisor', 'R15_EIPMonitor', (r) => r.map((rg) => rungText(rg) === 'GE(EIPStatusCount,' + NODE0 + ')MOVE(0,EIPStatusCount);' ? setRungText(rg, 'GE(EIPStatusCount,' + (NODE0 + eipNodes.length) + ')MOVE(0,EIPStatusCount);') : rg));
must(programBody(x, 'Supervisor').includes('GE(EIPStatusCount,' + (NODE0 + eipNodes.length) + ')'), 'EIP node count ' + (NODE0 + eipNodes.length));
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
  eipNodes.forEach(([, , msg], j) => { must(msgs[ALARM0 + j] === '', 'Supervisor Alarm[' + (ALARM0 + j) + '] free'); msgs[ALARM0 + j] = msg + ' Communications'; });
  const head = al.slice(0, al.indexOf('<Data Format="L5K">')).replace('Dimensions="' + ALARM_WAS + '"', 'Dimensions="' + ALARM_N + '"');
  al = head + '<Data Format="L5K">\n<![CDATA[[' + msgs.map(alarmElemL5K).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="AlarmData" Dimensions="' + ALARM_N + '">\n' + msgs.map((s, i) => alarmElemDec(i, s)).join('\n') + '\n</Array>\n</Data>\n</Tag>';
  sup = replaceTagIn(sup, 'Alarm', al);
  replaceProgram('Supervisor', sup);
  log.push('Supervisor: two more programs polled, ' + eipNodes.length + ' EIP-loss alarms (' + ALARM0 + '-' + (ALARM0 + eipNodes.length - 1) + '), Alarm[' + ALARM_N + '], node count ' + (NODE0 + eipNodes.length));
}
editRoutine('Alarms', 'R01_Logic', (r) => r.map((rg) => {
  const t = rungText(rg);
  if (t.endsWith('OTE(p_NoMachineFaults);')) return setRungText(rg, t.replace('OTE(p_NoMachineFaults);', NEW.map((n) => 'XIO(\\' + n + '.q_AlarmActive)').join('') + 'OTE(p_NoMachineFaults);'));
  if (t.endsWith('OTE(p_NoMachineWarnings);')) return setRungText(rg, t.replace('OTE(p_NoMachineWarnings);', NEW.map((n) => 'XIO(\\' + n + '.q_WarningActive)').join('') + 'OTE(p_NoMachineWarnings);'));
  return rg;
}));
for (const n of NEW) must(countOf(programBody(x, 'Alarms'), '\\' + n + '.q_') === 2, 'Alarms roll-up ' + n);
x = insertBefore(x, '<ScheduledProgram Name="Production"/>', NEW.map((n) => '<ScheduledProgram Name="' + n + '"/>\n').join(''), 'MainTask schedule');

// ═══ 5. parameter connections ════════════════════════════════════════════════
// S12 / S13 inputs move to IN 2 CH4-7 (BOM Nov 30): the four L2S11-era rows at IN 2 CH2-5 go, the same order one nibble up
const MOVED = [[IN6(1, 2), '\\L2_S12_InsertRobot.i_TubeNestOpenerRetracted', IN6(1, 4)], [IN6(1, 3), '\\L2_S12_YSiteGripper.i_YSiteGripperZRetracted', IN6(1, 5)],
  [IN6(1, 4), '\\L2_S13_InsertRobot.i_TubeNestOpenerRetracted', IN6(1, 6)], [IN6(1, 5), '\\L2_S13_YSiteGripper.i_YSiteGripperZRetracted', IN6(1, 7)]];
for (const [from, prog] of MOVED) {
  const line = '<ParameterConnection EndPoint1="' + from + '" EndPoint2="' + prog + '"/>';
  must(countOf(x, line) === 1, 'S12 / S13 connection as stamped: ' + line);
  x = x.replace(line + '\n', '').replace(line, '');
}
const pcs = MOVED.map(([, prog, to]) => [to, prog]);
// L2S11: X axis, VB6 valves 9-16 (Z, rotary, nest opener, gripper per head; A = extend / close, B = retract / open), VB6 inputs IN 1 CH4-7, IN 2 CH0-3
pcs.push([P_ + 'iq_XAxis', AX]);
const HEADS = [['Upstream', 9, [0, 4], [[0, 6], [0, 7]], [1, 2]], ['Downstream', 13, [0, 5], [[1, 0], [1, 1]], [1, 3]]];
for (const [s, v0, zRet, [rotExt, rotRet], opRet] of HEADS) {
  pcs.push([P_ + 'q_ExtendZAxis' + s, valve6(v0, 0)], [P_ + 'q_RetractZAxis' + s, valve6(v0, 1)], [P_ + 'q_ExtendRotary' + s, valve6(v0 + 1, 0)], [P_ + 'q_RetractRotary' + s, valve6(v0 + 1, 1)],
    [P_ + 'q_ExtendNestOpener' + s, valve6(v0 + 2, 0)], [P_ + 'q_RetractNestOpener' + s, valve6(v0 + 2, 1)], [P_ + 'q_CloseGripper' + s, valve6(v0 + 3, 0)], [P_ + 'q_OpenGripper' + s, valve6(v0 + 3, 1)]);
  pcs.push([IN6(...zRet), P_ + 'i_ZAxis' + s + 'Retracted'], [IN6(...rotExt), P_ + 'i_Rotary' + s + 'Extended'], [IN6(...rotRet), P_ + 'i_Rotary' + s + 'Retracted'], [IN6(...opRet), P_ + 'i_NestOpener' + s + 'Retracted']);
}
// TC_PalletPick: VB8 valves 9 queue, 10 Downstream escapement, 11 Upstream escapement, 15 Downstream lift, 16 Upstream lift; inputs IN 2 CH5-7, IN 3 CH0-2
pcs.push([T_ + 'q_ExtendPickQueueEscapement', valve8(9, 0)], [T_ + 'q_RetractPickQueueEscapement', valve8(9, 1)],
  [T_ + 'q_ExtendPickEscapementDownstream', valve8(10, 0)], [T_ + 'q_RetractPickEscapementDownstream', valve8(10, 1)], [T_ + 'q_ExtendPickEscapementUpstream', valve8(11, 0)], [T_ + 'q_RetractPickEscapementUpstream', valve8(11, 1)],
  [T_ + 'q_ExtendPickLiftDownstream', valve8(15, 0)], [T_ + 'q_RetractPickLiftDownstream', valve8(15, 1)], [T_ + 'q_ExtendPickLiftUpstream', valve8(16, 0)], [T_ + 'q_RetractPickLiftUpstream', valve8(16, 1)],
  [IN8(1, 5), T_ + 'i_PickLiftDownstreamRetracted'], [IN8(1, 6), T_ + 'i_PickLiftUpstreamRetracted'], [IN8(1, 7), T_ + 'i_PalletAtPickDownstream'], [IN8(2, 0), T_ + 'i_PalletAtPickUpstream'],
  [IN8(2, 1), T_ + 'i_PartsInPalletDownstream'], [IN8(2, 2), T_ + 'i_PartsInPalletUpstream']);
{
  must(valve6(9, 0) === OUT6(5, 0) && valve6(16, 1) === OUT6(6, 7) && valve8(9, 0) === OUT8(2, 0) && valve8(16, 1) === OUT8(3, 7), 'valve bit map');
  const ends = pcs.flat();
  must(new Set(ends).size === ends.length, 'duplicate endpoint');
  for (const e of ends) must(!x.includes('EndPoint1="' + e + '"') && !x.includes('EndPoint2="' + e + '"'), 'endpoint already connected: ' + e);
  for (const e of ends) { const root = e.startsWith('\\') ? null : e.split(/[.[]/)[0]; if (root) must(countOf(x, '<Tag Name="' + root + '"') === 1, 'endpoint tag exists: ' + root); }
  for (const e of ends.filter((s) => s.startsWith('\\'))) { const [, p, t] = /^\\([^.]+)\.(.+)$/.exec(e); must(tagXml(programBody(x, p) || '', t), 'program tag exists: ' + e); }
  x = insertBefore(x, '</ParameterConnections>', pcs.map(([a, b]) => '<ParameterConnection EndPoint1="' + a + '" EndPoint2="' + b + '"/>').join('\n') + '\n', '</ParameterConnections>');
  const SOFT = new Set(['q_ActuatorsSafe', 'q_StationComplete', 'q_Pause', 'q_AlarmActive', 'q_WarningActive', 'q_AutoMode', 'q_AutoStopped', 'q_StartOK']);
  for (const [p] of progs) for (const m of (programBody(x, p).match(/<Tag Name="(i_|q_)[^"]+"[^>]*Usage="(Input|Output)"/g) || [])) { const n = /Name="([^"]+)"/.exec(m)[1]; if (!SOFT.has(n)) must(ends.includes('\\' + p + '.' + n), 'parameter connected: ' + p + '.' + n); }
  log.push('parameter connections: ' + pcs.length + ' (S12 / S13 re-pointed to VB6 in 1.4-1.7; L2S11 VB6 in 0.4-0.7, 1.0-1.3, out 5.0-6.7, iq_XAxis; TC VB8 in 1.5-2.2, out 2.0-2.5, 3.4-3.7); every i_ / q_ parameter connected');
}

// ═══ 6. proof: every other program stays as stamped ══════════════════════════
{
  const EDITED = new Set(['Supervisor', 'Alarms', 'MapInputs', 'MapOutputs', 'L2_S00_IndexerNoSP']);
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!EDITED.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [VB6 + '_IN', VB6 + '_OUT', AX_FROM, 'g_L1StationList']) must(tagXml(x, n) === tagXml(base, n), 'tag changed: ' + n);
  for (const n of [VB6, SD_FROM, 'sd01_L2Indexer']) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  must(countOf(x, '<ParameterConnection ') === countOf(base, '<ParameterConnection ') - MOVED.length + pcs.length, 'parameter connection count');
  log.push('untouched: ' + (names.length - EDITED.size) + ' programs byte-identical to the stamp; S12 / S13 programs unchanged, only their four VB6 input connections moved');
}

// ═══ 7. write + gates ════════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
for (const n of NEW) must(countOf(x, '<Program Name="' + n + '"') === 1 && countOf(x, '<ScheduledProgram Name="' + n + '"/>') === 1, n + ' scheduled once');
must(countOf(x, '<Tag Name="' + AX + '"') === 1 && countOf(x, '<Module Name="' + SD + '"') === 1 && countOf(x, '<Module Name="' + VB8 + '"') === 1, 'hardware once');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
fs.mkdirSync(path.join(PROGDIR, '..', 'controller'), { recursive: true });
fs.writeFileSync(path.join(PROGDIR, '..', 'controller', 'Tasks.xml'), (/<Tasks>[\s\S]*?<\/Tasks>/.exec(x) || [''])[0]);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...NEW.map((n) => path.join(PROGDIR, n + '.xml'))]);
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

// ═══ 8. deliver + stamp ══════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO + '\ndone: v' + VERSION + ' (cover note: node scripts/coverNote1163TC1.cjs)');
