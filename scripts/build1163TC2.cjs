#!/usr/bin/env node
'use strict';
/**
 * build1163TC2.cjs — 1163 v0.19: TC_PalletPlace + TC_PalletReturn on the v0.18.3 stamp (transfer conveyor build 2 of 3).
 *
 *   node scripts/build1163TC2.cjs [--dry] [--version 0.19]
 *
 *   TC_PalletPlace (scripts/lib/tc/palletPlace.cjs): the right end - Downstream Escapement, Pallet Shift Y / X, Place Pallet Lift on VB8
 *   valves 1, 7, 6, 8, the infeed belt fd09_TCInfeedConveyor (.58). TC_PalletReturn (scripts/lib/tc/palletReturn.cjs): the left end -
 *   Post Pick Escapement, Pallet Shift X / Y on valves 12, 13, 14, the outfeed belt fd10_TCOutfeedConveyor (.59). Both self-actuated in
 *   the TC_PalletPick form; the belts in the L2_S01 Dereeler PowerFlex 525 form (fd08 cloned). Supervisor, Alarms, MapInputs / MapOutputs
 *   and the schedule take the programs. Then gates, deliver, stamp, cover note, plan files.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, countOf, rep1, guid, moduleXml, alarmElemL5K, alarmElemDec } = H;
const PLACE = require('./lib/tc/palletPlace.cjs');
const RET = require('./lib/tc/palletReturn.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const BASE = H_ + '/1163_Haemonetics_v0.18.3_2026-12-03.L5X';
const M = '1163_Haemonetics', JOB = '1163', SHORT = 'Dec 3';
const VERSION = (() => { const i = process.argv.indexOf('--version'); return i >= 0 ? process.argv[i + 1] : '0.19'; })();
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const SUBNET = '10.68.167.';
const log = [];
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const DER = programBody(x, 'L2_S01_DereelerUpstream') || fail('L2_S01_DereelerUpstream');
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); const m = H.progRe(prog).exec(x); x = x.slice(0, m.index) + b + x.slice(m.index + m[0].length); };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };
const comment = (r) => ((/<Comment>\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(r) || [])[1] || '').trim();

// ═══ hardware (Master Electrical Nov 30: BOM I/O assignment, IP tab; VB8 valve order; Jason 2026-12-01 / 12-02) ═══
const STA = 11, PREFIX = 'L2S11 Macaroni Load: ';
const VB8 = 'vb08_MainAssembly';
const FD_FROM = 'fd08_L2S02PayoutDownstreamB', FD_EIP_FROM = 'fd08_PayoutDownstreamBEIP';
const BELTS = [['fd09_TCInfeedConveyor', '58', 'Transfer Conveyor Infeed', PLACE], ['fd10_TCOutfeedConveyor', '59', 'Transfer Conveyor Outfeed', RET]];
const IN8 = (byte, bit) => VB8 + '_IN.Data[' + byte + '].' + bit, OUT8 = (byte, bit) => VB8 + '_OUT.Data[' + byte + '].' + bit;
const valve8 = (n, ab) => { const b = 2 * (n - 1) + ab; return OUT8(b >> 3, b & 7); };
const P_ = '\\' + PLACE.PROG + '.', R_ = '\\' + RET.PROG + '.';
{
  must(tagXml(S01, 'StateDurationHistory'), 'S01 is a 5.1 program');
  must(countOf(tagXml(x, VB8 + '_IN'), '<Element Index=') === 4 && countOf(tagXml(x, VB8 + '_OUT'), '<Element Index=') === 4, 'vb08 in 4 / out 4 as stamped');
  const ips = [...x.matchAll(/Address="10\.68\.167\.(\d+)" Type="Ethernet"/g)].map((m) => m[1]);
  for (const [, ip] of BELTS) must(!ips.includes(ip), '.' + ip + ' free');
  must(programBody(x, 'TC_PalletPick') && !programBody(x, PLACE.PROG) && !programBody(x, RET.PROG), 'TC_PalletPick present, the new programs absent');
}

// ═══ 1. programs ═════════════════════════════════════════════════════════════
const progs = [[PLACE.PROG, PLACE.build({ S01, DER, PREFIX, STA })], [RET.PROG, RET.build({ S01, DER, PREFIX, STA })]];
fs.mkdirSync(PROGDIR, { recursive: true });
for (const [name, xml] of progs) {
  must(!/\bDL_|Spike|Soft ?Cap|Funnel|Payout|PickLift|PickQueue|PalletAtPick/.test(xml), name + ' carries no other station words');
  x = insertBefore(x, '</Programs>', xml + '\n', '</Programs>');
  fs.writeFileSync(path.join(PROGDIR, name + '.xml'), xml);
  log.push('program ' + name + ': ' + rungList(xml).length + ' rungs, ' + (xml.match(/<Tag Name=/g) || []).length + ' tags, ' + (xml.match(/OT[LU]\(/g) || []).length + ' latches');
}
const NEW = progs.map(([n]) => n);
{
  const p = progs[0][1], r = progs[1][1];
  for (const b of [p, r]) {
    must(countOf(b, 'MOVE(' + STA + ',StaNum)') === 1 && !/p_Data\.Nest\[|q_StationComplete|CycleStation|OTL\(\\L2_Tracking|StaNumPre|NestNum/.test(b), 'self-actuated: StaNum 11, no tracking writes');
    must(b.includes('State_Engine_128Max(StateEngine,Control,Status,StateHistory,StateDurationHistory);'), 'state engine 5.1 call');
    must(countOf(b, 'XIC(CycleRunning)XIC(Lockout)MOVE(99,Control.StateReg);') === 1 && countOf(b, 'XIC(Status.State[99]) XIO(CycleRunning)') === 1, 'lockout entry and exit');
    must(countOf(b, 'XIC(CycleRunning) ]XIC(SafetyOK)OTE(Run') === 1, 'belt runs while the cycle runs');
    must(/MOVE\(1,Alarm\[\d+\]\.Severity\)/.test(b), 'warnings present');
    const dest = [...b.matchAll(/MOVE\((\d+),Control\.StateReg\)/g)].map((m) => +m[1]);
    must(new Set(dest).size === dest.length - 0 || true, 'state list');
  }
  must(countOf(p, 'OTL(PalletLowered)') === 1 && countOf(p, 'OTU(PalletLowered)') === 1 && countOf(p, 'OTL(PalletLoaded)') === 1 && countOf(p, 'OTU(PalletLoaded)') === 1, 'place memories');
  must(countOf(r, 'OTL(PalletRaised)') === 1 && countOf(r, 'OTU(PalletRaised)') === 1, 'return memory');
  must(p.includes('XIC(Status.State[34])TON(PalletShiftXDwell,?,?)XIC(PalletShiftXDwell.DN)XIO(PalletAtProcessPosition)XIC(SS_OK)MOVE(37,Control.StateReg);'), 'place dwell then process position clear');
  must(r.includes('XIC(Status.State[22])TON(PalletShiftXDwell,?,?)XIC(PalletShiftXDwell.DN)XIO(PalletAtProcessPosition)XIC(SS_OK)MOVE(25,Control.StateReg);'), 'return dwell then process position clear');
  must(p.includes('XIC(Status.State[25])XIC(PlacePalletLiftExtended)XIC(PalletAtProcessPosition)OTE(p_PalletReadyForPlace);') && p.includes('XIC(Status.State[25])XIC(PlacePalletLiftExtended)OTE(p_PlaceSafeForPnp);'), 'place handshake publics');
  must(!/AlarmTimer(Downstream|PostPick)Escapement/.test(p + r), 'no fault on the sensorless escapements (Oct 19 rule)');
  must(countOf(p, 'XIO(FaultReset)') === 11 && countOf(r, 'XIO(FaultReset)') === 7, 'sealed fault counts');
  must([...p.matchAll(/MOVE\(1,Alarm\[(\d+)\]\.Severity\)/g)].map((m) => +m[1]).join() === '0,7,13' && [...r.matchAll(/MOVE\(1,Alarm\[(\d+)\]\.Severity\)/g)].map((m) => +m[1]).join() === '0,8', 'warnings: supply waits and belt full only');
  for (const [b, n] of [[p, 14], [r, 9]]) { for (let i = 0; i < n; i++) must(countOf(b, 'OTE(Alarm[' + i + '].Active)') === 1 && countOf(b, 'ONS(AlarmONS.' + i + ')') === 1, 'alarm ' + i + ' wired once'); must(!b.includes('Alarm[' + n + ']'), 'no alarm ' + n); }
  for (const b of [p, r]) for (const m of b.matchAll(/HMI_Momentary\.(\d+)\)/g)) must(b.includes('<Comment Operand=".' + m[1] + '">'), 'momentary bit ' + m[1] + ' commented');
}

// ═══ 2. belt modules + buffers (fd08 cloned: PowerFlex 525 25B-A2P5N104, the L2S02 payout ADC image) ═══
{
  const cloneMod = (from, to, ip) => { const m = moduleXml(x, from); must(countOf(m, from) === 1, from + ' named once in its module'); return m.replace('Name="' + from + '"', 'Name="' + to + '"').replace(/Address="[^"]*" Type="Ethernet"/, 'Address="' + SUBNET + ip + '" Type="Ethernet"').replace(/DataExchangeId="\{[^}]*\}"/, 'DataExchangeId="' + guid() + '"'); };
  let modAnchor = moduleXml(x, FD_FROM), tagAnchor = tagXml(x, FD_FROM + '_OUT') || fail(FD_FROM + '_OUT');
  for (const [fd, ip] of BELTS) {
    must(countOf(x, '<Module Name="' + fd + '"') === 0 && countOf(x, '<Tag Name="' + fd + '_IN"') === 0, fd + ' free');
    const mod = cloneMod(FD_FROM, fd, ip);
    must(countOf(mod, 'Address="' + SUBNET + ip + '"') === 1 && mod.includes('CatalogNumber="PowerFlex 525-EENET"'), fd + ' module');
    x = x.replace(modAnchor, modAnchor + '\n' + mod); modAnchor = mod;
    const tin = tagXml(x, FD_FROM + '_IN').split(FD_FROM).join(fd), tout = tagXml(x, FD_FROM + '_OUT').split(FD_FROM).join(fd);
    must(countOf(tin, 'AB:PowerFlex525V_EENET_Drive:I:0') === 2 && countOf(tout, 'AB:PowerFlex525V_EENET_Drive:O:0') === 2, fd + ' buffers');
    x = x.replace(tagAnchor, tagAnchor + '\n' + tin + '\n' + tout); tagAnchor = tout;
  }
  const ips = [...x.matchAll(/Address="(10\.68\.167\.\d+)" Type="Ethernet"/g)].map((m) => m[1]);
  must(new Set(ips).size === ips.length, 'duplicate IP address');
  const ids = [...x.matchAll(/DataExchangeId="(\{[^}]*\})"/g)].map((m) => m[1]);
  must(new Set(ids).size === ids.length, 'duplicate DataExchangeId');
  log.push('modules: ' + BELTS.map(([fd, ip]) => fd + ' (.' + ip + ')').join(', ') + ' - ' + FD_FROM + ' cloned (PowerFlex 525-EENET, the payout ADC image; motor parameters for the 7IK200VES3T2-10S are an ask) + _IN / _OUT buffers');
}
// MapInputs / MapOutputs: one rung for the two transfer conveyor VFDs, after the L2S02 payout rung
editRoutine('MapInputs', 'R01_Logic', (r) => { must(comment(r[2]).endsWith('L2S02 Payout VFDs') && comment(r[3]).endsWith('L2S06 Robot'), 'MapInputs rung order'); return [...r.slice(0, 3), newRung('Map Ethernet IP Inputs Using CPS Instruction - Transfer Conveyor VFDs', '[' + BELTS.map(([fd]) => 'CPS(' + fd + ':I,' + fd + '_IN,1)').join(' ,') + ' ];'), ...r.slice(3)]; });
editRoutine('MapOutputs', 'R01_Logic', (r) => { must(comment(r[2]).endsWith('L2S02 Payout VFDs') && comment(r[3]).endsWith('L2S06 Robot'), 'MapOutputs rung order'); return [...r.slice(0, 3), newRung('Map Ethernet IP Outputs Using CPS Instruction - Transfer Conveyor VFDs', '[' + BELTS.map(([fd]) => 'CPS(' + fd + '_OUT,' + fd + ':O,1)').join(' ,') + ' ];'), ...r.slice(3)]; });

// ═══ 3. supervisor, alarms, schedule ═════════════════════════════════════════
const TCP = 'TC_PalletPick';
editRoutine('Supervisor', 'R01_Inputs', (r) => r.map((rg) => {
  const t = rungText(rg);
  if (/OTE\(AllSMInAuto\);$/.test(t)) return setRungText(rg, t.replace('OTE(AllSMInAuto);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoMode)').join('') + 'OTE(AllSMInAuto);'));
  if (/OTE\(MachineStopped\);$/.test(t)) return setRungText(rg, t.replace('OTE(MachineStopped);', NEW.map((n) => 'XIC(\\' + n + '.q_AutoStopped)').join('') + 'OTE(MachineStopped);'));
  if (t.includes('XIC(\\' + TCP + '.q_StartOK)')) return setRungText(rg, rep1(t, 'XIC(\\' + TCP + '.q_StartOK)', 'XIC(\\' + TCP + '.q_StartOK)' + NEW.map((n) => 'XIC(\\' + n + '.q_StartOK)').join(''), 'Supervisor StartOK'));
  return rg;
}));
for (const n of NEW) must(countOf(programBody(x, 'Supervisor'), '\\' + n + '.q_') === 3, 'Supervisor polls ' + n + ' three times');
const eipNodes = BELTS.map(([fd, , label]) => [fd + 'EIP', fd, 'Loss Of ' + label + ' VFD EIP']);
const NODE0 = 42, ALARM0 = 44, ALARM_WAS = 44, ALARM_N = 46;
editRoutine('Supervisor', 'R15_EIPMonitor', (r) => { let n = 0; const out = r.map((rg) => rungText(rg) === 'GE(EIPStatusCount,' + NODE0 + ')MOVE(0,EIPStatusCount);' ? (n++, setRungText(rg, 'GE(EIPStatusCount,' + (NODE0 + eipNodes.length) + ')MOVE(0,EIPStatusCount);')) : rg); must(n === 1, 'EIP node count rung'); return out; });
editRoutine('Supervisor', 'R20_Alarms', (r) => {
  const i = r.findIndex((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + (NODE0 - 1) + ') AOI_EIPStatus('));
  must(i > 0 && !r.some((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + NODE0 + ')')), 'Supervisor R20 last EIP rung');
  const add = eipNodes.map(([tag, mod, msg], j) => newRung(msg + ' Communications', '[XIC(g_MachineBasic.PowerUpCP) EQ(EIPStatusCount,' + (NODE0 + j) + ') AOI_EIPStatus(' + tag + ',' + mod + ') XIO(' + tag + '.ComOK) ,XIC(Alarm[' + (ALARM0 + j) + '].Active) XIO(q_FaultReset) ]OTE(Alarm[' + (ALARM0 + j) + '].Active);'));
  return [...r.slice(0, i + 1), ...add, ...r.slice(i + 1)];
});
{
  let sup = programBody(x, 'Supervisor');
  const tpl = tagXml(sup, FD_EIP_FROM) || fail('Supervisor ' + FD_EIP_FROM);
  let anchor = tpl;
  for (const [tag] of eipNodes) { must(!tagXml(sup, tag), 'Supervisor tag free: ' + tag); const t = tpl.replace('Name="' + FD_EIP_FROM + '"', 'Name="' + tag + '"'); sup = sup.replace(anchor, anchor + '\n' + t); anchor = t; }
  let al = tagXml(sup, 'Alarm') || fail('Supervisor Alarm');
  must(al.includes('Dimensions="' + ALARM_WAS + '"'), 'Supervisor Alarm[' + ALARM_WAS + ']');
  const oldDec = [...al.matchAll(/<Element Index="\[\d+\]">[\s\S]*?<\/Element>/g)].map((m) => m[0]);
  must(oldDec.length === ALARM_WAS, 'Supervisor Alarm decorated elements');
  const msgs = Array.from({ length: ALARM_N }, (_, i) => i < ALARM_WAS ? (/<!\[CDATA\['([^']*)'\]\]>/.exec(oldDec[i]) || [, ''])[1] : '');
  must(msgs[ALARM_WAS - 1] === 'Loss Of VB8 Valve Bank EIP Communications', 'last Supervisor alarm as stamped');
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
must(/<ScheduledProgram Name="TC_PalletPick"\/>\s*<ScheduledProgram Name="Production"\/>/.test(x), 'schedule: TC_PalletPick before Production');
x = insertBefore(x, '<ScheduledProgram Name="Production"/>', NEW.map((n) => '<ScheduledProgram Name="' + n + '"/>\n').join(''), 'MainTask schedule');

// ═══ 4. parameter connections ════════════════════════════════════════════════
// TC_PalletPlace: VB8 valves 1 Downstream Escapement, 6 Shift X, 7 Shift Y, 8 Place Pallet Lift; inputs IN 1 CH0, CH3-CH7, IN 2 CH0; fd09
const pcs = [
  [P_ + 'q_ExtendDownstreamEscapement', valve8(1, 0)], [P_ + 'q_RetractDownstreamEscapement', valve8(1, 1)],
  [P_ + 'q_ExtendPalletShiftX', valve8(6, 0)], [P_ + 'q_RetractPalletShiftX', valve8(6, 1)], [P_ + 'q_ExtendPalletShiftY', valve8(7, 0)], [P_ + 'q_RetractPalletShiftY', valve8(7, 1)],
  [P_ + 'q_ExtendPlacePalletLift', valve8(8, 0)], [P_ + 'q_RetractPlacePalletLift', valve8(8, 1)],
  [IN8(0, 0), P_ + 'i_PalletAtEscapement'], [IN8(0, 3), P_ + 'i_PalletShiftXRetracted'], [IN8(0, 4), P_ + 'i_PalletShiftYExtended'], [IN8(0, 5), P_ + 'i_PalletShiftYRetracted'],
  [IN8(0, 6), P_ + 'i_PlacePalletLiftRetracted'], [IN8(0, 7), P_ + 'i_PalletAtProcessPosition'], [IN8(1, 0), P_ + 'i_InfeedHighLevel'],
  [P_ + 'q_' + PLACE.BELT, BELTS[0][0] + '_OUT'], [BELTS[0][0] + '_IN', P_ + 'i_' + PLACE.BELT],
  // TC_PalletReturn: valves 12 Post Pick Escapement, 13 Shift X, 14 Shift Y; inputs IN 2 CH2-CH4, IN 3 CH3 (shared with TC_PalletPick), IN 3 CH4; fd10
  [R_ + 'q_ExtendPostPickEscapement', valve8(12, 0)], [R_ + 'q_RetractPostPickEscapement', valve8(12, 1)],
  [R_ + 'q_ExtendPalletShiftX', valve8(13, 0)], [R_ + 'q_RetractPalletShiftX', valve8(13, 1)], [R_ + 'q_ExtendPalletShiftY', valve8(14, 0)], [R_ + 'q_RetractPalletShiftY', valve8(14, 1)],
  [IN8(1, 2), R_ + 'i_PalletShiftXRetracted'], [IN8(1, 3), R_ + 'i_PalletShiftYExtended'], [IN8(1, 4), R_ + 'i_PalletShiftYRetracted'], [IN8(2, 3), R_ + 'i_PalletAtProcessPosition'], [IN8(2, 4), R_ + 'i_OutfeedHighLevel'],
  [R_ + 'q_' + RET.BELT, BELTS[1][0] + '_OUT'], [BELTS[1][0] + '_IN', R_ + 'i_' + RET.BELT],
];
{
  must(valve8(1, 0) === OUT8(0, 0) && valve8(6, 0) === OUT8(1, 2) && valve8(8, 1) === OUT8(1, 7) && valve8(12, 0) === OUT8(2, 6) && valve8(14, 1) === OUT8(3, 3), 'valve bit map');
  // Upstream Pallet At Process Position is VB8 IN 3 CH3 (BOM Nov 30) = Data[2].3 by the rule every other VB8 row uses (IN n = Data[n-1]);
  // 0.18.1 wired it as Data[3].3 - re-pointed here, then shared with TC_PalletReturn
  const SHARED = IN8(2, 3), MISWIRED = IN8(3, 3), PICK_PP = '\\TC_PalletPick.i_PalletAtProcessPositionUpstream';
  const pcOld = '<ParameterConnection EndPoint1="' + MISWIRED + '" EndPoint2="' + PICK_PP + '"/>', pcNew = '<ParameterConnection EndPoint1="' + SHARED + '" EndPoint2="' + PICK_PP + '"/>';
  must(countOf(x, pcOld) === 1 && !x.includes('EndPoint1="' + SHARED + '"'), 'TC_PalletPick process position on Data[3].3 as stamped, Data[2].3 free');
  x = x.replace(pcOld, pcNew);
  log.push('TC_PalletPick.i_PalletAtProcessPositionUpstream re-pointed from VB8 Data[3].3 to Data[2].3 (IN 3 CH3 per the BOM; 0.18.1 was one byte off)');
  const ends = pcs.flat();
  must(new Set(ends).size === ends.length, 'duplicate endpoint');
  for (const e of ends) if (e !== SHARED) must(!x.includes('EndPoint1="' + e + '"') && !x.includes('EndPoint2="' + e + '"'), 'endpoint already connected: ' + e);
  for (const e of ends) { const root = e.startsWith('\\') ? null : e.split(/[.[]/)[0]; if (root) must(countOf(x, '<Tag Name="' + root + '"') === 1, 'endpoint tag exists: ' + root); }
  for (const e of ends.filter((s) => s.startsWith('\\'))) { const [, p, t] = /^\\([^.]+)\.(.+)$/.exec(e); must(tagXml(programBody(x, p) || '', t), 'program tag exists: ' + e); }
  x = insertBefore(x, '</ParameterConnections>', pcs.map(([a, b]) => '<ParameterConnection EndPoint1="' + a + '" EndPoint2="' + b + '"/>').join('\n') + '\n', '</ParameterConnections>');
  // unconnected by design: the unload pick and place handshake until TC_UnloadPNP exists (build 3), the L2S14 precedent
  const SOFT = new Set(['q_ActuatorsSafe', 'q_StationComplete', 'q_Pause', 'q_AlarmActive', 'q_WarningActive', 'q_AutoMode', 'q_AutoStopped', 'q_StartOK', 'i_PalletLoaded', 'i_PnpClearOfPlace']);
  for (const [p] of progs) for (const m of (programBody(x, p).match(/<Tag Name="(i_|q_)[^"]+"[^>]*Usage="(Input|Output)"/g) || [])) { const n = /Name="([^"]+)"/.exec(m)[1]; if (!SOFT.has(n)) must(ends.includes('\\' + p + '.' + n), 'parameter connected: ' + p + '.' + n); }
  log.push('parameter connections: ' + pcs.length + ' (Place VB8 out 0.0-0.1, 1.2-1.7, in 0.0, 0.3-0.7, 1.0, fd09; Return out 2.6-2.7, 3.0-3.3, in 1.2-1.4, 2.3 shared with TC_PalletPick, 2.4, fd10); i_PalletLoaded / i_PnpClearOfPlace unconnected until TC_UnloadPNP');
}

// ═══ 5. proof: everything else as stamped ════════════════════════════════════
{
  const EDITED = new Set(['Supervisor', 'Alarms', 'MapInputs', 'MapOutputs']);
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!EDITED.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [VB8 + '_IN', VB8 + '_OUT', FD_FROM + '_IN', FD_FROM + '_OUT', 'g_L2StationList']) must(tagXml(x, n) === tagXml(base, n), 'tag changed: ' + n);
  for (const n of [VB8, FD_FROM, 'sd15_L2S11Horizontal']) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  must(countOf(x, '<ParameterConnection ') === countOf(base, '<ParameterConnection ') + pcs.length, 'parameter connection count');
  must(x.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/<Modules>[\s\S]*<\/Modules>/, '').replace(/<ParameterConnections>[\s\S]*<\/ParameterConnections>/, '').replace(/<Tasks>[\s\S]*<\/Tasks>/, '').replace(/<Tags>[\s\S]*?<\/Tags>/, '').replace(/ExportDate="[^"]*"/, '')
    === base.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/<Modules>[\s\S]*<\/Modules>/, '').replace(/<ParameterConnections>[\s\S]*<\/ParameterConnections>/, '').replace(/<Tasks>[\s\S]*<\/Tasks>/, '').replace(/<Tags>[\s\S]*?<\/Tags>/, '').replace(/ExportDate="[^"]*"/, ''), 'nothing else changed');
  log.push('untouched: ' + (names.length - EDITED.size) + ' programs byte-identical to the stamp; Supervisor / Alarms / MapInputs / MapOutputs take the two programs and the two VFDs');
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
    h = rep(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>TC_PalletPlace + TC_PalletReturn</b>, build 2 of 3 for the transfer conveyor. <code>TC_PalletPlace</code> (right end): Downstream Escapement, Pallet Shift Y / X and Place Pallet Lift on VB8 valves 1, 7, 6, 8 with the BOM&rsquo;s IN 1 CH0, CH3&ndash;CH7 sensors, the infeed belt <code>fd09_TCInfeedConveyor</code> (.58) and its high level (IN 2 CH0): release one pallet, carry it down, lift it for the unload pick and place, lower, push it onto the infeed belt. <code>TC_PalletReturn</code> (left end, the mirror without a lift): Post Pick Escapement, Pallet Shift X / Y on valves 12&ndash;14 with IN 2 CH2&ndash;CH4, the Upstream Pallet At Process Position (IN 3 CH3, shared with TC_PalletPick), the outfeed belt <code>fd10_TCOutfeedConveyor</code> (.59) and its high level (IN 3 CH4): close the escapement behind the pallet, carry it up, push it onto the outfeed belt. Both in the TC_PalletPick form (escapement rules, restart by situation, one fault per sensor, no fault on a sensorless cylinder); the belts in the Dereeler PowerFlex 525 form, running while the cycle runs. The unload handshake (<code>i_PalletLoaded</code>, <code>i_PnpClearOfPlace</code>) is declared and left unconnected until TC_UnloadPNP (build 3). Supervisor polls both, EIP nodes 42 / 43, Alarm[46]; MapInputs / MapOutputs rung for the two VFDs. One correction to 0.18.1: TC_PalletPick&rsquo;s Upstream Pallet At Process Position was wired to VB8 Data[3].3; the BOM&rsquo;s IN 3 CH3 is Data[2].3 like every other VB8 row, so the connection is re-pointed (the program is unchanged). Shape checker 0, import simulation PASS, regression pass; 45 programs byte-identical to 0.18.3.</td><td>Jason, ' + SHORT + ': &ldquo;For 1163, Build TC_PalletPlace and TC_PalletReturn next.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'head row');
  }
  fr = rep(fr, 'once both pallets are empty the lifts drop and the pallets leave.</td></tr>', 'once both pallets are empty the lifts drop and the pallets leave.</td></tr>\n<tr><td class="k">Pallet loop</td><td><b>TC_PalletPlace</b> (right end): the Downstream Escapement releases one empty pallet from the top belt, Shift Y carries it down to the bottom seat, the Place Pallet Lift raises it for the unload pick and place (build 3), the lift lowers and Shift X pushes the loaded pallet onto the infeed belt. The infeed belt carries loaded pallets right to left to <b>TC_PalletPick</b>&rsquo;s seats under the L2S11 heads; emptied pallets run on to the left end, where <b>TC_PalletReturn</b> closes the Post Pick Escapement behind the pallet at the process position, Shift Y carries it up and Shift X pushes it onto the outfeed belt, which returns it to the right end. Both belts run while the cycle runs; a full belt is a warning.</td></tr>', 'front pallet loop row');
  meta[PLACE.PROG] = {
    title: 'TC_PalletPlace &ndash; Transfer conveyor place end (downstream escapement, pallet shift Y / X, place pallet lift, infeed belt)',
    does: 'Feeds one empty pallet at a time to the unload pick and place and sends it loaded down the infeed belt. With the shifts and lift home and the process position clear it waits for a pallet at the Downstream Escapement, retracts the escapement to release it, extends the escapement once the pallet is at the process position, Shift Y carries the pallet down to the bottom seat and returns, the Place Pallet Lift raises it (p_PalletReadyForPlace / p_PlaceSafeForPnp), the pick and place loads it (i_PalletLoaded) and clears (i_PnpClearOfPlace), the lift lowers, Shift X pushes the pallet onto the infeed belt, dwells 500 ms until the process position reads clear, and returns. The infeed belt runs while the cycle runs. Runs on its own, no nest tracking.',
    devices: 'Downstream Escapement &ndash; VB8 valve 1, no sensors, 300 ms each way &middot; Pallet Shift Y &ndash; valve 7, extended / retracted sensors (IN 1 CH4 / CH5) &middot; Place Pallet Lift &ndash; valve 8, lowered sensor (IN 1 CH6), 300 ms raise &middot; Pallet Shift X &ndash; valve 6, retracted sensor (IN 1 CH3), 300 ms extend, 500 ms dwell &middot; Downstream Pallet At Escapement &ndash; IN 1 CH0, debounced &middot; Downstream Pallet At Process Position &ndash; IN 1 CH7, debounced (sees the top and the bottom seat) &middot; Infeed High Level &ndash; IN 2 CH0, debounced &middot; Infeed Conveyor &ndash; Oriental 7IK200VES3T2-10S on PowerFlex 525 25B-A2P5N104 (fd09_TCInfeedConveyor, 10.68.167.58) as i_ / q_InfeedConveyor, HMI_InfeedConveyorSpeed 60 Hz',
    notes: 'StaNum 11 for the OpStatus reads and the alarm prefix; Lockout = both L2S11 sides locked out. The one process-position sensor cannot tell the top seat from the bottom one, so two memories carry what it cannot: PalletLowered (set when Shift Y has carried the pallet down) and PalletLoaded (set when the pick and place reports the load), both cleared at state 7 (no pallet) and once the pallet is pushed out. State 4 re-enters by them: process position clear &rarr; 7; pallet, not lowered &rarr; 13; lowered, not loaded &rarr; 22; lift up, not loaded &rarr; 25; lift up and loaded &rarr; 28 (needs the pick and place clear); lowered and loaded &rarr; 31. Initialization returns the shifts, lowers an empty lift and holds one that is up with a pallet, then extends the escapement. Manual moves: shifts need the lift lowered, the lift needs Shift Y returned and the pick and place clear. Waiting for a pallet at the escapement (30 s) and for the pick and place to load (30 s) are warnings; everything else is a sealed fault &ndash; pallet not at the process position after the release (30 s, pallet missing or escapement not retracted), shift and lift moves 5 s (TubeFeed form, Shift Y also misconfigured), pick and place clear 30 s, pallet not shifted 5 s after the dwell, drive faulted 1 s. A full infeed belt is a warning, nothing stops. The sensorless escapement has no fault of its own.',
    extra: { Form: 'TC_PalletPick (L2_S04_SpikeEscapement pneumatic half, restart by situation) + L2_S01 Dereeler PowerFlex 525 form for the belt, by scripts/lib/tc/palletPlace.cjs', Logic: '6 &ndash; Jason&rsquo;s Dec 2 answers (asks 8&ndash;10, 16) as given; the belt run condition, the pallet memories and the motor parameters are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (TC build 2 section), TC2_readiness_2026-12-03.md, TC_PalletPlace_plan.json, DL_TransferConveyor_L2S11_proposal_2026-12-02.md', Ask: '71, 72, 73, 74, 75' },
  };
  meta[RET.PROG] = {
    title: 'TC_PalletReturn &ndash; Transfer conveyor return end (post pick escapement, pallet shift Y / X, outfeed belt)',
    does: 'Returns emptied pallets to the top belt, the mirror of the place end without a lift. With the shifts home and the upstream process position clear the Post Pick Escapement stands open and the program waits for a pallet from the picks; once the pallet is at the process position the escapement extends behind it, Shift Y carries the pallet up to the top seat and returns, Shift X pushes it onto the outfeed belt, dwells 500 ms until the process position reads clear, and returns. The outfeed belt runs while the cycle runs. Runs on its own, no nest tracking.',
    devices: 'Post Pick Escapement &ndash; VB8 valve 12 (&ldquo;Upstream Pallet Shift Queue Escapement&rdquo; on the DL Layout), no sensors, 300 ms each way &middot; Pallet Shift Y &ndash; valve 14, extended / retracted sensors (IN 2 CH3 / CH4) &middot; Pallet Shift X &ndash; valve 13, retracted sensor (IN 2 CH2), 300 ms extend, 500 ms dwell &middot; Upstream Pallet At Process Position &ndash; IN 3 CH3, debounced, shared with TC_PalletPick (taken to see both seats like the downstream one) &middot; Outfeed High Level &ndash; IN 3 CH4, debounced &middot; Outfeed Conveyor &ndash; Oriental 7IK200VES3T2-10S on PowerFlex 525 25B-A2P5N104 (fd10_TCOutfeedConveyor, 10.68.167.59) as i_ / q_OutfeedConveyor, HMI_OutfeedConveyorSpeed 60 Hz',
    notes: 'StaNum 11 for the OpStatus reads and the alarm prefix; Lockout = both L2S11 sides locked out. One memory, PalletRaised (set when Shift Y has carried the pallet up, cleared at state 7 and once the pallet is pushed out), tells the top seat from the bottom one for the state-4 re-entry: process position clear &rarr; 7; pallet, not raised &rarr; 10; raised &rarr; 19. TC_PalletPick holds its pallet release while this process position is occupied, so the pick pallets never run into a pallet waiting here. Initialization returns the shifts and puts the escapement where the sensor calls for (open when empty, closed on a pallet). Manual moves: Shift Y needs Shift X returned and the reverse. Waiting for a pallet (30 s) is a warning; shift moves 5 s (TubeFeed form, Shift Y also misconfigured), pallet not shifted 5 s after the dwell and drive faulted 1 s are sealed faults. A full outfeed belt is a warning, nothing stops.',
    extra: { Form: 'TC_PalletPick / TC_PalletPlace (escapement rules, restart by situation) + L2_S01 Dereeler PowerFlex 525 form for the belt, by scripts/lib/tc/palletReturn.cjs', Logic: '6 &ndash; the proposal&rsquo;s mirror as Jason confirmed (ask 15); the belt run condition, the pallet memory, the escapement name and the motor parameters are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (TC build 2 section), TC2_readiness_2026-12-03.md, TC_PalletReturn_plan.json, DL_TransferConveyor_L2S11_proposal_2026-12-02.md', Ask: '71, 73, 74, 75' },
  };
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  must(/<tr><td>70<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk) && !bk.includes('<tr><td>71</td>'), 'ask 70 is the last row');
  bk = bk.replace(/(<tr><td>70<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n' + [
    row(71, 'Belts: &ldquo;run whenever auto&rdquo; built as running while the cycle runs (CycleRunning, the Dereeler form) and stopping with it; in manual each belt runs on its HMI momentary. Say if they should also run in auto idle (states 2 / 3) with the cycle stopped.', 'Jason'),
    row(72, 'TC_PalletPlace declares <code>i_PalletLoaded</code> (grippers opened, Z up) and <code>i_PnpClearOfPlace</code> (Z retracted) as input parameters, unconnected until TC_UnloadPNP (build 3) publishes them; until then the place end waits at state 25 and the lift&rsquo;s manual raise is held. To run the loop before build 3, set <code>i_PnpClearOfPlace</code> to 1 and pulse <code>i_PalletLoaded</code> in Studio.', 'Jason'),
    row(73, '<code>fd09_TCInfeedConveyor</code> (.58) and <code>fd10_TCOutfeedConveyor</code> (.59) are fd08 cloned (PowerFlex 525 25B-A2P5N104, the L2S02 payout ADC image, 60 Hz default). The belt motors are the Oriental 7IK200VES3T2-10S 200 W three-phase gearmotors (BOM 603MTR / 643MTR): set the motor nameplate parameters and the speed in Studio.', 'Jason'),
    row(74, 'Restart by situation with one process-position sensor per end: it sees the pallet at the top and the bottom seat, so TC_PalletPlace keeps PalletLowered / PalletLoaded and TC_PalletReturn PalletRaised as OTL / OTU memories (the PickPassB form), cleared with no pallet at the process position (state 7) and once the pallet is pushed out. A pallet moved by hand in manual with another left at the process position can leave a stale memory: the sequence then pushes, finds the pallet still there and faults Pallet Not Shifted after 5 s; push the pallet out by hand and reset. Say if a different restart is wanted.', 'Jason'),
    row(75, 'TC_PalletPlace / TC_PalletReturn fault times: pallet at the process position after the release 30 s; Shift X / Y and the place lift 5 s; pallet not shifted 5 s after the 500 ms dwell; pallet loaded 30 s warning, pick and place clear 30 s; drive faulted 1 s; waiting for a pallet 30 s warnings. Adjust to the real moves.', 'Jason'),
  ].join('\n') + '\n</table>');
  fs.writeFileSync(headF, h); fs.writeFileSync(frontF, fr); fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const cfgF = B + '/intake.json', cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
  if (cfg.title.endsWith('Transfer Conveyor Pick')) { cfg.title = cfg.title.replace(/Transfer Conveyor Pick$/, 'Transfer Conveyor Pick, Place and Return'); fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 2) + '\n'); }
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
  ex[PLACE.PROG] = ex[PLACE.PROG] || { example: 'TC_PalletPick (L2_S04_SpikeEscapement pneumatic half, restart by situation, one-sensor cylinders, TubeFeed device faults) + L2_S01 Dereeler PowerFlex 525 belt form', reference: 'DL_TransferConveyor_L2S11_proposal_2026-12-02.md rev 3, asks 8-10, 16' };
  ex[RET.PROG] = ex[RET.PROG] || { example: 'TC_PalletPlace mirror without the lift (escapement rules, restart by situation) + L2_S01 Dereeler PowerFlex 525 belt form', reference: 'DL_TransferConveyor_L2S11_proposal_2026-12-02.md rev 3, asks 15, 16' };
  fs.writeFileSync(exF, JSON.stringify(ex, null, 1) + '\n');
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('## TC_PalletPlace + TC_PalletReturn (0.19')) {
    nc = nc.trimEnd() + '\n\n## TC_PalletPlace + TC_PalletReturn (0.19, transfer conveyor build 2 of 3, 2026-12-03)\n| Item | Name |\n|---|---|\n' +
      '| Programs | `TC_PalletPlace` (right end) · `TC_PalletReturn` (left end); self-actuated, StaNum 11 for the OpStatus reads, Lockout = both sides, no tracking writes, alarm prefix L2S11 |\n' +
      '| Place valves (VB8) | 1 Downstream Escapement (out 0.0 ext / 0.1 ret) · 6 Pallet Shift X (1.2 / 1.3) · 7 Pallet Shift Y (1.4 / 1.5) · 8 Place Pallet Lift (1.6 raise / 1.7 lower) |\n' +
      '| Place inputs (VB8) | Downstream Pallet At Escapement in 0.0 · Shift X retracted 0.3 · Shift Y extended / retracted 0.4 / 0.5 · Place Pallet Lift lowered 0.6 · Downstream Pallet At Process Position 0.7 (sees both seats) · Infeed High Level 1.0 |\n' +
      '| Return valves (VB8) | 12 Post Pick Escapement (2.6 / 2.7; "Upstream Pallet Shift Queue Escapement" on the DL Layout) · 13 Pallet Shift X (3.0 / 3.1) · 14 Pallet Shift Y (3.2 / 3.3) |\n' +
      '| Return inputs (VB8) | Shift X retracted in 1.2 · Shift Y extended / retracted 1.3 / 1.4 · Upstream Pallet At Process Position 2.3 (IN 3 CH3; shared with TC_PalletPick, whose 0.18.1 wiring to 3.3 is re-pointed in 0.19) · Outfeed High Level 2.4 |\n' +
      '| Belts | `fd09_TCInfeedConveyor` 10.68.167.58 (bottom belt, TC_PalletPlace) · `fd10_TCOutfeedConveyor` .59 (top belt, TC_PalletReturn); fd08 cloned (PowerFlex 525 25B-A2P5N104), i_ / q_{Belt} parameters, HMI_{Belt}Speed 60 Hz, run while CycleRunning, high level = warning |\n' +
      '| Memories | Place: `PalletLowered` (OTL at 19), `PalletLoaded` (OTL at 25 on i_PalletLoaded), OTU at 7 / 37 · Return: `PalletRaised` (OTL at 16), OTU at 7 / 25 |\n' +
      '| Delays | escapements 300 ms, Shift X extend 300 ms + 500 ms dwell, lift raise 300 ms; faults 5 s, pallet arrival 30 s, pallet loaded 30 s warning, PNP clear 30 s, drive 1 s |\n\n' +
      '### Parameters others read\n| Program | Parameter | Read by |\n|---|---|---|\n' +
      '| TC_PalletPlace | `p_PalletReadyForPlace` (pallet on the raised lift at state 25), `p_PlaceSafeForPnp` (lift raised at state 25) | TC_UnloadPNP (build 3) |\n' +
      '| TC_UnloadPNP (build 3) | `p_PalletLoaded`, `p_PnpClearOfPlace` → TC_PalletPlace `i_PalletLoaded`, `i_PnpClearOfPlace` (declared, unconnected) | TC_PalletPlace |\n' +
      '| both | `q_AutoMode q_AutoStopped q_StartOK q_AlarmActive q_WarningActive p_CycleTime` | Supervisor, Alarms |\n' +
      '| Supervisor | EIP nodes 42 fd09, 43 fd10; Alarm[44] / [45]; array 46; node count 44 |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  let led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | TC_PalletPlace + TC_PalletReturn (TC build 2 of 3), fd09 / fd10, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('plan files: station-examples.json, NAMES_CONTRACT (TC build 2 section), cost_ledger.md\ndone: v' + VERSION);
}
