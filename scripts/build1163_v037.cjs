#!/usr/bin/env node
'use strict';
/**
 * build1163_v037.cjs — 1163 v0.37: the L2S1 / L2S2 tube pick and place heads on the v0.36.2 stamp.
 *
 *   node scripts/build1163_v037.cjs [--dry] [--no-cover]
 *
 *   Adds L2_S01_TubePNPUpstream / Downstream (StaNum 1, VB9) and L2_S02_TubePNPUpstream / Downstream (StaNum 2, StaNumPre 1, VB10) from
 *   scripts/lib/s1/tubePNP.cjs, the vb09_MainAssembly node (.95, in 4 / out 4, vb08 form) with its buffer tags, I/O map CPS, Supervisor EIP
 *   node and loss alarm, the 84 parameter connections (VB9 all, VB10 bytes 0-2 in / 2-5 out), and takes the four programs into the indexer
 *   (stations complete, actuators safe, pause, StationCompleteTimes[1] / [2]), the Supervisor and the Alarms roll-up. Everything else stays
 *   byte-identical to the stamp. Then gates, deliver, stamp, cover note (sources + document).
 *   Proposal: generated/1163/L2S01_S02_TUBE_PNP_PROPOSAL.md (asks 128-138 answered by Jason, 2026-12-18). The feeders are not touched.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, insertAfter, countOf, rep1, guid, moduleXml, alarmElemL5K, alarmElemDec } = H;
const PNP = require('./lib/s1/tubePNP.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const V54 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const JOB = '1163', M = '1163_Haemonetics', VERSION = '0.37', BASEV = '0.36.2', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => new RegExp('^1163_Haemonetics_v' + BASEV.replace(/\./g, '\\.') + '_\\d{4}-\\d{2}-\\d{2}\\.L5X$').test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
const SUBNET = '10.68.167.';
const SIDES = ['Upstream', 'Downstream'], AB = { Upstream: 'A', Downstream: 'B' };
const log = [];
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const v = fs.readFileSync(V54, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); const m = H.progRe(prog).exec(x); x = x.slice(0, m.index) + b + x.slice(m.index + m[0].length); };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };
fs.mkdirSync(PROGDIR, { recursive: true });

// ═══ 1. the four programs ══════════════════════════════════════════════════
const STATIONS = [
  { sta: 1, staPre: null, prefix: 'L2S01 Tube Load: ', vb: 'vb09_MainAssembly', outBase: 0, after: 'L2_S01_TubeFeedUpstream', sched: 'L2_S01_DereelerDownstream' },
  { sta: 2, staPre: 1, prefix: 'L2S02 Tube Load: ', vb: 'vb10_MainAssembly', outBase: 2, after: 'L2_S02_TubeFeedUpstream', sched: 'L2_S02_DereelerDownstream' },
];
const PROGS = []; // { name, xml, sta, side, vb, outBase }
for (const s of STATIONS) {
  const built = SIDES.map((side) => {
    const cfg = { sta: s.sta, staPre: s.staPre, side, ab: AB[side], feeder: 'L2_S' + String(s.sta).padStart(2, '0') + '_TubeFeed' + side, prefix: s.prefix };
    const g = PNP.build({ S01, S05, TRK, cfg });
    must(g.PROG === PNP.progName(s.sta, side), 'program name');
    return { name: g.PROG, xml: g.xml, sta: s.sta, side, vb: s.vb, outBase: s.outBase };
  });
  // Downstream is the Upstream twin: only the side word, the nest letter and the OpStatus bit letter differ
  const strip = (t) => t.replace(/\[\d+,'/g, "[n,'").replace(/\$00/g, '').replace(/Name="LEN"[^>]*Value="\d+"/g, 'LEN');
  must(strip(built[1].xml) === strip(built[0].xml.split('Upstream').join('Downstream').replace(/NestNumA\b/g, 'NestNumB').replace(/(SingleStep|SingleCycle|SingleTrigger|SingleDisableTracking|SingleClearTracking|Lockout|DryRun|Attempts|Successes|Failures|Efficiency|HMIColorStatus)A\b/g, '$1B')), 'L2_S0' + s.sta + ' Downstream is the Upstream twin');
  const afterB = programBody(x, s.after) || fail(s.after);
  for (const p of built) must(!programBody(x, p.name), 'program already present: ' + p.name);
  // alphabetical among the station's programs: TubeFeedUpstream < TubePNPDownstream < TubePNPUpstream
  x = x.replace(afterB, () => afterB + '\n' + built[1].xml + '\n' + built[0].xml);
  x = insertAfter(x, '<ScheduledProgram Name="' + s.sched + '"/>', '\n<ScheduledProgram Name="' + built[0].name + '"/>\n<ScheduledProgram Name="' + built[1].name + '"/>', 'MainTask schedule ' + s.sched);
  for (const p of built) { fs.writeFileSync(path.join(PROGDIR, p.name + '.xml'), p.xml); log.push('program ' + p.name + ': ' + rungList(p.xml).length + ' rungs, ' + countOf(p.xml, '<Tag Name=') + ' tags'); PROGS.push(p); }
}
const NAMES = PROGS.map((p) => p.name);
const NEST_ = '\\L2_Tracking.p_Data.Nest[NestNumCurrent]';
{ // the machine's rules, read back from the generated text
  for (const p of PROGS) {
    const r02 = rungList(getRoutine(p.xml, 'R02_StateTransitions')).map(rungText), r03 = rungList(getRoutine(p.xml, 'R03_StateLogic')).map(rungText), r01 = rungList(getRoutine(p.xml, 'R01_Inputs')).map(rungText);
    must(r02.filter((t) => /MOVE\(\d+,Control\.StateReg\)/.test(t)).every((t) => (t.match(/MOVE\(\d+,Control\.StateReg\)/g) || []).length === 1), p.name + ': one destination per rung');
    must(r03.some((t) => t === '[XIC(Status.State[13]) OTL(HoldingTube) ,XIC(GripperOpened) OTU(HoldingTube) ];'), p.name + ': held tube cleared on the gripper opened alone');
    must(r02.some((t) => t.startsWith('[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[40]) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,')), p.name + ': 3 / 124 -> 4 resume');
    must(r02.some((t) => /XIC\(Status\.State\[4\]\) XIC\(HoldingTube\) \[XIC\(\\L2_S00_IndexerNoSP\.q_WaitStationsComplete\)/.test(t) && t.endsWith('MOVE(16,Control.StateReg);')), p.name + ': held tube re-enters at 16 behind the indexer wait');
    must(!/RestartState/.test(r02.filter((t) => /MOVE\((4|7|16|19)\,/.test(t)).join('')), p.name + ': RestartState never branched on');
    must(r01.some((t) => t.endsWith('OTE(ZAxisAtPick);') && /XIC\(i_LeadingZAxisExtended\)XIC\(i_TrailingZAxisExtended\)/.test(t)) && r01.some((t) => t.endsWith('OTE(ZAxisAtPlace);') && /XIO\(i_LeadingZAxisExtended\)XIO\(i_TrailingZAxisExtended\)[^;]*TON\(ZAxisPlaceDelay/.test(t)), p.name + ': Z pick / place per ask 138');
    must(r03.some((t) => t === 'XIC(ZAxisRetracted)XIC(NestOpenerRetracted)OTE(q_ActuatorsSafe);'), p.name + ': actuators safe = Z and nest opener retracted');
    const logic = [...r01, ...r02, ...r03, ...rungList(getRoutine(p.xml, 'R20_Alarms')).map(rungText)].join('\n');
    must(countOf(logic, 'q_TubeGood') === 0 && countOf(logic, 'ConsecFails') === 0 && countOf(logic, 'FailureType') === 0 && countOf(logic, 'OTL(' + NEST_ + '.PartStatus.Station[StaNum].Failure)') === 0, p.name + ': no failure path');
    must(!/\b(EQU|NEQ|LES|GRT|LEQ|GEQ|LIM|MOV)\(/.test(p.xml), p.name + ': v37 vocabulary');
    must((p.sta === 1) === !tagXml(p.xml, 'StaNumPre'), p.name + ': StaNumPre only at station 2');
    must((p.sta === 1) === /PartLoaded\) ,OTL/.test(r02.find((t) => /MOVE\(34,/.test(t))), p.name + ': PartLoaded written at station 1 only');
  }
}

// ═══ 2. vb09_MainAssembly: vb08 (3 input modules, generic SINT in 4 / out 4) cloned, .95 ═══
const VB9 = 'vb09_MainAssembly', VB9_IP = '95', VB9_EIP = 'Loss Of VB9 Valve Bank EIP';
{
  const VB8 = 'vb08_MainAssembly';
  let m = moduleXml(x, VB8);
  must(/PrimCxnInputSize="4" PrimCxnOutputSize="4"/.test(m) && countOf(m, VB8) === 1 && m.includes('Address="' + SUBNET + '94"'), 'vb08 form: in 4 / out 4 at .94');
  m = m.split(VB8).join(VB9).replace(/Address="[^"]*" Type="Ethernet"/, 'Address="' + SUBNET + VB9_IP + '" Type="Ethernet"').replace(/DataExchangeId="\{[^}]*\}"/, 'DataExchangeId="' + guid() + '"');
  m = m.replace(/<Description>\s*<!\[CDATA\[[\s\S]*?\]\]>\s*<\/Description>/, '<Description>\n<![CDATA[EX600 with (3) 8 Point Digital Input Modules, 12 Station Valve Bank]]>\n</Description>');
  must(!x.includes('<Module Name="' + VB9 + '"') && countOf(x, VB9) === 0 && countOf(x, 'vb09') === 0, 'vb09 free');
  x = insertBefore(x, '<Module Name="vb10_MainAssembly"', m + '\n', 'vb10 module');
  const cloneTag = (from, to) => { const t = tagXml(x, from) || fail('tag ' + from); return t.replace('<Tag Name="' + from + '"', '<Tag Name="' + to + '"'); };
  const vbIn = cloneTag(VB8 + '_IN', VB9 + '_IN'), vbOut = cloneTag(VB8 + '_OUT', VB9 + '_OUT');
  for (const t of [vbIn, vbOut]) must(countOf(t, '<Element Index=') === 4 && /SINT_4Bytes/.test(t), 'vb09 buffer tag 4 bytes');
  const last = tagXml(x, VB8 + '_OUT') || fail(VB8 + '_OUT');
  x = x.replace(last, () => last + '\n' + vbIn + '\n' + vbOut);
  log.push('module ' + VB9 + ' (.' + VB9_IP + ', in 4 / out 4, the vb08 form) + two controller tags');
}

// ═══ 3. MapInputs / MapOutputs: VB9 in the general rung before VB10 ═════════
for (const [prog, dir] of [['MapInputs', 'Inputs'], ['MapOutputs', 'Outputs']]) editRoutine(prog, 'R01_Logic', (r) => {
  const cps = (mod) => dir === 'Inputs' ? 'CPS(' + mod + ':I,' + mod + '_IN,1)' : 'CPS(' + mod + '_OUT,' + mod + ':O,1)';
  const i = r.findIndex((rg) => rungText(rg).includes(cps('vb10_MainAssembly')));
  must(i >= 0, prog + ' general rung');
  r[i] = setRungText(r[i], rep1(rungText(r[i]), ',' + cps('vb10_MainAssembly'), ',' + cps(VB9) + ' ,' + cps('vb10_MainAssembly'), prog + ' general devices'));
  return r;
});

// ═══ 4. indexer: stations complete, actuators safe, pause, StationCompleteTimes[1] / [2] ═══
const G3 = '\\L2_S03_SolventGripper.';
const P = (n) => '\\' + n + '.';
editRoutine('L2_S00_IndexerNoSP', 'R01_Inputs', (r) => {
  r[2] = setRungText(r[2], rep1(rungText(r[2]), 'XIC(' + G3 + 'q_StationComplete)', NAMES.map((n) => 'XIC(' + P(n) + 'q_StationComplete)').join('') + 'XIC(' + G3 + 'q_StationComplete)', 'indexer stations complete'));
  r[3] = setRungText(r[3], rep1(rungText(r[3]), 'XIC(' + G3 + 'q_ActuatorsSafe)', NAMES.map((n) => 'XIC(' + P(n) + 'q_ActuatorsSafe)').join('') + 'XIC(' + G3 + 'q_ActuatorsSafe)', 'indexer actuators safe'));
  r[4] = setRungText(r[4], rep1(rungText(r[4]), '[XIC(' + G3 + 'q_Pause) MOVE(3,PauseReason) ,', '[' + PROGS.map((p) => 'XIC(' + P(p.name) + 'q_Pause) MOVE(' + p.sta + ',PauseReason) ,').join('') + 'XIC(' + G3 + 'q_Pause) MOVE(3,PauseReason) ,', 'indexer pause'));
  return r;
});
editRoutine('L2_S00_IndexerNoSP', 'R03_StateLogic', (r) => {
  must(rungText(r[r.length - 1]).includes('StationCompleteTimes[3]'), 'L2_S00 R03 tail');
  const used = new Set([...programBody(x, 'L2_S00_IndexerNoSP').matchAll(/ONS\(ONS\.(\d+)\)/g)].map((m) => +m[1]));
  must(!used.has(12) && !used.has(13), 'indexer ONS.12 / .13 free');
  // one record per station, from the Upstream head (the ONS word has three bits left)
  return [...r, newRung('Record Ok To Index For Each Station', 'XIC(\\L2_S01_TubePNPUpstream.q_StationComplete)ONS(ONS.12)DIV(CycleTimer.ACC,1000,StationCompleteTimes[1]);'),
    newRung('', 'XIC(\\L2_S02_TubePNPUpstream.q_StationComplete)ONS(ONS.13)DIV(CycleTimer.ACC,1000,StationCompleteTimes[2]);')];
});

// ═══ 5. Supervisor: the four programs polled after their station's feeders, VB9 EIP node + loss alarm ═══
const byStation = (fn) => STATIONS.map((s) => [s, PROGS.filter((p) => p.sta === s.sta)]).map(([s, ps]) => fn(s, ps));
editRoutine('Supervisor', 'R01_Inputs', (r) => r.map((rg) => {
  const t = rungText(rg);
  const m = /OTE\((AllSMInAuto|MachineStopped|StartOK)\);$/.exec(t);
  if (!m) return rg;
  const q = { AllSMInAuto: 'q_AutoMode', MachineStopped: 'q_AutoStopped', StartOK: 'q_StartOK' }[m[1]];
  let s = t;
  byStation((st_, ps) => { const anchor = 'XIC(\\' + st_.sched + '.' + q + ')'; s = rep1(s, anchor, anchor + ps.map((p) => 'XIC(' + P(p.name) + q + ')').join(''), 'Supervisor ' + m[1] + ' L2_S0' + st_.sta); });
  return setRungText(rg, s);
}));
for (const n of NAMES) must(countOf(programBody(x, 'Supervisor'), P(n) + 'q_') === 3, 'Supervisor polls ' + n + ' three times');
let NODE0, ALARM0;
{
  const sup = programBody(x, 'Supervisor');
  NODE0 = +(/GE\(EIPStatusCount,(\d+)\)MOVE\(0,EIPStatusCount\);/.exec(sup) || fail('EIP count rung'))[1];
  ALARM0 = +(/Dimensions="(\d+)"/.exec(tagXml(sup, 'Alarm')) || fail('Supervisor Alarm'))[1];
  must(sup.includes('EQ(EIPStatusCount,' + (NODE0 - 1) + ') AOI_EIPStatus(vb10_MainAssemblyEIP,vb10_MainAssembly)'), 'vb10 is the last EIP node (' + (NODE0 - 1) + ')');
}
const ALARM_N = ALARM0 + 1;
editRoutine('Supervisor', 'R15_EIPMonitor', (r) => r.map((rg) => rungText(rg) === 'GE(EIPStatusCount,' + NODE0 + ')MOVE(0,EIPStatusCount);' ? setRungText(rg, 'GE(EIPStatusCount,' + (NODE0 + 1) + ')MOVE(0,EIPStatusCount);') : rg));
must(programBody(x, 'Supervisor').includes('GE(EIPStatusCount,' + (NODE0 + 1) + ')'), 'EIP node count ' + (NODE0 + 1));
editRoutine('Supervisor', 'R20_Alarms', (r) => {
  const i = r.findIndex((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + (NODE0 - 1) + ') AOI_EIPStatus('));
  must(i > 0 && !r.some((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + NODE0 + ')')), 'Supervisor R20 last EIP rung');
  const add = newRung(VB9_EIP + ' Communications', '[XIC(g_MachineBasic.PowerUpCP) EQ(EIPStatusCount,' + NODE0 + ') AOI_EIPStatus(' + VB9 + 'EIP,' + VB9 + ') XIO(' + VB9 + 'EIP.ComOK) ,XIC(Alarm[' + ALARM0 + '].Active) XIO(q_FaultReset) ]OTE(Alarm[' + ALARM0 + '].Active);');
  return [...r.slice(0, i + 1), add, ...r.slice(i + 1)];
});
{
  let sup = programBody(x, 'Supervisor');
  const eipTpl = tagXml(sup, 'vb10_MainAssemblyEIP') || fail('Supervisor vb10_MainAssemblyEIP');
  must(!tagXml(sup, VB9 + 'EIP'), 'Supervisor tag free: ' + VB9 + 'EIP');
  sup = sup.replace(eipTpl, () => eipTpl.replace('Name="vb10_MainAssemblyEIP"', 'Name="' + VB9 + 'EIP"') + '\n' + eipTpl);
  let al = tagXml(sup, 'Alarm') || fail('Supervisor Alarm');
  const oldDec = [...al.matchAll(/<Element Index="\[\d+\]">[\s\S]*?<\/Element>/g)].map((m) => m[0]);
  must(oldDec.length === ALARM0, 'Supervisor Alarm decorated elements');
  const msgs = Array.from({ length: ALARM_N }, (_, i) => i < ALARM0 ? (/<!\[CDATA\['([^']*)'\]\]>/.exec(oldDec[i]) || [, ''])[1] : '');
  msgs[ALARM0] = VB9_EIP + ' Communications';
  const head = al.slice(0, al.indexOf('<Data Format="L5K">')).replace('Dimensions="' + ALARM0 + '"', 'Dimensions="' + ALARM_N + '"');
  al = head + '<Data Format="L5K">\n<![CDATA[[' + msgs.map(alarmElemL5K).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="AlarmData" Dimensions="' + ALARM_N + '">\n' + msgs.map((s, i) => alarmElemDec(i, s)).join('\n') + '\n</Array>\n</Data>\n</Tag>';
  sup = replaceTagIn(sup, 'Alarm', al);
  replaceProgram('Supervisor', sup);
  log.push('Supervisor: four programs polled, EIP node ' + NODE0 + ' = VB9 (count ' + (NODE0 + 1) + '), Alarm[' + ALARM0 + '] ' + VB9_EIP + ' Communications, array ' + ALARM_N);
}

// ═══ 6. Alarms roll-up ═════════════════════════════════════════════════════
editRoutine('Alarms', 'R01_Logic', (r) => r.map((rg) => {
  const t = rungText(rg);
  const m = /OTE\(p_NoMachine(Faults|Warnings)\);$/.exec(t);
  if (!m) return rg;
  const q = m[1] === 'Faults' ? 'q_AlarmActive' : 'q_WarningActive';
  let s = t;
  byStation((st_, ps) => { const anchor = 'XIO(\\' + st_.sched + '.' + q + ')'; s = rep1(s, anchor, anchor + ps.map((p) => 'XIO(' + P(p.name) + q + ')').join(''), 'Alarms ' + m[1] + ' L2_S0' + st_.sta); });
  return setRungText(rg, s);
}));
for (const n of NAMES) must(countOf(programBody(x, 'Alarms'), P(n) + 'q_') === 2, 'Alarms roll-up ' + n);

// ═══ 7. parameter connections ══════════════════════════════════════════════
{
  const pcs = [];
  for (const p of PROGS) {
    const pt = PNP.points(p.side, p.outBase);
    for (const [tag, [byte, bit]] of pt.inputs) pcs.push([p.vb + '_IN.Data[' + byte + '].' + bit, P(p.name) + tag]);
    for (const [tag, [byte, bit]] of pt.outputs) pcs.push([P(p.name) + tag, p.vb + '_OUT.Data[' + byte + '].' + bit]);
  }
  must(pcs.length === 84, '84 points');
  const ends = pcs.flat();
  must(new Set(ends).size === ends.length, 'duplicate endpoint');
  for (const e of ends) must(!x.includes('EndPoint1="' + e + '"') && !x.includes('EndPoint2="' + e + '"'), 'endpoint already connected: ' + e);
  for (const e of ends.filter((s) => !s.startsWith('\\'))) must(countOf(x, '<Tag Name="' + e.split(/[.[]/)[0] + '"') === 1, 'endpoint tag exists: ' + e);
  for (const e of ends.filter((s) => s.startsWith('\\'))) { const [, pr, t] = /^\\([^.]+)\.(.+)$/.exec(e); must(tagXml(programBody(x, pr) || '', t), 'program tag exists: ' + e); }
  // VB10's own coils and its IN1-IN3 bytes were free on the stamp (the S03 points sit on bytes 2-5 in and 0-1 out)
  must(pcs.filter(([a, b]) => /vb10_MainAssembly_OUT\.Data\[([2-5])\]/.test(b)).length === 20 && pcs.filter(([a]) => /vb10_MainAssembly_IN\.Data\[([0-2])\]/.test(a)).length === 22, 'VB10 bytes');
  must(pcs.filter(([a, b]) => /vb09_MainAssembly_OUT\.Data\[([0-2])\]/.test(b)).length === 20 && pcs.filter(([a]) => /vb09_MainAssembly_IN\.Data\[([0-2])\]/.test(a)).length === 22, 'VB9 bytes');
  // every input / output tag of the four programs is connected
  for (const p of PROGS) for (const t of [...p.xml.matchAll(/<Tag Name="([^"]+)"[^>]*Usage="(?:Input|Output)"/g)].map((m) => m[1])) {
    if (/^q_(AlarmActive|WarningActive|AutoMode|AutoStopped|StartOK|ActuatorsSafe|StationComplete|Pause)$/.test(t)) continue;
    const e = P(p.name) + t;
    must(pcs.some(([a, b]) => a === e || b === e), 'point connected: ' + e);
  }
  x = insertBefore(x, '</ParameterConnections>', pcs.map(([a, b]) => '<ParameterConnection EndPoint1="' + a + '" EndPoint2="' + b + '"/>').join('\n') + '\n', '</ParameterConnections>');
  log.push('parameter connections: ' + pcs.length + ' added (VB9 44, VB10 40; ' + countOf(x, '<ParameterConnection ') + ' in all)');
}

// ═══ 8. proof: every other program stays as stamped ═════════════════════════
{
  const EDITED = new Set(['Supervisor', 'Alarms', 'MapInputs', 'MapOutputs', 'L2_S00_IndexerNoSP']);
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!EDITED.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  for (const n of ['vb08_MainAssembly_IN', 'vb08_MainAssembly_OUT', 'vb10_MainAssembly_IN', 'vb10_MainAssembly_OUT', 'g_L2StationList', 'g_L1StationList']) must(tagXml(x, n) === tagXml(base, n), 'tag changed: ' + n);
  for (const s of ['L2_S01_TubeFeedUpstream', 'L2_S01_TubeFeedDownstream', 'L2_S02_TubeFeedUpstream', 'L2_S02_TubeFeedDownstream']) must(programBody(x, s) === programBody(base, s), 'feeder changed: ' + s);
  log.push('untouched: ' + (names.length - EDITED.size) + ' programs (the four feeders among them) and every module byte-identical to the ' + BASEV + ' stamp');
}

// ═══ 9. write + gates ══════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
for (const n of NAMES) must(countOf(x, '<Program Name="' + n + '"') === 1 && countOf(x, '<ScheduledProgram Name="' + n + '"/>') === 1, n + ' scheduled once');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
fs.mkdirSync(path.join(PROGDIR, '..', 'controller'), { recursive: true });
fs.writeFileSync(path.join(PROGDIR, '..', 'controller', 'Tasks.xml'), (/<Tasks>[\s\S]*?<\/Tasks>/.exec(x) || [''])[0]);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...NAMES.map((n) => path.join(PROGDIR, n + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS') + '\n' + lint.out.trim().split('\n').slice(-30).map((l) => '    ' + l).join('\n'));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine + template AOIs: ' + eng.out.trim().split('\n').slice(-2).join(' | '));
must(eng.code === 0, 'applyStateEngine');
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict) || process.argv.includes('--verbose')) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW|warn/i.test(l)).slice(0, 80).join('\n'));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed; nothing delivered');
if (DRY) { console.log('--dry: nothing delivered'); process.exit(0); }

// ═══ 10. deliver + stamp ═══════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ 11. cover note: sources, then the document ════════════════════════════
if (!NO_COVER) {
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  const soft = (s, a, b, what) => { if (s.split(a).length !== 2) { console.log('  (anchor not found once, skipped: ' + what + ')'); return s; } return s.replace(a, () => b); };
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>L2S1 / L2S2 tube pick and place</b>, four programs: <code>L2_S01_TubePNPUpstream</code> / <code>Downstream</code> (station 1, VB9) and <code>L2_S02_TubePNPUpstream</code> / <code>Downstream</code> (station 2, previous station 1, VB10), one pneumatic head per nest side (Upstream = nest A, Downstream = nest B): X, Z, gripper and nest opener as a leading and a trailing cylinder on one valve, a top retainer plate. Sequence per the designer&rsquo;s Dec 18 description: wait for the index, wait for the feeder&rsquo;s tube (<code>q_TubeReady</code>), Z down, grip, retainer back, Z up, X over with the retainer out and the nest open, Z down, nest closed, release (PartLoaded at station 1, Success), Z up, X back. Z pick and place are different elevations (Jason, ask 138): pick on the extended switches, place by delay with every switch off. A held tube survives every stop and resumes at state 16 behind the indexer wait; initialization never opens a gripper that holds a tube. <code>q_ActuatorsSafe</code> = Z and nest opener retracted (Jason). New node <code>vb09_MainAssembly</code> (.95, in 4 / out 4), 84 parameter connections, indexer / Supervisor / Alarms lists. The feeders are untouched (their staging-empty and leading-edge changes are a later session). Asks 128&ndash;138 answered by Jason before the build; no review (Jason, Dec 2).</td></tr>\n</table>\n<h2>What I was given</h2>', 'head revision table');
    h = soft(h, '<tr><td class="k"><b>Hardware</b></td><td>', '<tr><td class="k"><b>Hardware</b></td><td><b>L2S1 / L2S2 PNP</b>: <code>vb09_MainAssembly</code> (.95, EX600 generic SINT in 4 / out 4: IN1&ndash;IN3 bytes 0&ndash;2, 12 coils bytes 0&ndash;2) for station 1; station 2 on <code>vb10_MainAssembly</code> IN1&ndash;IN3 bytes 0&ndash;2 and its own coils bytes 2&ndash;5. Per head: leading / trailing nest opener retracted, X extended / retracted, Z extended / retracted switches and the top retainer retracted switch; valves 1 nest opener, 2 X, 3 Z, 4 gripper, 5 top retainer (Upstream), 6&ndash;10 the same Downstream; 1, 3, 6, 8 closed-center (nest openers, Z), the rest 5/2 double (Jason). &middot; ', 'Hardware row');
    fs.writeFileSync(headF, h);
  }
  for (const p of PROGS) {
    const sideTxt = p.side === 'Upstream' ? 'upstream head, nest A' : 'downstream head, nest B';
    const v0 = p.side === 'Upstream' ? 1 : 6, vbn = p.sta === 1 ? 'VB9' : 'VB10', ob = p.outBase;
    const pt = PNP.points(p.side, ob);
    const inb = Object.fromEntries(pt.inputs.map(([t, [by, bi]]) => [t, by + '.' + bi]));
    const coil = (i) => { const [, [by, bi]] = pt.outputs[i]; const [, [by2, bi2]] = pt.outputs[i + 1]; return by + '.' + bi + ' / ' + by2 + '.' + bi2; };
    meta[p.name] = {
      title: 'L2S0' + p.sta + ' ' + p.side + ' &ndash; Tube pick and place (' + sideTxt + ')',
      does: 'Once per index, when the nest on station is its own' + (p.sta === 2 ? ' and carries station 1&rsquo;s tube' : '') + ': waits for its tube feeder&rsquo;s tube (<code>' + '\\L2_S0' + p.sta + '_TubeFeed' + p.side + '.q_TubeReady</code>, not yet taken), lowers Z onto it, closes the gripper, retracts the top retainer, lifts the tube out of the staging, extends X to the nest with the retainer re-extended and the nest opened, lowers Z into the nest, closes the nest, opens the gripper (' + (p.sta === 1 ? 'PartLoaded and ' : '') + 'Success on the nest), lifts Z and retracts X. Publishes <code>p_TubeTaken</code> from the pick until the feeder starts its next tube.',
      devices: 'X Axis &ndash; ' + vbn + ' valve ' + (v0 + 1) + ' (5/2), coils ' + coil(2) + ', leading switches ' + inb.i_LeadingXAxisExtended + ' / ' + inb.i_LeadingXAxisRetracted + ', trailing ' + inb.i_TrailingXAxisExtended + ' / ' + inb.i_TrailingXAxisRetracted +
        ' &middot; Z Axis &ndash; valve ' + (v0 + 2) + ' (5/3 closed center), coils ' + coil(4) + ', leading ' + inb.i_LeadingZAxisExtended + ' / ' + inb.i_LeadingZAxisRetracted + ', trailing ' + inb.i_TrailingZAxisExtended + ' / ' + inb.i_TrailingZAxisRetracted + '; at the pick the extended switches are made, at the place every switch is off for the 500 ms place delay' +
        ' &middot; Gripper &ndash; valve ' + (v0 + 3) + ' (5/2), coils ' + coil(6) + ' close / open, delay-confirmed (300 ms)' +
        ' &middot; Nest Opener &ndash; valve ' + v0 + ' (5/3 closed center), coils ' + coil(0) + ' open / close, retracted switches ' + inb.i_LeadingNestOpenerRetracted + ' / ' + inb.i_TrailingNestOpenerRetracted + ', opened by 500 ms delay' +
        ' &middot; Top Retainer &ndash; valve ' + (v0 + 4) + ' (5/2), coils ' + coil(8) + ' extend / retract, retracted switch ' + inb.i_TopRetainerRetracted + ', extended by 500 ms delay',
      notes: 'StaNum ' + p.sta + (p.sta === 2 ? ', StaNumPre 1' : '') + '; reads Station[' + p.sta + '].OpStatus Lockout / DryRun / SingleStep / SingleCycle / SingleTrigger ' + AB[p.side] + '. Attempt at state 22 (the first nest motion), ' + (p.sta === 1 ? 'PartLoaded + ' : '') + 'Success at the release (34); no failure path (every tube presented is good, the feeder rejects its own). Cycle station: ' + (p.sta === 1 ? 'nest not locked out, not cleanout (template load-station form); a locked-out station marks every nest Lockout at station 1 so the indexer goes on' : 'PartLoaded and station 1 Success or Lockout on the nest (S03 form)') + '. HoldingTube survives every stop, re-commands the gripper and clears on the gripper opened alone; with a tube held, initialization only retracts Z (124 with the gripper closed) and state 4 re-enters at 16 once the indexer waits and the nest on station is this head&rsquo;s (CycleStationA, or an attempt without a result). q_ActuatorsSafe = Z retracted and nest closed; q_Pause on Waiting For Tube Ready (state 7, 10 s, warning). Pneumatic faults in the device form (X extend / retract / misconfigured, Z extend (neither pick nor place) / retract / misconfigured, nest close, retainer retract, 5 s).',
      extra: { Form: 'Template S01_PartLoad (two-switch axes, gripper by delay, Attempt / PartLoaded / Success) + L2_S03_SolventGripper held-tube resume (Jason, Dec 18) + L2_S06_SoftCapGripper nest opener', Logic: '3 &ndash; the designer&rsquo;s Dec 18 sequence, the BOM I/O, the VB' + (p.sta === 1 ? '9' : '10') + ' layout and valve order; delays are seeds', Referenced: 'L2S01_S02_TubePNP_proposal_2026-12-18.md, NAMES_CONTRACT_L2S01_S02_TubePNP.md', Ask: '128&ndash;138 (answered)' },
    };
  }
  fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  if (!bk.includes('<tr><td>128</td>')) {
    must(/<tr><td>127<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk), 'ask 127 is the last row');
    bk = bk.replace(/(<tr><td>127<\/td>[\s\S]*?<\/tr>)\n<\/table>/, (m, p) => p + '\n' + [
      row(128, 'L2S1 / L2S2 PNP built as four programs, one per head: <code>L2_S01_TubePNPUpstream</code> / <code>Downstream</code>, <code>L2_S02_TubePNPUpstream</code> / <code>Downstream</code>; template S01_PartLoad with the S03 / S06 forms. Answered Dec 18: yes.', 'Jason'),
      row(129, 'Order as the designer gave it: wait for the index first, then for the tube. Answered Dec 18: yes.', 'Jason'),
      row(130, 'q_ActuatorsSafe: the top retainer and X are not in it; all Z axes and nest openers must be retracted. Answered Dec 18.', 'Jason'),
      row(131, 'A bad tube is never presented to the PNP; the feeder pushes its reject out (feeder change, separate session). The PNP has no failure path. Answered Dec 18.', 'Jason'),
      row(132, 'Tube leading-edge sensors (BOM 902DR / 942DR / 1002DR / 1042DR Input 1) are a feeder change, not PNP; revisited later. Answered Dec 18.', 'Jason'),
      row(133, 'VB9 and VB10 closed-center valves are stations 1, 3, 6, 8 (nest openers and Z axes); the rest 5/2 double. Answered Dec 18.', 'Jason'),
      row(134, 'Station 2 loads only a nest carrying station 1&rsquo;s tube (StaNumPre 1, PartLoaded and S01 Success or Lockout). Answered Dec 18: yes.', 'Jason'),
      row(135, 'The PNP waits on the feeder&rsquo;s <code>q_TubeReady</code> alone and publishes <code>p_TubeTaken</code> (set at state 22, cleared when q_TubeReady drops) for the feeder&rsquo;s staging-empty rung, which today reads the <code>Debug.1</code> placeholder. Answered Dec 18: yes; feeder change later.', 'Jason'),
      row(136, 'Indexer pause on Waiting For Tube Ready (state 7, 10 s, warning), the template load-station form. Answered Dec 18: yes.', 'Jason'),
      row(137, 'A held tube resumes at state 16 into the nest on station; both the leading and the trailing switch are required on X and Z. Answered Dec 18: yes.', 'Jason'),
      row(138, 'Z pick = retracted switches off and extended switches on; Z place = retracted and extended switches off for a delay (500 ms seed, set at the machine). Answered Dec 18.', 'Jason'),
    ].join('\n') + '\n</table>');
  }
  bk = soft(bk, 'Polls thirty-seven state machines', 'Polls forty-one state machines (the four L2S1 / L2S2 PNP heads in)', 'Supervisor polls');
  bk = bk.replace(/(\d+) parameter connections/, countOf(x, '<ParameterConnection ') + ' parameter connections');
  fs.writeFileSync(backF, bk);
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_S02_TubePNP.md';
  if (!fs.existsSync(ncF)) fs.writeFileSync(ncF, [
    '# NAMES CONTRACT - 1163 L2S1 / L2S2 Tube PNP (v0.37, 2026-12-18)', '',
    '| Item | Name |', '|---|---|',
    '| Programs | `L2_S01_TubePNPUpstream`, `L2_S01_TubePNPDownstream` (scheduled after L2_S01_DereelerDownstream), `L2_S02_TubePNPUpstream`, `L2_S02_TubePNPDownstream` (after L2_S02_DereelerDownstream) |',
    '| Station | StaNum 1 (no StaNumPre) / StaNum 2, StaNumPre 1; `g_L2StationList[1]` "L2S01 Tube Load: ", `[2]` "L2S02 Tube Load: "; Upstream = nest A, Downstream = nest B; OpStatus bits A / B |',
    '| Feeder in | `\\L2_S0n_TubeFeed{Side}.q_TubeReady` -> `TubeReady`; public `p_TubeTaken` (OTL at 22, OTU when q_TubeReady drops) |',
    '| To the indexer | `q_StationComplete`, `q_ActuatorsSafe` (Z retracted AND nest opener retracted), `q_Pause` (Alarm[0] Waiting For Tube Ready); PauseReason 1 / 2; StationCompleteTimes[1] (ONS.12) / [2] (ONS.13) from the Upstream heads |',
    '| States | 4 wait index (held tube -> 16) · 7 wait tube · 10 Z to pick · 13 close gripper (HoldingTube) · 16 retract retainer · 19 Z up · 22 X + retainer + nest open (Attempt, p_TubeTaken) · 25 Z to place · 28 close nest · 31 open gripper (PartLoaded at S1, Success) · 34 Z up · 37 X back · 40 complete; init 100 Z up (held -> 124) · 103 X back · 106 open gripper · 109 close nest · 112 extend retainer · 124 |',
    '| Derived bits | `XAxisExtended` / `XAxisRetracted` (both cylinders), `ZAxisRetracted` (both), `ZAxisAtPick` (ret off, ext on), `ZAxisAtPlace` (all off + ZAxisPlaceDelay 500 ms), `NestOpenerRetracted` (both) / `NestOpenerExtended` (delay 500), `TopRetainerRetracted` / `TopRetainerExtended` (delay 500), `GripperClosed` / `GripperOpened` (300 ms) |',
    '| Alarms | 0 Waiting For Tube Ready (warning, state 7, 10 s) · 1-3 X extend / retract / misconfigured · 4 Waiting For Z Axis To Extend (neither pick nor place) · 5-6 Z retract / misconfigured · 7 Waiting For Nest Opener To Close · 8 Waiting For Top Retainer To Retract; device timers 5 s |',
    '| Node | `vb09_MainAssembly` 10.68.167.95, generic SINT in 4 / out 4 (vb08 form); `vb09_MainAssembly_IN/_OUT`; Supervisor EIP node ' + NODE0 + ', Alarm[' + ALARM0 + '] "Loss Of VB9 Valve Bank EIP Communications" |',
    '| VB9 / VB10 in | Upstream: nest lead 0.0, X lead ext 0.1 / ret 0.2, Z lead ext 0.3 / ret 0.4, nest trail 0.5, X trail 0.6 / 0.7, Z trail 1.0 / 1.1, retainer 1.2 · Downstream: nest lead 1.3, X lead 1.4 / 1.5, Z lead 1.6 / 1.7, nest trail 2.0, X trail 2.1 / 2.2, Z trail 2.3 / 2.4, retainer 2.5 |',
    '| VB9 out | valve 1 nest 0.0 / 0.1 · 2 X 0.2 / 0.3 · 3 Z 0.4 / 0.5 · 4 gripper 0.6 close / 0.7 open · 5 retainer 1.0 / 1.1 · 6 nest 1.2 / 1.3 · 7 X 1.4 / 1.5 · 8 Z 1.6 / 1.7 · 9 gripper 2.0 / 2.1 · 10 retainer 2.2 / 2.3 (A coil = extend / close) |',
    '| VB10 out | the same +16 bits: 1 nest 2.0 / 2.1 · 2 X 2.2 / 2.3 · 3 Z 2.4 / 2.5 · 4 gripper 2.6 / 2.7 · 5 retainer 3.0 / 3.1 · 6 nest 3.2 / 3.3 · 7 X 3.4 / 3.5 · 8 Z 3.6 / 3.7 · 9 gripper 4.0 / 4.1 · 10 retainer 4.2 / 4.3 |',
    '| Valves | 1, 3, 6, 8 SY3300 5/3 closed center (nest openers, Z); 2, 4, 5, 7, 9, 10 SY3200 5/2 double (Jason, ask 133) |',
    '| Tracking | Attempt at 22, PartLoaded (S1) + Success at 34, Lockout at state 99 (S1 without the PartLoaded condition: nothing is loaded yet); no FailureType, no ConsecFails |',
    '| Memories | HoldingTube (set 13, cleared on GripperOpened), p_TubeTaken (set 22, cleared on TubeReady off) |',
    '| Feeders | untouched in 0.37: staging-empty rung still `XIC(Debug.1)`, leading-edge sensors unwired (asks 131, 132, 135) |',
    '',
  ].join('\n'));
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | L2S1 / L2S2 tube PNP (four programs, VB9 node, 84 points), cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', hardware row, meta (+4), asks 128-138, NAMES_CONTRACT_L2S01_S02_TubePNP, cost_ledger');
  const cfg = JSON.parse(fs.readFileSync(B + '/intake.json', 'utf8'));
  must(new RegExp(cfg.programs).test('L2_S01_TubePNPUpstream') && new RegExp(cfg.programs).test('L2_S02_TubePNPDownstream'), 'intake.json programs regex includes the PNP programs');
  const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
  const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', OUT + '/' + JOB + '_CoverNote_front.html', '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
  console.log(s.out.trim().split('\n').pop()); must(s.code === 0, 'sequenceOfOperation');
  const docx = D + '/' + M + '_CoverNote.docx';
  const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8' });
  const wout = (w.stdout || '') + (w.stderr || '');
  console.log(wout.trim().split('\n').slice(-2).join('\n'));
  must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
  fs.copyFileSync(docx, H_ + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note stamped _v' + VERSION + '_' + ISO);
}
console.log('\ndone: v' + VERSION);
