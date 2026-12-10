#!/usr/bin/env node
'use strict';
/**
 * build1163_v025.cjs — 1163 v0.25: L2S03 Solvent Apply on the v0.24.1 stamp, the solvent dip moved out of L2S04.
 *
 *   node scripts/build1163_v025.cjs [--dry] [--no-cover]
 *
 *   Adds L2_S03_SolventGripper (scripts/lib/s3/solventGripper.cjs) and L2_S03_Dispenser{Upstream,Downstream} (lib/s3/dispenser.cjs = the S04
 *   dispenser programs moved, requester L2_S03_SolventGripper), deletes L2_S04_Dispenser{Upstream,Downstream}, regenerates L2_S04_SpikePNP
 *   without the dispense states (lib/s4/pnp.cjs) and carries every tag value Jason's returns left in it, adds vb10_MainAssembly (.96, in 8 / out 6)
 *   with the S03 points, re-points the two Dosasets' VB1 DMPF connections, and takes the three programs into the indexer, Supervisor, Alarms and
 *   the I/O maps. Everything else stays byte-identical to the stamp. Then gates, deliver, stamp, cover note (sources + document).
 *   Proposal: generated/1163/L2S03_SOLVENT_PROPOSAL.md (asks 98-110 at their defaults).
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, countOf, rep1, guid, moduleXml, l5kStr, strElemDec, alarmElemL5K, alarmElemDec } = H;
const GRIP = require('./lib/s3/solventGripper.cjs');
const DISP3 = require('./lib/s3/dispenser.cjs');
const PNP = require('./lib/s4/pnp.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const V54 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const JOB = '1163', M = '1163_Haemonetics', VERSION = '0.25', SHORT = 'Dec 10', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.24\.1_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.24.1 stamp'); })();
const STA = 3, STAPRE = 2, PREFIX = 'L2S03 Solvent Apply: ', SUBNET = '10.68.167.';
const SIDES = ['Upstream', 'Downstream'];
const S04D = SIDES.map((s) => 'L2_S04_Dispenser' + s);
const log = [];
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const v = fs.readFileSync(V54, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const IDXB = programBody(x, 'L2_S00_IndexerNoSP') || fail('L2_S00_IndexerNoSP');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); const m = H.progRe(prog).exec(x); x = x.slice(0, m.index) + b + x.slice(m.index + m[0].length); };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };
const ESC = 'L2_S04_SpikeEscapement';
fs.mkdirSync(PROGDIR, { recursive: true });

// ═══ 1. the three L2S03 programs ═══════════════════════════════════════════
const g = GRIP.build({ S01, S05, TRK, PREFIX, STA, STAPRE });
const dU = DISP3.build({ S01, PREFIX, STA, side: 'Upstream', requester: GRIP.PROG }), dD = DISP3.build({ S01, PREFIX, STA, side: 'Downstream', requester: GRIP.PROG });
must(g.PROG === 'L2_S03_SolventGripper' && dU.PROG === 'L2_S03_DispenserUpstream' && dD.PROG === 'L2_S03_DispenserDownstream', 'S03 program names');
{ const strip = (t) => t.replace(/\[\d+,'/g, "[n,'").replace(/\$00/g, '').replace(/Name="LEN"[^>]*Value="\d+"/g, 'LEN'); must(strip(dD.xml) === strip(dU.xml.split('Upstream').join('Downstream').replace(/(SingleStep|Lockout|DryRun)A\b/g, '$1B')), 'Downstream dispenser is the Upstream twin'); }
const S03 = [[g.PROG, g.xml], [dU.PROG, dU.xml], [dD.PROG, dD.xml]];
{
  const escB = programBody(x, ESC) || fail(ESC);
  for (const [name] of S03) must(!programBody(x, name), 'program already present: ' + name);
  x = x.replace(escB, () => S03.map(([, xml]) => xml).join('\n') + '\n' + escB);
  for (const [name, xml] of S03) { fs.writeFileSync(path.join(PROGDIR, name + '.xml'), xml); log.push('program ' + name + ': ' + rungList(xml).length + ' rungs, ' + countOf(xml, '<Tag Name=') + ' tags'); }
  x = insertBefore(x, '<ScheduledProgram Name="' + ESC + '"/>', S03.map(([n]) => '<ScheduledProgram Name="' + n + '"/>\n').join(''), 'MainTask schedule');
}

// ═══ 2. L2_S04_SpikePNP without the dip; Jason's tag values carried ═════════
{
  const cur = programBody(x, PNP.PROG) || fail(PNP.PROG);
  let pnp = PNP.build({ S01, S05, TRK, IDXB, PREFIX: 'L2S04 Spike And Cap: ', STA: 4, STAPRE: 3 });
  const sig = (t) => ((/ DataType="[^"]*"(?: Dimensions="[^"]*")?/.exec(t) || [''])[0]) + ((/ Usage="[^"]*"/.exec(t) || [''])[0]);
  let carried = 0;
  for (const n of [...pnp.matchAll(/<Tag Name="([^"]+)"/g)].map((m) => m[1])) {
    if (['Status', 'Alarm', 'AlarmList'].includes(n)) continue;
    const o = tagXml(cur, n); if (!o) continue;
    const gen = tagXml(pnp, n);
    if (sig(o) !== sig(gen)) continue;
    pnp = pnp.replace(gen, () => o); carried++;
  }
  for (const t of ['Dipped', 'DispenseDwellDelay', 'DispenseReadyUpstream', 'DispenseReadyDownstream', 'p_DispenseRequest', 'p_SpikeOutOfDispenser', 'XAxisDispense', 'XAxisDispenseRetract', 'ZAxisDispense', 'XTravelToDispense', 'XInDispenseZone']) must(!tagXml(pnp, t) && tagXml(cur, t), 'dip tag gone: ' + t);
  must(countOf(pnp, 'Dispense') === 0 && countOf(pnp, 'Dipped') === 0, 'no dispense left in the PNP');
  must(countOf(pnp, 'XIC(Status.State[64])') === 0 && countOf(pnp, 'Status.State[52]') > 0, 'PNP states end at 52');
  must(countOf(pnp, 'XIO(Status.State[127]) ,XIC(\\L2_Tracking') === 2 && countOf(pnp, 'XIC(SpikeGripperUpstreamOpened) ] OTU(HoldingPartUpstream)') === 1, 'Jason\'s two rung rules in the PNP');
  const rc = (b, rn) => rungList(getRoutine(b, rn)).length;
  replaceProgram(PNP.PROG, pnp);
  fs.writeFileSync(path.join(PROGDIR, PNP.PROG + '.xml'), pnp);
  log.push(PNP.PROG + ': ' + rungList(pnp).length + ' rungs (was ' + rungList(cur).length + '), ' + countOf(pnp, '<Tag Name=') + ' tags (was ' + countOf(cur, '<Tag Name=') + '), ' + carried + ' tag values carried from the stamp; R02 ' + rc(pnp, 'R02_StateTransitions') + ' / R03 ' + rc(pnp, 'R03_StateLogic') + ' / R20 ' + rc(pnp, 'R20_Alarms'));
}

// ═══ 3. L2_S04_Dispenser{Upstream,Downstream} deleted ═══════════════════════
for (const name of S04D) {
  const m = H.progRe(name).exec(x) || fail(name);
  let end = m.index + m[0].length; if (x[end] === '\r') end++; if (x[end] === '\n') end++;
  x = x.slice(0, m.index) + x.slice(end); must(!programBody(x, name), name + ' removed');
  const sched = new RegExp('<ScheduledProgram Name="' + name + '"/>\\r?\\n', 'g');
  must((x.match(sched) || []).length === 1, name + ' schedule once'); x = x.replace(sched, '');
}

// ═══ 4. vb10_MainAssembly: vb05 (generic SINT) cloned, in 8 / out 6, .96 ═══
const VB5 = 'vb05_MainAssembly', VB = 'vb10_MainAssembly', VB_IP = '96', VB_IN = 8, VB_OUT = 6, VB_EIP = 'Loss Of VB10 Valve Bank EIP';
const VBI = (byte, bit) => VB + '_IN.Data[' + byte + '].' + bit, VBO = (byte, bit) => VB + '_OUT.Data[' + byte + '].' + bit;
{
  const cloneTag = (src, from, to) => { const t = tagXml(src, from) || fail('tag ' + from); return t.replace('<Tag Name="' + from + '"', '<Tag Name="' + to + '"'); };
  const elems = (n) => Array.from({ length: n }, (_, i) => '<Element Index="[' + i + ']" Value="0"/>').join('\n');
  const resize = (block, n) => block
    .replace(/<Data Format="L5K">\s*<!\[CDATA\[\[\[[0-9,\s]*\]\]\]\]>\s*<\/Data>/, '<Data Format="L5K">\n<![CDATA[[[' + Array(n).fill('0').join(',') + ']]]]>\n</Data>')
    .replace(/<ArrayMember Name="Data" DataType="SINT" Dimensions="\d+" Radix="Decimal">[\s\S]*?<\/ArrayMember>/, '<ArrayMember Name="Data" DataType="SINT" Dimensions="' + n + '" Radix="Decimal">\n' + elems(n) + '\n</ArrayMember>');
  let m = moduleXml(x, VB5);
  const sz = /PrimCxnInputSize="(\d+)" PrimCxnOutputSize="(\d+)"/.exec(m) || fail('vb05 sizes');
  const OLD_IN = +sz[1], OLD_OUT = +sz[2];
  must(OLD_IN === 12 && OLD_OUT === 6, 'vb05 is in 12 / out 6');
  const TI = 'AB:ETHERNET_MODULE_SINT_' + VB_IN + 'Bytes:I:0', TO = 'AB:ETHERNET_MODULE_SINT_' + VB_OUT + 'Bytes:O:0';
  const oldTI = 'AB:ETHERNET_MODULE_SINT_' + OLD_IN + 'Bytes:I:0', oldTO = 'AB:ETHERNET_MODULE_SINT_' + OLD_OUT + 'Bytes:O:0';
  must(countOf(m, VB5) === 1 && m.includes('OutputSize="' + OLD_OUT + '" InputSize="' + OLD_IN + '"') && m.includes(oldTI) && m.includes(oldTO), 'vb05 form');
  m = m.split(VB5).join(VB).replace(/Address="[^"]*" Type="Ethernet"/, 'Address="' + SUBNET + VB_IP + '" Type="Ethernet"').replace(/DataExchangeId="\{[^}]*\}"/, 'DataExchangeId="' + guid() + '"');
  m = m.replace(/<Description>\s*<!\[CDATA\[[\s\S]*?\]\]>\s*<\/Description>/, '<Description>\n<![CDATA[EX600 with (4) 8 Point Digital Input, (1) Analog Input, (1) 16 Point Digital Output Modules]]>\n</Description>');
  m = rep1(m, 'PrimCxnInputSize="' + OLD_IN + '" PrimCxnOutputSize="' + OLD_OUT + '"', 'PrimCxnInputSize="' + VB_IN + '" PrimCxnOutputSize="' + VB_OUT + '"', 'vb10 primary sizes');
  m = rep1(m, 'OutputSize="' + OLD_OUT + '" InputSize="' + OLD_IN + '"', 'OutputSize="' + VB_OUT + '" InputSize="' + VB_IN + '"', 'vb10 connection sizes');
  m = m.split(oldTI).join(TI).split(oldTO).join(TO);
  m = m.replace(/<InputTag[\s\S]*?<\/InputTag>/, (s) => resize(s, VB_IN)).replace(/<OutputTag[\s\S]*?<\/OutputTag>/, (s) => resize(s, VB_OUT));
  must(countOf(m, 'Dimensions="' + VB_IN + '"') === 1 && countOf(m, 'Dimensions="' + VB_OUT + '"') === 1 && !m.includes('Dimensions="' + OLD_IN + '"') && !/SINT_12Bytes/.test(m) && countOf(m, VB) === 1, 'vb10 data arrays resized');
  const vbIn = resize(cloneTag(x, VB5 + '_IN', VB + '_IN').split(oldTI).join(TI), VB_IN);
  const vbOut = resize(cloneTag(x, VB5 + '_OUT', VB + '_OUT').split(oldTO).join(TO), VB_OUT);
  for (const [t, n] of [[vbIn, VB_IN], [vbOut, VB_OUT]]) must(countOf(t, '<Element Index=') === n && countOf(t, 'Bytes:') === 2 && (/\[\[([0-9,]*)\]\]/.exec(t)[1].split(',').length === n), 'vb10 buffer tag ' + n + ' bytes');
  for (const t of [vbIn, vbOut]) must(!tagXml(x, /<Tag Name="([^"]+)"/.exec(t)[1]), 'controller tag free: ' + /<Tag Name="([^"]+)"/.exec(t)[1]);
  must(!x.includes('<Module Name="' + VB + '"'), 'vb10 module free');
  x = insertBefore(x, '</Modules>', m + '\n', '</Modules>');
  const last = tagXml(x, 'vb08_MainAssembly_OUT') || fail('vb08_MainAssembly_OUT');
  x = x.replace(last, () => last + '\n' + vbIn + '\n' + vbOut);
  log.push('module ' + VB + ' (.' + VB_IP + ', in ' + VB_IN + ' / out ' + VB_OUT + ') + two controller tags');
}

// ═══ 5. g_L2StationList[3] ═════════════════════════════════════════════════
{
  const gl = tagXml(x, 'g_L2StationList') || fail('g_L2StationList');
  const names = [...gl.matchAll(/<Element Index="\[(\d+)\]">[\s\S]*?<!\[CDATA\[(?:'([^']*)')?\]\]>/g)].map((m) => m[2] || '');
  must(names.length === 17 && names[3] === '' && names[4] === 'L2S04 Spike And Cap: ', 'g_L2StationList[3] free');
  names[3] = PREFIX;
  const head = gl.slice(0, gl.indexOf('<Data Format="L5K">'));
  x = replaceTagIn(x, 'g_L2StationList', head + '<Data Format="L5K">\n<![CDATA[[' + names.map((s) => l5kStr(s, 82)).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="STRING" Dimensions="17">\n' + names.map((s, i) => strElemDec(i, s)).join('\n') + '\n</Array>\n</Data>\n</Tag>');
}

// ═══ 6. MapInputs / MapOutputs: VB10 in the general rung after VB8 ══════════
for (const [prog, dir] of [['MapInputs', 'Inputs'], ['MapOutputs', 'Outputs']]) editRoutine(prog, 'R01_Logic', (r) => {
  const cps = (mod) => dir === 'Inputs' ? 'CPS(' + mod + ':I,' + mod + '_IN,1)' : 'CPS(' + mod + '_OUT,' + mod + ':O,1)';
  const i = r.findIndex((rg) => rungText(rg).includes(cps('vb08_MainAssembly')));
  must(i >= 0, prog + ' general rung');
  r[i] = setRungText(r[i], rep1(rungText(r[i]), ',' + cps('vb08_MainAssembly'), ',' + cps('vb08_MainAssembly') + ' ,' + cps(VB), prog + ' general devices'));
  return r;
});

// ═══ 7. indexer: stations complete, actuators safe, pause, StationCompleteTimes[3] ═══
const PNP4 = '\\L2_S04_SpikePNP.', G_ = '\\' + GRIP.PROG + '.';
editRoutine('L2_S00_IndexerNoSP', 'R01_Inputs', (r) => {
  r[2] = setRungText(r[2], rep1(rungText(r[2]), 'XIC(' + PNP4 + 'q_StationComplete)', 'XIC(' + G_ + 'q_StationComplete)XIC(' + PNP4 + 'q_StationComplete)', 'indexer stations complete'));
  r[3] = setRungText(r[3], rep1(rungText(r[3]), 'XIC(' + PNP4 + 'q_ActuatorsSafe)', 'XIC(' + G_ + 'q_ActuatorsSafe)XIC(' + PNP4 + 'q_ActuatorsSafe)', 'indexer actuators safe'));
  r[4] = setRungText(r[4], rep1(rungText(r[4]), '[XIC(' + PNP4 + 'q_Pause) MOVE(4,PauseReason) ,', '[XIC(' + G_ + 'q_Pause) MOVE(3,PauseReason) ,XIC(' + PNP4 + 'q_Pause) MOVE(4,PauseReason) ,', 'indexer pause'));
  return r;
});
editRoutine('L2_S00_IndexerNoSP', 'R03_StateLogic', (r) => {
  must(rungText(r[r.length - 1]).includes('StationCompleteTimes[11]'), 'L2_S00 R03 tail');
  const used = new Set([...programBody(x, 'L2_S00_IndexerNoSP').matchAll(/ONS\(ONS\.(\d+)\)/g)].map((m) => +m[1]));
  must(!used.has(9), 'indexer ONS.9 free');
  return [...r, newRung('Record Ok To Index For Each Station', 'XIC(' + G_ + 'q_StationComplete)ONS(ONS.9)DIV(CycleTimer.ACC,1000,StationCompleteTimes[3]);')];
});

// ═══ 8. Supervisor: the three S03 programs polled in place of the two S04 dispensers, VB10 EIP node + loss alarm ═══
const NEW = S03.map(([n]) => n);
editRoutine('Supervisor', 'R01_Inputs', (r) => r.map((rg) => {
  const t = rungText(rg);
  const m = /OTE\((AllSMInAuto|MachineStopped|StartOK)\);$/.exec(t);
  if (!m) return rg;
  const q = { AllSMInAuto: 'q_AutoMode', MachineStopped: 'q_AutoStopped', StartOK: 'q_StartOK' }[m[1]];
  let s = rep1(t, S04D.map((n) => 'XIC(\\' + n + '.' + q + ')').join(''), '', 'Supervisor ' + m[1] + ' S04 dispensers');
  s = rep1(s, 'XIC(\\' + ESC + '.' + q + ')', NEW.map((n) => 'XIC(\\' + n + '.' + q + ')').join('') + 'XIC(\\' + ESC + '.' + q + ')', 'Supervisor ' + m[1] + ' S03');
  return setRungText(rg, s);
}));
for (const n of NEW) must(countOf(programBody(x, 'Supervisor'), '\\' + n + '.q_') === 3, 'Supervisor polls ' + n + ' three times');
const NODE0 = 46, ALARM0 = 48, ALARM_N = 49;
editRoutine('Supervisor', 'R15_EIPMonitor', (r) => r.map((rg) => rungText(rg) === 'GE(EIPStatusCount,' + NODE0 + ')MOVE(0,EIPStatusCount);' ? setRungText(rg, 'GE(EIPStatusCount,' + (NODE0 + 1) + ')MOVE(0,EIPStatusCount);') : rg));
must(programBody(x, 'Supervisor').includes('GE(EIPStatusCount,' + (NODE0 + 1) + ')'), 'EIP node count ' + (NODE0 + 1));
editRoutine('Supervisor', 'R20_Alarms', (r) => {
  const i = r.findIndex((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + (NODE0 - 1) + ') AOI_EIPStatus('));
  must(i > 0 && !r.some((rg) => rungText(rg).includes('EQ(EIPStatusCount,' + NODE0 + ')')), 'Supervisor R20 last EIP rung');
  const add = newRung(VB_EIP + ' Communications', '[XIC(g_MachineBasic.PowerUpCP) EQ(EIPStatusCount,' + NODE0 + ') AOI_EIPStatus(' + VB + 'EIP,' + VB + ') XIO(' + VB + 'EIP.ComOK) ,XIC(Alarm[' + ALARM0 + '].Active) XIO(q_FaultReset) ]OTE(Alarm[' + ALARM0 + '].Active);');
  return [...r.slice(0, i + 1), add, ...r.slice(i + 1)];
});
{
  let sup = programBody(x, 'Supervisor');
  const eipTpl = tagXml(sup, 'sd01_IndexerEIP') || fail('Supervisor sd01_IndexerEIP');
  must(!tagXml(sup, VB + 'EIP'), 'Supervisor tag free: ' + VB + 'EIP');
  sup = sup.replace(eipTpl, () => eipTpl + '\n' + eipTpl.replace('Name="sd01_IndexerEIP"', 'Name="' + VB + 'EIP"'));
  let al = tagXml(sup, 'Alarm') || fail('Supervisor Alarm');
  must(al.includes('Dimensions="' + ALARM0 + '"'), 'Supervisor Alarm[' + ALARM0 + ']');
  const oldDec = [...al.matchAll(/<Element Index="\[\d+\]">[\s\S]*?<\/Element>/g)].map((m) => m[0]);
  must(oldDec.length === ALARM0, 'Supervisor Alarm decorated elements');
  const msgs = Array.from({ length: ALARM_N }, (_, i) => i < ALARM0 ? (/<!\[CDATA\['([^']*)'\]\]>/.exec(oldDec[i]) || [, ''])[1] : '');
  msgs[ALARM0] = VB_EIP + ' Communications';
  const head = al.slice(0, al.indexOf('<Data Format="L5K">')).replace('Dimensions="' + ALARM0 + '"', 'Dimensions="' + ALARM_N + '"');
  al = head + '<Data Format="L5K">\n<![CDATA[[' + msgs.map(alarmElemL5K).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="AlarmData" Dimensions="' + ALARM_N + '">\n' + msgs.map((s, i) => alarmElemDec(i, s)).join('\n') + '\n</Array>\n</Data>\n</Tag>';
  sup = replaceTagIn(sup, 'Alarm', al);
  replaceProgram('Supervisor', sup);
  log.push('Supervisor: three S03 programs polled (the two S04 dispensers dropped), EIP node ' + NODE0 + ' = VB10, Alarm[' + ALARM0 + '], array ' + ALARM_N);
}

// ═══ 9. Alarms roll-up ═════════════════════════════════════════════════════
editRoutine('Alarms', 'R01_Logic', (r) => r.map((rg) => {
  const t = rungText(rg);
  const m = /OTE\(p_NoMachine(Faults|Warnings)\);$/.exec(t);
  if (!m) return rg;
  const q = m[1] === 'Faults' ? 'q_AlarmActive' : 'q_WarningActive';
  let s = rep1(t, S04D.map((n) => 'XIO(\\' + n + '.' + q + ')').join(''), '', 'Alarms ' + m[1] + ' S04 dispensers');
  s = rep1(s, 'XIO(\\' + ESC + '.' + q + ')', NEW.map((n) => 'XIO(\\' + n + '.' + q + ')').join('') + 'XIO(\\' + ESC + '.' + q + ')', 'Alarms ' + m[1] + ' S03');
  return setRungText(rg, s);
}));
for (const n of NEW) must(countOf(programBody(x, 'Alarms'), '\\' + n + '.q_') === 2, 'Alarms roll-up ' + n);

// ═══ 10. parameter connections: the dispensers re-pointed, VB10 points for the gripper ═══
{
  must(countOf(x, '\\L2_S04_Dispenser') === 16, 'the sixteen S04 dispenser connections are all that is left of the programs');
  x = x.split('\\L2_S04_Dispenser').join('\\L2_S03_Dispenser');
  must(countOf(x, 'L2_S04_Dispenser') === 0, 'no L2_S04_Dispenser reference left');
  const pcs = [
    [VBI(2, 6), G_ + 'i_DispenserSlideExtended'], [VBI(2, 7), G_ + 'i_DispenserSlideRetracted'], [VBI(3, 0), G_ + 'i_HorizontalSlideExtended'], [VBI(3, 1), G_ + 'i_DiagonalSlideRetracted'],
    [VBI(3, 2), G_ + 'i_NestOpenerDownstreamRetracted'], [VBI(3, 3), G_ + 'i_NestOpenerUpstreamRetracted'], [VBI(3, 4), G_ + 'i_TubePresentDownstream'], [VBI(3, 5), G_ + 'i_TubePresentUpstream'],
    [VB + '_IN.Data[4]', G_ + 'i_DiagonalSlidePositionByte0'], [VB + '_IN.Data[5]', G_ + 'i_DiagonalSlidePositionByte1'],
    [G_ + 'q_ExtendDispenserSlide', VBO(0, 0)], [G_ + 'q_RetractDispenserSlide', VBO(0, 1)], [G_ + 'q_ExtendHorizontalSlide', VBO(0, 2)], [G_ + 'q_RetractHorizontalSlide', VBO(0, 3)], [G_ + 'q_ExtendDiagonalSlide', VBO(0, 4)], [G_ + 'q_RetractDiagonalSlide', VBO(0, 5)],
    [G_ + 'q_ExtendNestOpenerUpstream', VBO(0, 6)], [G_ + 'q_RetractNestOpenerUpstream', VBO(0, 7)], [G_ + 'q_CloseTubeGripperUpstream', VBO(1, 0)], [G_ + 'q_OpenTubeGripperUpstream', VBO(1, 1)],
    [G_ + 'q_ExtendNestOpenerDownstream', VBO(1, 2)], [G_ + 'q_RetractNestOpenerDownstream', VBO(1, 3)], [G_ + 'q_CloseTubeGripperDownstream', VBO(1, 4)], [G_ + 'q_OpenTubeGripperDownstream', VBO(1, 5)],
  ];
  const ends = pcs.flat();
  must(new Set(ends).size === ends.length, 'duplicate endpoint');
  for (const e of ends) must(!x.includes('EndPoint1="' + e + '"') && !x.includes('EndPoint2="' + e + '"'), 'endpoint already connected: ' + e);
  for (const e of ends.filter((s) => !s.startsWith('\\'))) must(countOf(x, '<Tag Name="' + e.split(/[.[]/)[0] + '"') === 1, 'endpoint tag exists: ' + e);
  for (const e of ends.filter((s) => s.startsWith('\\'))) { const [, p, t] = /^\\([^.]+)\.(.+)$/.exec(e); must(tagXml(programBody(x, p) || '', t), 'program tag exists: ' + e); }
  // every input / output tag of the three programs is connected
  for (const [name, xml] of S03) for (const t of [...xml.matchAll(/<Tag Name="([^"]+)"[^>]*Usage="(?:Input|Output)"/g)].map((m) => m[1])) {
    if (/^q_(AlarmActive|WarningActive|AutoMode|AutoStopped|StartOK|ActuatorsSafe|StationComplete|Pause)$/.test(t)) continue;
    const e = '\\' + name + '.' + t;
    must(pcs.some(([a, b]) => a === e || b === e) || x.includes('EndPoint1="' + e + '"') || x.includes('EndPoint2="' + e + '"'), 'point connected: ' + e);
  }
  x = insertBefore(x, '</ParameterConnections>', pcs.map(([a, b]) => '<ParameterConnection EndPoint1="' + a + '" EndPoint2="' + b + '"/>').join('\n') + '\n', '</ParameterConnections>');
  log.push('parameter connections: 16 Dosaset points re-pointed to L2_S03_Dispenser{Side}, ' + pcs.length + ' VB10 points added (' + countOf(x, '<ParameterConnection ') + ' in all)');
}

// ═══ 11. proof: every other program stays as stamped ════════════════════════
{
  const EDITED = new Set(['Supervisor', 'Alarms', 'MapInputs', 'MapOutputs', 'L2_S00_IndexerNoSP', PNP.PROG, ...S04D]);
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!EDITED.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  for (const n of ['vb08_MainAssembly_IN', 'vb08_MainAssembly_OUT', 'vb01_MainAssembly_IN', 'g_L1StationList']) must(tagXml(x, n) === tagXml(base, n), 'tag changed: ' + n);
  must(countOf(x, 'L2_S04_Dispenser') === 0, 'no L2_S04_Dispenser anywhere');
  log.push('untouched: ' + (names.length - EDITED.size) + ' programs and every module byte-identical to the 0.24.1 stamp');
}

// ═══ 12. write + gates ═════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
for (const n of [...NEW, PNP.PROG]) must(countOf(x, '<Program Name="' + n + '"') === 1 && countOf(x, '<ScheduledProgram Name="' + n + '"/>') === 1, n + ' scheduled once');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
fs.mkdirSync(path.join(PROGDIR, '..', 'controller'), { recursive: true });
fs.writeFileSync(path.join(PROGDIR, '..', 'controller', 'Tasks.xml'), (/<Tasks>[\s\S]*?<\/Tasks>/.exec(x) || [''])[0]);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...[...NEW, PNP.PROG].map((n) => path.join(PROGDIR, n + '.xml'))]);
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

// ═══ 13. deliver + stamp ═══════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ 14. cover note: sources, then the document ════════════════════════════
if (!NO_COVER) {
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  const soft = (s, a, b, what) => { if (s.split(a).length !== 2) { console.log('  (anchor not found once, skipped: ' + what + ')'); return s; } return s.replace(a, () => b); };
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>L2S03 Solvent Apply</b>, three programs: <code>L2_S03_SolventGripper</code> (diagonal slide with a 4&ndash;20 mA position sensor, horizontal slide, dispenser slide, a tube gripper and a nest opener per nest side, two tube verify lasers; Station[3] tracking per side, dip judged from the dispenser handshake, ConsecFails fault, restart by situation), <code>L2_S03_DispenserUpstream</code> / <code>Downstream</code> (the L2S04 dispenser programs moved: same PLC-mode entry and dip cycle, requester now the solvent gripper, a tube end instead of a spike). New node <code>vb10_MainAssembly</code> (.96, generic SINT in 8 / out 6; VB12&rsquo;s eight valves through its DYPE). <b>L2S04</b>: the dip removed from <code>L2_S04_SpikePNP</code> &ndash; no dispense positions, dwell or handshake; after the escapement release Z lifts to Retract, then X to pre-insert; states 19&ndash;52, X positions 0&ndash;4, Z positions 0&ndash;2 renumbered; <code>L2_S04_DispenserUpstream</code> / <code>Downstream</code> deleted. Indexer, Supervisor (EIP node 46, Alarm[48]), Alarms roll-up, MapInputs / MapOutputs take the three programs; <code>g_L2StationList[3]</code>. Asks 98&ndash;110 built at their defaults.</td><td>Mark, ' + SHORT + ': &ldquo;We&rsquo;ll extend the diagonal slide. Close the grippers, open the nests, retract the diagonal cylinder, and fairly quickly in the retract stroke, we will use the sensor to extend the mxs &hellip; create slack in the tube as we pull it up and over. Putting the tubes back into the nest will be the reverse sequence.&rdquo; Jon: the S4 dispensers move to S3; any dispenser logic in S4 must be removed.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision table');
    h = h.replace(/(<tr><td class="k"><b>Controller<\/b><\/td><td>)([\s\S]*?)(<\/td><\/tr>)/, (m, p, body, q) => p + soft(soft(body, ', L2_S04_DispenserUpstream, L2_S04_DispenserDownstream', '', 'Controller row S04 dispensers'), 'L2_S04_SpikeEscapement', '<b>L2_S03_SolventGripper, L2_S03_DispenserUpstream, L2_S03_DispenserDownstream</b>, L2_S04_SpikeEscapement', 'Controller row S03') + q);
    h = soft(h, '<tr><td class="k"><b>Hardware</b></td><td>', '<tr><td class="k"><b>Hardware</b></td><td><b>L2S03</b>: <code>vb10_MainAssembly</code> (.96, EX600 generic SINT in 8 / out 6: IN1&ndash;IN4 bytes 0&ndash;3, AXA CH0 bytes 4&ndash;5 = Z position, DYPE out bytes 0&ndash;1 = VB12 valves 1&ndash;8); dispenser slide IN3 CH6 / CH7, X extended IN4 CH0, Z retracted IN4 CH1, nest openers IN4 CH2 (Downstream) / CH3 (Upstream), tube present IN4 CH4 (Downstream) / CH5 (Upstream); VB12 valve 1 dispenser slide, 2 X, 3 Z (5/3 closed-center), 4 nest opener Upstream, 5 gripper Upstream, 6 nest opener Downstream, 7 gripper Downstream. The two Dosasets stay on VB1 DMPF out 46 / in 52. ', 'Hardware row');
    h = soft(h, '<tr><td class="k"><b>Modes</b></td><td>', '<tr><td class="k"><b>Modes</b></td><td>Solvent apply: Z to the nests, grippers close on the blue tube ends, nests open, Z retracts and X extends past the slack point, the dispenser slide carries the bushings onto the tube ends for the dwell while both units START, slide back, Z returns and X retracts near the nests, nests close, judge, release, Z retracts. Spike load no longer dips: pick, Z retract, pre-insert, place, oscillate and insert. ', 'Modes row');
    fs.writeFileSync(headF, h);
  }
  meta[GRIP.PROG] = {
    title: 'L2S03 &ndash; Solvent apply head (diagonal slide, horizontal slide, dispenser slide, tube grippers, nest openers)',
    does: 'Once per index: extends the diagonal Z slide to the nests, closes a gripper on each blue tube end, opens the nests, retracts Z and &ndash; past the slack point on the analog &ndash; extends the horizontal X slide so the tube ends come up and over with slack; with the head retracted and both dispensers ready the dispenser slide carries the bushings onto the tube ends for the dwell, pulls back, Z returns toward the nests and X retracts near them, the nests close, each side is judged, the grippers open and Z retracts. Station 3 tracking per nest side (Upstream = nest A, Downstream = nest B).',
    devices: 'Diagonal Slide (Z) &ndash; VB12 valve 3 (5/3), retracted switch VB10 IN4 CH1, D-MP050B 4&ndash;20 mA position on VB10 AXA CH0 (0.01221 mm per count; HMI_SlideExtendedPosition 48, HMI_SlideSlackPosition 38, HMI_SlideReturnPosition 43 mm) &middot; Horizontal Slide (X, MXS) &ndash; VB12 valve 2 (5/3), extended switch VB10 IN4 CH0, retracted by 500 ms delay &middot; Dispenser Slide &ndash; VB12 valve 1 (5/3), switches VB10 IN3 CH6 / CH7 &middot; Nest Opener Upstream / Downstream &ndash; VB12 valves 4 / 6, closed switches VB10 IN4 CH3 / CH2, opened by 100 ms delay &middot; Tube Gripper Upstream / Downstream &ndash; VB12 valves 5 / 7, delay-confirmed (100 ms) &middot; Tube Present Upstream / Downstream &ndash; Banner Q4X on VB10 IN4 CH5 / CH4, debounced 100 ms',
    notes: 'StaNum 3, StaNumPre 2; Attempt at state 7, Success at 40 when the dwell ran and that side&rsquo;s dispenser completed (or dry run), FailureType 31 tube missing (latched at the index without a cycle, as a warning), 32 dip not completed; ConsecFails fault (setpoint 3). A side with no tube keeps its gripper open and its nest closed; both missing = no cycle and the station reports complete. Dry run skips the dispenser handshake. Handshakes: p_DispenseRequest (state 25), p_TubeOutOfDispenser (slide retracted or Z not retracted, never at 25); reads p_DispenseReady / p_DispenseComplete of each dispenser, the complete latched per side (DipComplete) for the judge. HoldingTube per side survives every stop and is cleared at 43 or when the gripper opens; initialization only retracts the dispenser slide while tubes are held (grippers, X, Z and nests are only moved with nothing held) and state 4 re-enters by the Z zones and X switch: Z extended and not dipped &rarr; 13, Z not extended and X not extended &rarr; 16, X extended &rarr; 19, dipped and Z not extended &rarr; 31, dipped and Z extended &rarr; 34. q_ActuatorsSafe = Z retracted switch and both nests closed. Faults in the TubeFeed device form on every sensed move (Z extend / retract, X extend, slide extend / retract and misconfigured, nest open / close per side, 5 s), waiting for dispenser ready (19) and dip complete (28) 10 s; no fault on the delay-only gripper moves.',
    extra: { Form: 'L2_S06_SoftCapGripper pneumatics + L2_S04_SpikePNP tracking and judge; Jason&rsquo;s returned rules (Work drops at 127, held-part latch clears on the gripper opened bit)', Logic: '7 &ndash; sequence per Mark&rsquo;s Dec 10 note and the CAD; delays, dwell and Z thresholds are the Dec 10 seeds', Referenced: 'L2S03_proposal_2026-12-10.md, Master Electrical BOM / IP tabs (Dec 10), VB10 / VB12 SMC layouts, VB12 valve order note', Ask: '98, 100&ndash;107' },
  };
  for (const s of SIDES) {
    const o = meta['L2_S04_Dispenser' + s];
    const nib = s === 'Upstream' ? ['46.0&ndash;46.3', '52.0&ndash;52.3'] : ['46.4&ndash;46.7', '52.4&ndash;52.7'];
    meta['L2_S03_Dispenser' + s] = {
      title: 'L2S03 &ndash; Solvent dispenser ' + s + ' (Marposs Dosaset DST503)',
      does: 'Enters PLC mode at every boot (READY and no ALARM, RESET pulse, START pulse, wheel to the selected adapter), then for each dip holds START while the solvent gripper has the tube end in the bushing (500 ms minimum), drops it once the tube end is pulled out, and waits for READY after the wheel turn.',
      devices: 'Dosaset DST503-ET &ndash; EX600-DMPF on VB1, out ' + nib[0] + ' (IN1, IN2, START, RESET), in ' + nib[1] + ' (OUT1, OUT2, READY, ALARMS), as wired for L2S04',
      notes: 'The L2S04 dispenser program moved (same rungs, requester renamed): self-actuated follower of the solvent gripper (p_DispenseRequest, p_TubeOutOfDispenser); publishes p_DispenseReady and p_DispenseComplete. START is held through a fault until the gripper reports the tube end out, never dropped with a tube end in the bushing. HMI_AdapterPosition 1&ndash;4 selects the adapter, the echo is checked. Alarms: dispenser alarm (sealed), waiting for ready (10 s), waiting for tube out (10 s), adapter mismatch (5 s). Reads Station[3].OpStatus of its side.',
      extra: { Form: (o && o.extra && o.extra.Form) || 'L2_S01 Dereeler follower form + DST manual ch. 13 handshake', Logic: '6', Referenced: 'DST Manual ch. 13 and 15, Tim&rsquo;s notes', Ask: '99, 110' },
    };
    delete meta['L2_S04_Dispenser' + s];
  }
  {
    const p = meta[PNP.PROG] || fail('meta ' + PNP.PROG);
    p.title = 'L2S04 &ndash; Spike and cap pick and place, insert';
    p.does = 'Picks both spikes from the escapement and pushes them onto the tube ends held by the funnel grippers while the spindle oscillates; judges each side from its load cell. Station 4 tracking per nest side (Upstream = nest A, Downstream = nest B); a side with no part, locked out or without a spike presented idles. The solvent dip moved to L2S03 (0.25).';
    p.devices = p.devices.replace('seven positions', 'five positions (Pick, PreInsert, FunnelOpen, Insert, SeatLimit)').replace('four positions', 'three positions (Pick, Place, Retract)');
    p.notes = 'StaNum 4, StaNumPre 3; Attempt at state 7, Success at 40 from the force window, FailureType 41&ndash;45, ConsecFails fault (setpoint 3). Sequence: funnels close, Z to pick (escapement safe), grip, wait for the release, Z retract, X pre-insert, Z place, oscillate and X to funnel open (confirmed: X in position, spindle oscillating), funnels open, X insert, seat jog, judge and home the spindle, release, Z retract, X to pick. Handshakes: p_PartsPicked (states 16&ndash;49), p_PnpClearOfEscapement. Permissives: Z lowers to pick only with the escapement safe; X moves with Z retracted or at place beyond pre-insert; Z moves at pick with the escapement safe or clear, or in the insert zone. HoldingPart per side survives every stop and is cleared at 43 or when the gripper opens; state 4 re-enters by the head position (at pick 16 / 19, retracted 22 / 25, place height 28 / 40). q_ActuatorsSafe = funnels open and (X at pick or Z at retract). Every HMI axis value is as Jason left it (all 0; indices renumbered, ask 108).';
    p.extra = { ...(p.extra || {}), Form: 'L2_S10 servo PNP + S05_ServoPNP + L2_S01 pass / fail; 0.25 without the dip', Ask: '10, 40 (moved to L2S03), 108' };
  }
  fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  if (!bk.includes('<tr><td>98</td>')) {
    must(/<tr><td>97<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk), 'ask 97 is the last row');
    bk = bk.replace(/(<tr><td>97<\/td>[\s\S]*?<\/tr>)\n<\/table>/, (m, p) => p + '\n' + [
      row(98, 'L2S03 built as three programs: <code>L2_S03_SolventGripper</code> (the head, Station[3] tracking per nest side) and <code>L2_S03_DispenserUpstream</code> / <code>Downstream</code> (the L2S04 dispenser programs moved, requester renamed); station list &ldquo;L2S03 Solvent Apply: &rdquo;. Say if you want other names or one program.', 'Jason'),
      row(99, 'The two Dosasets stay on the VB1 DMPF (out 46, in 52) as wired for L2S04; only the ParameterConnections re-point to the L2S03 programs. Say if they move to another node.', 'Jason'),
      row(100, 'VB10 built as a generic SINT node, in 8 / out 6: IN1&ndash;IN4 bytes 0&ndash;3, AXA CH0 / CH1 bytes 4&ndash;7; DYPE out bytes 0&ndash;1 (VB12 valves, A coil = extend / close), VB10&rsquo;s own 12 coils bytes 2&ndash;5 (L2S2, not written). VB12 valves 1&ndash;3 (dispenser slide, X, Z) taken as the three SY3300 5/3 closed-center valves, 4&ndash;7 as SY3200 doubles. Confirm the byte order and the valve order.', 'Jason'),
      row(101, 'Nest openers IN4 CH2 = Downstream, CH3 = Upstream; tube verify CH4 = Downstream, CH5 = Upstream (BOM order). Say if either pair is swapped.', 'Jason'),
      row(102, 'The dispenser slide carries the bushings onto the held tube ends only with Z retracted and X extended; the tube ends sit in the bushings for the 700 ms dwell while both units START, then the slide pulls them out. Say if the bushings approach another way.', 'Mark'),
      row(103, 'Z analog scaled 50 mm / 4095 counts in the rung (0.01221 mm per count); HMI_SlideExtendedPosition 48, HMI_SlideSlackPosition 38, HMI_SlideReturnPosition 43 mm are seeds. Set them at the machine; say if the sensor reads the other way (retracted = high).', 'Mark / Jason'),
      row(104, 'X has no retracted switch: X retracted = 500 ms after the retract command, and the nests close only with Z extended as well. Say if a switch is coming.', 'Mark'),
      row(105, 'A nest on station without a tube fails (31) at the index without a cycle; the other side dips; both missing = no cycle, station complete. Three failures in a row = fault (ConsecFails 3). Say if a missing tube should skip instead of fail.', 'Jason'),
      row(106, 'Stop with tubes held: initialization only retracts the dispenser slide and keeps the grippers closed; state 4 re-enters by the Z zones and X switch (13 / 16 / 19 / 31 / 34). Say if a held tube should rather be released and the nest failed.', 'Jason'),
      row(107, 'q_ActuatorsSafe = Z retracted switch and both nests closed; the grippers may be open or closed. Say if X must also be retracted for the index.', 'Mark'),
      row(108, 'L2S04 X / Z position indices renumbered with the dispense positions gone (X 0 Pick, 1 PreInsert, 2 FunnelOpen, 3 Insert, 4 SeatLimit; Z 0 Pick, 1 Place, 2 Retract); every HMI value is still 0 as returned.', 'Jason'),
      row(109, 'The binder&rsquo;s &ldquo;Solvent Dispensing&rdquo; tab still says the spike ID is wetted; L2S03 wets the blue tube OD. Binder to be corrected?', 'Mark'),
      row(110, 'The two units now dip a tube end instead of a spike: do the unit settings and the adapter change (N. C. VIB. 2, D. A. START 0, adapter position 1 were set for the spike at L2S04; a tube may need a different adapter bushing or vibration count)? Built with no change.', 'Tim'),
    ].join('\n') + '\n</table>');
  }
  bk = soft(bk, 'Polls thirty-six state machines', 'Polls thirty-seven state machines (L2S03&rsquo;s three in, the two L2S04 dispensers out)', 'Supervisor polls');
  bk = bk.replace(/(\d+) parameter connections/, countOf(x, '<ParameterConnection ') + ' parameter connections');
  fs.writeFileSync(backF, bk);
  const ncF = PLAN + '/NAMES_CONTRACT_L2S03.md';
  if (!fs.existsSync(ncF)) fs.writeFileSync(ncF, [
    '# NAMES CONTRACT - 1163 L2S03 Solvent Apply (v0.25, 2026-12-10)', '',
    '| Item | Name |', '|---|---|',
    '| Programs | `L2_S03_SolventGripper`, `L2_S03_DispenserUpstream`, `L2_S03_DispenserDownstream` (schedule before L2_S04_SpikeEscapement) |',
    '| Station | StaNum 3, StaNumPre 2; `g_L2StationList[3]` = "L2S03 Solvent Apply: "; Upstream = nest A, Downstream = nest B |',
    '| Publics | gripper: `p_DispenseRequest` (state 25), `p_TubeOutOfDispenser`; dispensers: `p_DispenseReady`, `p_DispenseComplete` |',
    '| To the indexer | `q_StationComplete`, `q_ActuatorsSafe` (Z retracted AND nests closed), `q_Pause` (AlwaysOff), PauseReason 3, StationCompleteTimes[3] (ONS.9) |',
    '| Node | `vb10_MainAssembly` 10.68.167.96, generic SINT in 8 / out 6; `vb10_MainAssembly_IN/_OUT`; Supervisor EIP node 46, Alarm[48] "Loss Of VB10 Valve Bank EIP Communications" |',
    '| VB10 in | [2].6 slide extended, [2].7 slide retracted, [3].0 X extended, [3].1 Z retracted, [3].2 nest Downstream closed, [3].3 nest Upstream closed, [3].4 tube Downstream, [3].5 tube Upstream, [4]/[5] Z position bytes |',
    '| VB10 out (VB12) | [0].0/.1 slide, [0].2/.3 X, [0].4/.5 Z, [0].6/.7 nest Upstream open/close, [1].0/.1 gripper Upstream close/open, [1].2/.3 nest Downstream, [1].4/.5 gripper Downstream |',
    '| Dosasets | VB1 DMPF out 46 (Upstream .0-.3, Downstream .4-.7), in 52 (same nibbles) - unchanged, re-pointed |',
    '| Z zones | `DiagonalSlidePosition` = counts x 0.01221 mm; `DiagonalSlideExtended` >= HMI_SlideExtendedPosition (48), `DiagonalSlidePastSlack` <= HMI_SlideSlackPosition (38), `DiagonalSlideNearNest` >= HMI_SlideReturnPosition (43) |',
    '| Delays | X retract 500 ms, nest open 100 ms, gripper close / open 100 ms, dwell 700 ms, device faults 5 s, dispenser waits 10 s |',
    '| Tracking | Attempt at 7, Success at 40 (Dipped AND DipComplete{Side} or DryRun), FailureType 31 tube missing (at the index), 32 dip not completed; ConsecFails setpoint 3 |',
    '| Memories | HoldingTube{Side} (set 10, cleared 43 / gripper opened), Dipped (set 28, cleared 4), DipComplete{Side} (set 25-28, cleared 4) |',
    '| L2S04 | states 19 Z retract, 22 pre-insert, 25 place, 28 oscillate / funnel open, 31 funnels open, 34 insert, 37 seat jog, 40 judge, 43 release, 46 Z retract, 49 X pick, 52 complete; X positions 0-4, Z 0-2; p_PartsPicked = 16..49 |',
    '',
  ].join('\n'));
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | L2S03 Solvent Apply (three programs, VB10) + the dip removed from L2S04, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', machine block, meta (+3 S03, S04 PNP rewritten, S04 dispensers removed), asks 98-110, NAMES_CONTRACT_L2S03, cost_ledger');
  // the document (returnIntake form)
  const cfg = JSON.parse(fs.readFileSync(B + '/intake.json', 'utf8'));
  must(/S0\[123469\]/.test(cfg.programs), 'intake.json programs regex includes L2_S03');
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
