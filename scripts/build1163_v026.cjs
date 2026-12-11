#!/usr/bin/env node
'use strict';
/**
 * build1163_v026.cjs — 1163 v0.26: L2_S10_BlueTubeCoiler coil recovery on Jason's returned program export (2026-12-11), rolled out to L2_S14.
 *
 *   node scripts/build1163_v026.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.26.L5X --version 0.26 --base 0.25
 *
 *   Base: Jason's program-only export Deliveries/1163/returned/L2_S10_BlueTubeCoiler.L5X (Dec 11 09:01) replaces the stamped L2_S10
 *   (InitializedA / B, 115 / 118 / 121 held path, StepMethod Z profile, RAxis{Side}Coil, Debug-style test bits, 5 s fault times).
 *   On it, the recovery agreed in generated/1163/L2S10_COIL_RECOVERY_PROPOSAL.md (asks 111-117, Jason 2026-12-11):
 *     - CoilStarted{Side} is an OTL / OTU latch (S04 HoldingPart form): set at 13, cleared at 43 or on the spike gripper opened bit;
 *       Work{Side} holds while the tube is held. A held tube is never released by initialization (100 only with nothing held).
 *     - Re-entry from state 2 by situation: nothing held -> 100; tube held, Z still at pick -> 13; coil finished at place -> 34;
 *       otherwise -> 121 heads back onto the profile for where X stands (computed MAM at manual speed, R 1.0 deg / Z 0.2 mm) -> 25 -> 28.
 *     - 28 locks only a head that is not already cammed, at CamLockPosition = X - place (CoilTravel at coil start = unchanged cycle).
 *     - Any fault stops an X move at the decel entered for that move (MAS Move in 127); entering manual releases the auto cams.
 *     - Initialization (100) fails a nest attempted without a coil placed (Failure 101, Coil Interrupted warning) - covers a tube released in manual.
 *     - Alarms 25 / 26 Waiting For Heads To Profile; TestStationMode / SlowMode -> Debug.0 / .1 (delivered 0); HRTEST, HMI_Toggle,
 *       RotaryLimLow, InitializedA / B, states 115 / 118 go; MCCP ZCam length follows the selected Z method (ZCamLength 8 / 2).
 *   L2_S14_ClearTubeCoiler = the new L2_S10 by the proven name map (program name, alarm prefix, StaNum / StaNumPre, FailureType 141)
 *   with its own tag values carried from the 0.25 stamp. Everything else byte-identical to the stamp. Gates, then cover note sources;
 *   returnIntake.cjs delivers, stamps and regenerates the cover note. Word document: scripts/doc1163_s10_recovery.cjs.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, setRungComment, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, insertBefore, countOf, rep1, moduleXml, realTag, dintTag, dintCommentTag, copyTag, alarmArrayTag, stringArrayTag } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const JOB = '1163', M = '1163_Haemonetics', VERSION = '0.26', SHORT = 'Dec 11', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.25_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.25 stamp'); })();
const RET = D + '/returned/L2_S10_BlueTubeCoiler.L5X';
const S10 = 'L2_S10_BlueTubeCoiler', S14 = 'L2_S14_ClearTubeCoiler';
const SIDES = ['Upstream', 'Downstream'];
const log = [];
const base = fs.readFileSync(BASE, 'utf8'), ret = fs.readFileSync(RET, 'utf8');
let x = base;
const stampS10 = programBody(base, S10) || fail('stamped ' + S10);
const stampS14 = programBody(base, S14) || fail('stamped ' + S14);

// ═══ 0. Jason's returned L2_S10 program ═════════════════════════════════════
let p;
{
  must(/TargetName="L2_S10_BlueTubeCoiler" TargetType="Program"/.test(ret) && /ExportDate="Fri Dec 11 09:01:5\d 2026"/.test(ret), 'the returned export is the Dec 11 09:01 program export');
  const m = /<Program Use="Target" Name="L2_S10_BlueTubeCoiler"[\s\S]*?<\/Program>/.exec(ret) || fail('returned target program');
  p = m[0].replace('<Program Use="Target" ', '<Program ');
  must(rungList(p).length === 276 && countOf(p, '<Tag Name=') === 309, 'returned program 276 rungs / 309 tags');
  must(rungList(stampS10).length === 272 && countOf(stampS10, '<Tag Name=') === 299, 'stamped program 272 rungs / 299 tags');
  log.push(S10 + ': Jason\'s Dec 11 export taken as the base (276 rungs, 309 tags; stamp 272 / 299)');
}

// ═══ 1. the recovery on L2_S10 ═════════════════════════════════════════════
const edit = (rn, fn) => { p = putRungs(p, rn, fn(rungList(getRoutine(p, rn) || fail('no routine ' + rn)))); };
const at = (rs, text) => { const i = rs.findIndex((r) => rungText(r) === text); must(i >= 0, 'rung not found: ' + text.slice(0, 90)); return i; };
const swap = (rs, from, to, comment) => { const i = at(rs, from); rs[i] = setRungText(rs[i], to); if (comment) rs[i] = setRungComment(rs[i], comment); return rs; };
const drop = (rs, from) => { rs.splice(at(rs, from), 1); return rs; };
const after = (rs, anchor, rung) => { rs.splice(at(rs, anchor) + 1, 0, rung); return rs; };
const sub = (rs, from, a, b, what) => { const i = at(rs, from); const t = rungText(rs[i]); must(t.split(a).length === 2, what + ': expected once'); rs[i] = setRungText(rs[i], t.replace(a, b)); return rs; };
const T = '\\L2_Tracking.p_Data.Nest[NestNumCurrent', P = '].PartStatus.Station[StaNum].';
const both = (f) => SIDES.map(f);

// R01: one Initialized (nothing held, everything home); the single-step block back to the standard form; the test bits as Debug
edit('R01_Inputs', (rs) => {
  const initA = rs.map(rungText).find((t) => t.endsWith('OTE(InitializedA);')) || fail('InitializedA rung');
  swap(rs, initA, initA.replace('OTE(InitializedA);', 'OTE(Initialized);'));
  must(rungText(rs[at(rs, initA.replace('OTE(InitializedA);', 'OTE(Initialized);'))]) === rungText(rungList(getRoutine(stampS10, 'R01_Inputs')).find((r) => rungText(r).endsWith('OTE(Initialized);'))), 'Initialized rung = the stamp\'s');
  drop(rs, rs.map(rungText).find((t) => t.endsWith('OTE(InitializedB);')) || fail('InitializedB rung'));
  const ss = rs.map(rungText).find((t) => t.includes('XIC(HRTEST.1) ]')) || fail('SS rung with HRTEST');
  swap(rs, ss, ss.replace('[XIC(\\L2_Tracking.p_Data.Station[StaNum].OpStatus.SingleCycleB) ,XIC(HRTEST.1) ] ]OTE(SS);', 'XIC(\\L2_Tracking.p_Data.Station[StaNum].OpStatus.SingleCycleB) ]OTE(SS);'));
  return rs;
});

// R02: the situation re-entries, the init chain without 115 / 118, state 121
edit('R02_StateTransitions', (rs) => {
  sub(rs, rs.map(rungText).find((t) => t.includes('MOVE(2,Control.StateReg);')), 'XIO(InitializedA) XIO(InitializedB) ,', 'XIO(Initialized) ,', 'state 2');
  sub(rs, rs.map(rungText).find((t) => t.includes('MOVE(3,Control.StateReg);')), '] XIC(InitializedA) ,', '] XIC(Initialized) ,', 'state 3');
  sub(rs, rs.map(rungText).find((t) => t.includes('MOVE(4,Control.StateReg);')), 'XIC(Status.State[3]) XIC(InitializedA) ,', 'XIC(Status.State[3]) XIC(Initialized) ,', 'state 4');
  sub(rs, rs.map(rungText).find((t) => t.includes('MOVE(7,Control.StateReg)')), 'XIC(TestStationMode)', 'XIC(Debug.0)', 'state 7');
  swap(rs, 'XIC(Status.State[10])[XIO(WorkUpstream) ,XIC(SpikeGripperUpstreamClosed) ][XIO(WorkDownstream) ,XIC(SpikeGripperDownstreamClosed) ]XIC(SS_OK)MOVE(13,Control.StateReg);',
    '[XIC(Status.State[10]) [XIO(WorkUpstream) ,XIC(SpikeGripperUpstreamClosed) ] [XIO(WorkDownstream) ,XIC(SpikeGripperDownstreamClosed) ] ,XIC(Status.State[2]) XIO(Initialized) XIC(CycleRunning) [XIC(CoilStartedUpstream) XIC(ZAxisUpstreamPick.InPos) ,XIC(CoilStartedDownstream) XIC(ZAxisDownstreamPick.InPos) ] ]XIC(SS_OK)MOVE(13,Control.StateReg);',
    'State 13: Open the coil grippers to the coil diameter; a held tube still down in the nest restarts here');
  const head = (s) => '[XIO(Work' + s + ') ,[XIC(iq_RAxis' + s + '.PositionCamStatus) ,XIC(RAxis' + s + '_MAM.PC) CMP(iq_RAxis' + s + '.ActualPosition >= RAxis' + s + 'MotionParameters.Position - 1.0) CMP(iq_RAxis' + s + '.ActualPosition <= RAxis' + s + 'MotionParameters.Position + 1.0) ] [XIC(iq_ZAxis' + s + '.PositionCamStatus) ,XIC(ZAxis' + s + '_MAM.PC) CMP(iq_ZAxis' + s + '.ActualPosition >= ZAxis' + s + 'MotionParameters.Position - 0.2) CMP(iq_ZAxis' + s + '.ActualPosition <= ZAxis' + s + 'MotionParameters.Position + 0.2) ] ]';
  swap(rs, 'XIC(Status.State[22])[XIO(WorkUpstream) ,XIC(ZAxisUpstream_MAM.PC) XIC(ZAxisUpstreamCoilStart.InPos) ][XIO(WorkDownstream) ,XIC(ZAxisDownstream_MAM.PC) XIC(ZAxisDownstreamCoilStart.InPos) ]XIC(SS_OK)MOVE(25,Control.StateReg);',
    '[XIC(Status.State[22]) [XIO(WorkUpstream) ,XIC(ZAxisUpstream_MAM.PC) XIC(ZAxisUpstreamCoilStart.InPos) ] [XIO(WorkDownstream) ,XIC(ZAxisDownstream_MAM.PC) XIC(ZAxisDownstreamCoilStart.InPos) ] ,XIC(Status.State[121]) ' + both(head).join(' ') + ' ]XIC(SS_OK)MOVE(25,Control.StateReg);',
    'State 25: Close the nests, from 22 or from 121 with every working head back on the profile (R within 1.0 deg, Z within 0.2 mm)');
  swap(rs, '[XIC(Status.State[25]) ,XIC(Status.State[121]) ][[XIO(WorkUpstream) ,XIC(NestOpenerUpstreamRetracted) ] [XIO(WorkDownstream) ,XIC(NestOpenerDownstreamRetracted) ] ,XIC(TestStationMode) ]XIC(SS_OK)MOVE(28,Control.StateReg);',
    'XIC(Status.State[25])[[XIO(WorkUpstream) ,XIC(NestOpenerUpstreamRetracted) ] [XIO(WorkDownstream) ,XIC(NestOpenerDownstreamRetracted) ] ,XIC(Debug.0) ]XIC(SS_OK)MOVE(28,Control.StateReg);');
  swap(rs, '[XIC(Status.State[31]) ,XIC(Status.State[3]) XIC(InitializedB) XIC(CycleRunning) XIO(Lockout) ]XIC(XAxis_MAM.PC)XIC(XAxisPlace.InPos)XIC(SS_OK)MOVE(34,Control.StateReg);',
    '[XIC(Status.State[31]) XIC(XAxis_MAM.PC) ,XIC(Status.State[2]) XIO(Initialized) XIC(CycleRunning) [XIC(CoilStartedUpstream) ,XIC(CoilStartedDownstream) ] [XIO(CoilStartedUpstream) ,XIC(RAxisUpstreamCoil.InPos) XIO(ZAxisUpstreamPick.InPos) ] [XIO(CoilStartedDownstream) ,XIC(RAxisDownstreamCoil.InPos) XIO(ZAxisDownstreamPick.InPos) ] ]XIC(XAxisPlace.InPos)XIC(SS_OK)MOVE(34,Control.StateReg);',
    'State 34: Release the heads from the X axis; a finished coil still held at place restarts here');
  swap(rs, 'XIC(Status.State[2])XIO(InitializedA)XIO(InitializedB)XIC(CoilGripperUpstreamClosed)XIC(CoilGripperDownstreamClosed)[XIC(XAxisPlace.InPos) ,XIC(SpikeGripperUpstreamOpened) XIC(SpikeGripperDownstreamOpened) ]XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);',
    'XIC(Status.State[2])XIO(Initialized)XIO(CoilStartedUpstream)XIO(CoilStartedDownstream)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);',
    'State 100: Start of initialization with no tube held, release the grippers');
  drop(rs, rs.map(rungText).find((t) => t.endsWith('MOVE(115,Control.StateReg);')) || fail('115 rung'));
  swap(rs, '[XIC(Status.State[100]) XIC(SpikeGripperUpstreamOpened) XIC(SpikeGripperDownstreamOpened) XIC(CoilGripperUpstreamClosed) XIC(CoilGripperDownstreamClosed) XIC(XAxisPlace.InPos) XIC(SS_OK) MOVE(103,Control.StateReg) ,XIC(Status.State[115]) XIC(SpikeGripperUpstreamClosed) XIC(SpikeGripperDownstreamClosed) XIC(CoilGripperUpstreamOpened) XIC(CoilGripperDownstreamOpened) XIC(XAxisPick.InPos) XIC(SS_OK) MOVE(118,Control.StateReg) ];',
    'XIC(Status.State[100])XIC(SpikeGripperUpstreamOpened)XIC(SpikeGripperDownstreamOpened)XIC(CoilGripperUpstreamClosed)XIC(CoilGripperDownstreamClosed)XIC(SS_OK)MOVE(103,Control.StateReg);');
  swap(rs, '[XIC(Status.State[103]) XIC(ZAxisUpstream_MAM.PC) XIC(ZAxisUpstreamRetract.InPos) XIC(ZAxisDownstream_MAM.PC) XIC(ZAxisDownstreamRetract.InPos) ,XIC(Status.State[118]) XIC(ZAxisUpstream_MAM.PC) XIC(ZAxisUpstreamCoilStart.InPos) XIC(ZAxisDownstream_MAM.PC) XIC(ZAxisDownstreamCoilStart.InPos) ]XIC(SS_OK)MOVE(106,Control.StateReg);',
    'XIC(Status.State[103])XIC(ZAxisUpstream_MAM.PC)XIC(ZAxisUpstreamRetract.InPos)XIC(ZAxisDownstream_MAM.PC)XIC(ZAxisDownstreamRetract.InPos)XIC(SS_OK)MOVE(106,Control.StateReg);');
  swap(rs, 'XIC(Status.State[106])[XIC(NestOpenerUpstreamRetracted) XIC(NestOpenerDownstreamRetracted) ,XIC(TestStationMode) ]XIC(SS_OK)[XIC(SpikeGripperUpstreamOpened) XIC(SpikeGripperDownstreamOpened) MOVE(109,Control.StateReg) ,[XIC(SpikeGripperUpstreamClosed) ,XIC(SpikeGripperDownstreamClosed) ] MOVE(121,Control.StateReg) ];',
    'XIC(Status.State[106])[XIC(NestOpenerUpstreamRetracted) XIC(NestOpenerDownstreamRetracted) ,XIC(Debug.0) ]XIC(SS_OK)MOVE(109,Control.StateReg);');
  for (const [n, t] of [[103, 'XIC(Status.State[100])XIC(SpikeGripperUpstreamOpened)XIC(SpikeGripperDownstreamOpened)XIC(CoilGripperUpstreamClosed)XIC(CoilGripperDownstreamClosed)XIC(SS_OK)MOVE(103,Control.StateReg);'], [106, 'XIC(Status.State[103])XIC(ZAxisUpstream_MAM.PC)XIC(ZAxisUpstreamRetract.InPos)XIC(ZAxisDownstream_MAM.PC)XIC(ZAxisDownstreamRetract.InPos)XIC(SS_OK)MOVE(106,Control.StateReg);']])
    must(rungList(getRoutine(stampS10, 'R02_StateTransitions')).some((r) => rungText(r) === t), 'state ' + n + ' rung = the stamp\'s');
  after(rs, 'XIC(Status.State[109])XIC(RAxisUpstream_MAM.PC)XIC(RAxisDownstream_MAM.PC)XIC(SS_OK)MOVE(112,Control.StateReg);',
    newRung('State 121: A tube held mid-coil, bring the heads back onto the profile for where X stands',
      'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)[XIC(CoilStartedUpstream) ,XIC(CoilStartedDownstream) ][XIO(CoilStartedUpstream) ,XIO(ZAxisUpstreamPick.InPos) ][XIO(CoilStartedDownstream) ,XIO(ZAxisDownstreamPick.InPos) ][XIO(XAxisPlace.InPos) ,XIC(CoilStartedUpstream) XIO(RAxisUpstreamCoil.InPos) ,XIC(CoilStartedDownstream) XIO(RAxisDownstreamCoil.InPos) ]XIC(SS_OK)MOVE(121,Control.StateReg);'));
  return rs;
});

// R03: Work holds on the held tube, CoilStarted latch, initialization fails an unfinished nest, grippers off the 115 path, the lock at the profile position
edit('R03_StateLogic', (rs) => {
  for (const s of SIDES) {
    sub(rs, rs.map(rungText).find((t) => t.endsWith('OTE(Work' + s + ');')), 'XIO(Status.State[127]) ]OTE(Work' + s + ');', 'XIO(Status.State[127]) ,XIC(CoilStarted' + s + ') ]OTE(Work' + s + ');', 'Work ' + s);
    swap(rs, '[XIC(Status.State[10]) XIC(Work' + s + ') ,XIC(CoilStarted' + s + ') XIO(Status.State[46]) XIO(Status.State[103]) XIO(Status.State[127]) ]OTE(CoilStarted' + s + ');',
      '[XIC(Status.State[13]) XIC(Work' + s + ') OTL(CoilStarted' + s + ') ,[XIC(Status.State[43]) ,XIC(SpikeGripper' + s + 'Opened) ] OTU(CoilStarted' + s + ') ];',
      s === 'Upstream' ? 'Tube held: latched once the spike gripper has closed on the tube, cleared when it opens' : '');
    // spike gripper: closed while the tube is held
    sub(rs, rs.map(rungText).find((t) => t.endsWith('OTE(q_CloseSpikeGripper' + s + ');')), '[[XIC(Status.State[10]) ,XIC(Status.State[115]) ] XIC(Work' + s + ') ,XIC(q_CloseSpikeGripper' + s + ') XIO(Status.State[43]) XIO(Status.State[100]) ]',
      '[XIC(Status.State[10]) XIC(Work' + s + ') ,XIC(CoilStarted' + s + ') XIO(Status.State[43]) ,XIC(q_CloseSpikeGripper' + s + ') XIO(Status.State[43]) XIO(Status.State[100]) ]', 'close spike ' + s);
    sub(rs, rs.map(rungText).find((t) => t.endsWith('OTE(q_OpenSpikeGripper' + s + ');')), '[XIO(Status.State[10]) XIO(Status.State[115]) ,XIO(Work' + s + ') ]', '[XIO(Status.State[10]) ,XIO(Work' + s + ') ]', 'open spike ' + s);
    sub(rs, rs.map(rungText).find((t) => t.endsWith('OTE(q_OpenCoilGripper' + s + ');')), '[[XIC(Status.State[13]) ,XIC(Status.State[115]) ] XIC(Work' + s + ') ,', '[XIC(Status.State[13]) XIC(Work' + s + ') ,', 'open coil ' + s);
    sub(rs, rs.map(rungText).find((t) => t.endsWith('OTE(q_CloseCoilGripper' + s + ');')), '[XIO(Status.State[13]) XIO(Status.State[115]) ,XIO(Work' + s + ') ]', '[XIO(Status.State[13]) ,XIO(Work' + s + ') ]', 'close coil ' + s);
    // auto lock at the profile position, only a head not already cammed; release at 34 or on entering manual
    swap(rs, 'XIC(Status.State[28])XIC(Work' + s + ')XIC(RotaryCam_MCCP.DN)XIC(ZCam_MCCP.DN)MAPC(iq_RAxis' + s + ',iq_XAxis,RAxis' + s + '_MAPC,0,RotaryCamProfile,1,1,Once,Immediate,CoilStartPosition,CoilTravel,New Cam,Command,Reverse Only)MAPC(iq_ZAxis' + s + ',iq_XAxis,ZAxis' + s + '_MAPC,0,ZCamProfile,1,1,Once,Immediate,CoilStartPosition,CoilTravel,New Cam,Command,Reverse Only);',
      'XIC(Status.State[28])XIC(Work' + s + ')XIC(RotaryCam_MCCP.DN)XIC(ZCam_MCCP.DN)[XIO(iq_RAxis' + s + '.PositionCamStatus) MAPC(iq_RAxis' + s + ',iq_XAxis,RAxis' + s + '_MAPC,0,RotaryCamProfile,1,1,Once,Immediate,CoilStartPosition,CamLockPosition,New Cam,Command,Reverse Only) ,XIO(iq_ZAxis' + s + '.PositionCamStatus) MAPC(iq_ZAxis' + s + ',iq_XAxis,ZAxis' + s + '_MAPC,0,ZCamProfile,1,1,Once,Immediate,CoilStartPosition,CamLockPosition,New Cam,Command,Reverse Only) ];',
      'Lock the ' + s + ' head to the X axis at the profile position for where X stands; a head still cammed is left alone');
    sub(rs, rs.map(rungText).find((t) => t.startsWith('XIC(Status.State[34])XIC(Work' + s + ')MAS(')), 'XIC(Status.State[34])XIC(Work' + s + ')MAS(',
      '[XIC(Status.State[34]) XIC(Work' + s + ') ,XIC(Status.State[1]) XIO(CamJog' + s + ') [XIC(iq_RAxis' + s + '.PositionCamStatus) ,XIC(iq_ZAxis' + s + '.PositionCamStatus) ] ]MAS(', 'release ' + s);
  }
  { const i = rs.findIndex((r) => rungText(r).startsWith('[XIC(Status.State[34]) XIC(WorkUpstream) ,')); rs[i] = setRungComment(rs[i], 'Release the heads from the X axis once the coil move is done, or on entering manual'); }
  swap(rs, 'XIC(Status.State[100])ONS(ONS.5)XIO(SingleDisableTracking)[XIC(CoilStartedUpstream) OTL(' + T + 'Upstream' + P + 'Failure) MOVE(101,\\L2_Tracking.p_Data.Nest[NestNumCurrentUpstream].PartStatus.FailureType) ,XIC(CoilStartedDownstream) OTL(' + T + 'Downstream' + P + 'Failure) MOVE(101,\\L2_Tracking.p_Data.Nest[NestNumCurrentDownstream].PartStatus.FailureType) ];',
    'XIC(Status.State[100])ONS(ONS.5)XIO(SingleDisableTracking)' + '[' + both((s) => 'XIC(' + T + s + P + 'Attempt) XIO(' + T + s + P + 'Success) OTL(' + T + s + P + 'Failure) MOVE(101,\\L2_Tracking.p_Data.Nest[NestNumCurrent' + s + '].PartStatus.FailureType)').join(' ,') + ' ];',
    'Coil interrupted: initialization fails a nest attempted this cycle without a coil placed');
  // the MCCP point count follows the selected Z method
  sub(rs, rs.map(rungText).find((t) => t.includes('MCCP(ZCam_MCCP,ZCam,8,0,0,ZCamProfile)')), ',XIC(SingleHeight) MOVE(CoilTravel,ZCam[1].Master) MOVE(0.0,ZCam[1].Slave) MOVE(0,ZCam[1].SegmentType) ]MCCP(RotaryCam_MCCP,RotaryCam,2,0,0,RotaryCamProfile)MCCP(ZCam_MCCP,ZCam,8,0,0,ZCamProfile);',
    ',XIC(SingleHeight) MOVE(CoilTravel,ZCam[1].Master) MOVE(0.0,ZCam[1].Slave) MOVE(0,ZCam[1].SegmentType) ,XIC(StepMethod) MOVE(8,ZCamLength) ,XIO(StepMethod) MOVE(2,ZCamLength) ]MCCP(RotaryCam_MCCP,RotaryCam,2,0,0,RotaryCamProfile)MCCP(ZCam_MCCP,ZCam,ZCamLength,0,0,ZCamProfile);', 'MCCP length');
  // the profile position for where X stands, and the head offsets at it
  const seg = (k) => (k ? 'GT(ZCamLength,' + (k + 1) + ') ' : '') + 'LIMIT(ZCam[' + k + '].Master,CamLockPosition,ZCam[' + (k + 1) + '].Master) CPT(ZProfileOffset,ZCam[' + k + '].Slave+(ZCam[' + (k + 1) + '].Slave-ZCam[' + k + '].Slave)*(CamLockPosition-ZCam[' + k + '].Master)/(ZCam[' + (k + 1) + '].Master-ZCam[' + k + '].Master))';
  const lockRung = newRung('Profile position for where X stands: X minus place, the full coil travel with X at coil start; the rotary offset is linear over it',
    '[XIC(Status.State[121]) ,XIC(Status.State[28]) ][XIC(XAxisCoilStart.InPos) MOVE(CoilTravel,CamLockPosition) ,XIO(XAxisCoilStart.InPos) SUB(iq_XAxis.ActualPosition,HMI_XAxis.Parameters.Positions[1],CamLockPosition) [GT(CamLockPosition,CoilTravel) MOVE(CoilTravel,CamLockPosition) ,LT(CamLockPosition,0.0) MOVE(0.0,CamLockPosition) ] ]CPT(RotaryProfileOffset,RotaryCoilTravel*(CoilTravel-CamLockPosition)/CoilTravel);');
  const zRung = newRung('Z profile offset for where X stands: linear inside the segment of the selected Z profile',
    'XIC(Status.State[121])[' + [0, 1, 2, 3, 4, 5, 6].map(seg).join(' ,') + ' ];');
  const i = rs.findIndex((r) => rungText(r).startsWith('XIC(Status.State[28])XIC(WorkUpstream)XIC(RotaryCam_MCCP.DN)'));
  must(i > 0, 'upstream lock rung');
  rs.splice(i, 0, lockRung, zRung);
  return rs;
});

// R04: no HRTEST bypass on the manual moves; a fault stops the X move at the decel entered for it
edit('R04_XAxisServo', (rs) => {
  sub(rs, rs.map(rungText).find((t) => t.endsWith('OTE(XAxisManMoveTrig) ];')), '[XIO(CamJogUpstream) XIO(CamJogDownstream) ,XIC(HRTEST.11) ] [XIC(HMI_XAxis.Control.ManMoves.0)', 'XIO(CamJogUpstream) XIO(CamJogDownstream) [XIC(HMI_XAxis.Control.ManMoves.0)', 'manual moves');
  must(rungList(getRoutine(stampS10, 'R04_XAxisServo')).some((r) => rungText(r) === rungText(rs[rs.findIndex((r) => rungText(r).endsWith('OTE(XAxisManMoveTrig) ];'))])), 'manual rung = the stamp\'s');
  after(rs, rs.map(rungText).find((t) => t.startsWith('XIC(SafetyOK)[XIC(Status.State[1]) XIC(XAxisManMoveTrig) ,')),
    newRung('Stop the X move on a fault at the decel entered for the move', 'XIC(Status.State[127])XIC(XAxis_MAM.IP)MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,XAxisMotionParameters.Decel,Units per sec2,No,0,Units per sec3);'));
  return rs;
});

// R05-R08: the 118 branches go; 121 moves a head that is not cammed to its profile position at manual speed
for (const s of SIDES) {
  edit('R0' + (s === 'Upstream' ? 5 : 6) + '_ZAxis' + s + 'Servo', (rs) => {
    const Z = 'ZAxis' + s;
    sub(rs, rs.map(rungText).find((t) => t.startsWith('XIC(SafetyOK)XIO(Status.State[1])[MOVE(0,' + Z + 'MotionParameters.MoveType)')),
      ',[XIC(Status.State[22]) ,XIC(Status.State[118]) ] MOVE(HMI_' + Z + '.Parameters.Positions[3],' + Z + 'MotionParameters.Position) ];',
      ',XIC(Status.State[22]) MOVE(HMI_' + Z + '.Parameters.Positions[3],' + Z + 'MotionParameters.Position) ,XIC(Status.State[121]) [MOVE(HMI_' + Z + '.Parameters.ManualSpeed,' + Z + 'MotionParameters.Speed) ,CPT(' + Z + 'MotionParameters.Position,HMI_' + Z + '.Parameters.Positions[3]+ZProfileOffset) ] ];', 'Z staging ' + s);
    { const i = rs.findIndex((r) => rungText(r).startsWith('XIC(SafetyOK)XIO(Status.State[1])[MOVE(0,' + Z + 'MotionParameters.MoveType)')); rs[i] = setRungComment(rs[i], 'Auto Mode - 0 pick, 1 place, 2 retract, 3 coil start; 121 back onto the profile at manual speed'); }
    sub(rs, rs.map(rungText).find((t) => t.includes('MAM(iq_' + Z + ',' + Z + '_MAM,')),
      ',XIC(Status.State[46]) ,XIC(Status.State[118]) ] ,XIC(Status.State[103]) ]', ',XIC(Status.State[46]) ,XIC(Status.State[121]) XIO(iq_' + Z + '.PositionCamStatus) ] ,XIC(Status.State[103]) ]', 'Z MAM ' + s);
    return rs;
  });
  edit('R0' + (s === 'Upstream' ? 7 : 8) + '_RAxis' + s + 'Servo', (rs) => {
    const R = 'RAxis' + s;
    sub(rs, rs.map(rungText).find((t) => t.startsWith('XIC(SafetyOK)XIO(Status.State[1])[MOVE(0,' + R + 'MotionParameters.MoveType)')),
      ',[XIC(Status.State[49]) ,XIC(Status.State[109]) ] MOVE(HMI_' + R + '.Parameters.Positions[0],' + R + 'MotionParameters.Position) ];',
      ',[XIC(Status.State[49]) ,XIC(Status.State[109]) ] MOVE(HMI_' + R + '.Parameters.Positions[0],' + R + 'MotionParameters.Position) ,XIC(Status.State[121]) [MOVE(HMI_' + R + '.Parameters.ManualSpeed,' + R + 'MotionParameters.Speed) ,CPT(' + R + 'MotionParameters.Position,HMI_' + R + '.Parameters.Positions[0]+RotaryProfileOffset) ] ];', 'R staging ' + s);
    { const i = rs.findIndex((r) => rungText(r).startsWith('XIC(SafetyOK)XIO(Status.State[1])[MOVE(0,' + R + 'MotionParameters.MoveType)')); rs[i] = setRungComment(rs[i], 'Auto Mode - 0 home; 121 back onto the profile at manual speed'); }
    sub(rs, rs.map(rungText).find((t) => t.includes('MAM(iq_' + R + ',' + R + '_MAM,')),
      '[XIC(Work' + s + ') XIC(Status.State[49]) ,XIC(Status.State[109]) ]', '[XIC(Work' + s + ') [XIC(Status.State[49]) ,XIC(Status.State[121]) XIO(iq_' + R + '.PositionCamStatus) ] ,XIC(Status.State[109]) ]', 'R MAM ' + s);
    return rs;
  });
}

// R20: the test bits as Debug, Coil Interrupted on the unfinished nest, Waiting For Heads To Profile
const ALARMS = [];
{
  const al = tagXml(p, 'AlarmList') || fail('AlarmList');
  for (const m of al.matchAll(/\[(\d+),'([^']*)'\s*\]/g)) ALARMS.push(m[2].replace(/\$00/g, ''));
  must(ALARMS.length === 25 && ALARMS[19] === 'Coil Interrupted, Nest Upstream Failed' && ALARMS[24] === 'Waiting For Nest Opener Downstream To Extend', 'returned alarm list: ' + ALARMS.length);
  ALARMS.push('Waiting For Heads Upstream To Profile', 'Waiting For Heads Downstream To Profile');
}
edit('R20_Alarms', (rs) => {
  for (let i = 0; i < rs.length; i++) {
    const t = rungText(rs[i]);
    if (/XIO\((TestStationMode|SlowMode)\)/.test(t)) rs[i] = setRungText(rs[i], t.replace('XIO(TestStationMode)', 'XIO(Debug.0)').replace('XIO(SlowMode)', 'XIO(Debug.1)'));
  }
  for (const [s, n] of [['Upstream', 19], ['Downstream', 20]])
    sub(rs, rs.map(rungText).find((t) => t.startsWith('XIC(Status.State[100])XIC(CoilStarted' + s + ')[OTE(Alarm[' + n + '].Active)')), 'XIC(CoilStarted' + s + ')[', 'XIC(' + T + s + P + 'Attempt)XIO(' + T + s + P + 'Success)[', 'alarm ' + n);
  const prof = (s, n) => newRung(ALARMS[n], '[XIC(Status.State[121]) XIC(Work' + s + ') MOVE(5000,Control.FaultTime) XIC(Status.TimeoutFlt) [XIO(iq_RAxis' + s + '.PositionCamStatus) [CMP(iq_RAxis' + s + '.ActualPosition < RAxis' + s + 'MotionParameters.Position - 1.0) ,CMP(iq_RAxis' + s + '.ActualPosition > RAxis' + s + 'MotionParameters.Position + 1.0) ] ,XIO(iq_ZAxis' + s + '.PositionCamStatus) [CMP(iq_ZAxis' + s + '.ActualPosition < ZAxis' + s + 'MotionParameters.Position - 0.2) ,CMP(iq_ZAxis' + s + '.ActualPosition > ZAxis' + s + 'MotionParameters.Position + 0.2) ] ] ,XIC(Alarm[' + n + '].Active) XIO(FaultReset) ][OTE(Alarm[' + n + '].Active) ,ONS(AlarmONS.' + n + ') CONCAT(g_L2StationList[StaNum],AlarmList[' + n + '],Alarm[' + n + '].Message) ];');
  const i = rs.findIndex((r) => rungText(r).startsWith('XIC(Status.State[100])XIC(' + T + 'Upstream' + P + 'Attempt)'));
  must(i > 0, 'alarm 19 rung');
  rs.splice(i, 0, prof('Upstream', 25), prof('Downstream', 26));
  return rs;
});

// tags
{
  for (const n of ['InitializedA', 'InitializedB', 'HMI_Toggle', 'RotaryLimLow', 'TestStationMode', 'SlowMode']) { const t = tagXml(p, n) || fail('tag ' + n); p = p.replace(t + (p.includes(t + '\r\n') ? '\r\n' : '\n'), ''); must(!tagXml(p, n), n + ' removed'); }
  const stampInit = tagXml(stampS10, 'Initialized') || fail('stamp Initialized');
  const add = [stampInit,
    dintCommentTag('Debug', [['0', 'Test Station Mode Toggle'], ['1', 'Slow Mode Toggle']]),
    realTag('CamLockPosition', 0, { desc: 'Cam Lock Position mm' }),
    realTag('RotaryProfileOffset', 0, { desc: 'Rotary Profile Offset deg' }),
    realTag('ZProfileOffset', 0, { desc: 'Z Profile Offset mm' }),
    dintTag('ZCamLength', 8, { desc: 'Z Cam Points' }),
    copyTag(p, 'XAxis_MAS_All', 'XAxis_MAS_Fault')];
  p = insertBefore(p, '</Tags>', add.join('\n') + '\n', S10 + ' </Tags>');
  p = replaceTagIn(p, 'Alarm', alarmArrayTag('Alarm', 'L2S10 Tube Coil: ', ALARMS, 27));
  p = replaceTagIn(p, 'AlarmList', stringArrayTag('AlarmList', ALARMS, 27));
  // Status state comments: 115 / 118 go, 121 named
  const st = tagXml(p, 'Status') || fail('Status');
  let st2 = st;
  for (const n of [115, 118]) { const m = new RegExp('<Comment Operand="\\.STATE\\[' + n + '\\]">\\s*<!\\[CDATA\\[[^\\]]*\\]\\]>\\s*</Comment>\\r?\\n?').exec(st2) || fail('state comment ' + n); st2 = st2.replace(m[0], ''); }
  st2 = rep1(st2, '<Comment Operand=".STATE[124]">', '<Comment Operand=".STATE[121]">\n<![CDATA[Heads Back Onto The Profile]]>\n</Comment>\n<Comment Operand=".STATE[124]">', 'state 124 comment');
  p = p.replace(st, st2);
  p = p.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');   // the export and the stamp are CRLF throughout
}
{
  for (const bad of ['InitializedA', 'InitializedB', 'HRTEST', 'TestStationMode', 'SlowMode', 'RotaryLimLow', 'HMI_Toggle', 'State[115]', 'State[118]', 'STATE[115]', 'STATE[118]']) must(countOf(p, bad) === 0, bad + ' still present');
  must(countOf(p, 'CamLockPosition') >= 12 && countOf(p, 'XIC(Status.State[121])') === 13 && countOf(p, 'OTL(CoilStarted') === 2 && countOf(p, 'OTU(CoilStarted') === 2, 'recovery rungs in place');
  must(countOf(p, 'Debug.0') === 5 && countOf(p, 'Debug.1') === 4 && countOf(p, 'XAxis_MAS_Fault') === 2 && countOf(p, 'ZCamLength') === 10, 'Debug / MAS_Fault / ZCamLength references');
  for (const rn of ['R02_StateTransitions', 'R03_StateLogic']) for (const r of rungList(getRoutine(p, rn))) { const t = rungText(r); must(!/XIC\(Status\.State\[1[0-9][0-9]\]\)[^;]*MOVE\(\d+,Control\.StateReg\)[^;]*MOVE\(\d+,Control\.StateReg\)/.test(t), 'two destinations on one rung'); }
  log.push(S10 + ': ' + rungList(p).length + ' rungs, ' + countOf(p, '<Tag Name=') + ' tags; R02 ' + rungList(getRoutine(p, 'R02_StateTransitions')).length + ' / R03 ' + rungList(getRoutine(p, 'R03_StateLogic')).length + ' / R20 ' + rungList(getRoutine(p, 'R20_Alarms')).length + '; alarms 27');
}

// ═══ 2. L2_S14_ClearTubeCoiler = the new L2_S10 by the name map, its own values carried ═══
let q;
{
  q = p.replace('<Program Name="' + S10 + '"', '<Program Name="' + S14 + '"');
  must(countOf(q, 'L2S10 Tube Coil: ') === 84, 'L2S10 alarm prefix count: ' + countOf(q, 'L2S10 Tube Coil: '));   // (27 alarms + 10 servo alarms + 5 servo fault message strings) x (L5K + decorated)
  q = q.split('L2S10 Tube Coil: ').join('L2S14 Tube Coil: ');
  const r0 = (b) => rungText(rungList(getRoutine(b, 'R01_Inputs'))[0]);
  must(r0(q).startsWith('[MOVE(10,StaNum) MOVE(8,StaNumPreUpstream) MOVE(9,StaNumPreDownstream)') && r0(stampS14).startsWith('[MOVE(14,StaNum) MOVE(13,StaNumPreUpstream) MOVE(12,StaNumPreDownstream)'), 'station number rungs');
  q = q.replace(r0(q), () => r0(stampS14));
  must(countOf(q, 'MOVE(101,\\L2_Tracking') === 2, 'FailureType 101 twice');
  q = q.split('MOVE(101,\\L2_Tracking').join('MOVE(141,\\L2_Tracking');
  const sig = (t) => ((/ DataType="[^"]*"(?: Dimensions="[^"]*")?/.exec(t) || [''])[0]) + ((/ Usage="[^"]*"/.exec(t) || [''])[0]);
  const dataOf = (t) => (/<Data Format="L5K">[\s\S]*<\/Data>/.exec(t) || [null])[0];
  let carried = 0, fresh = [];
  for (const n of [...q.matchAll(/<Tag Name="([^"]+)"/g)].map((m) => m[1])) {
    if (['Alarm', 'AlarmList', 'Status'].includes(n)) continue;
    const o = tagXml(stampS14, n); if (!o) { fresh.push(n); continue; }
    const g = tagXml(q, n);
    if (sig(o) !== sig(g)) { fresh.push(n + '(type)'); continue; }
    const od = dataOf(o), gd = dataOf(g);
    if (!od || !gd || od === gd) continue;
    q = q.replace(g, () => g.replace(gd, () => od)); carried++;
  }
  must(!/L2S10|L2_S10|Blue/.test(q), S14 + ' carries no L2S10 name');
  log.push(S14 + ': the new L2_S10 by the name map; ' + carried + ' tag values carried from the 0.25 stamp; new tags ' + fresh.join(', '));
  // proof: same program once names and values are normalized
  const norm = (s) => s.replace(/<Program Name="L2_S1[04]_\w+"/, '<Program Name="#"').split('L2S10 Tube Coil: ').join('#').split('L2S14 Tube Coil: ').join('#')
    .replace(/\[MOVE\(\d+,StaNum\) MOVE\(\d+,StaNumPreUpstream\) MOVE\(\d+,StaNumPreDownstream\) ,MOVE\(\\L2_Tracking\.p_Data\.Station\[StaNum\]\.NestNumA,NestNumCurrentUpstream\) MOVE\(\\L2_Tracking\.p_Data\.Station\[\d+\]/, '#').replace(/MOVE\(\\L2_Tracking\.p_Data\.Station\[\d+\]\.NestNumB,NestNumIncomingDownstream\)/, '#')
    .split('MOVE(101,\\L2_Tracking').join('#').split('MOVE(141,\\L2_Tracking').join('#')
    .replace(/<Data Format="L5K">[\s\S]*?<\/Data>\s*<Data Format="Decorated">[\s\S]*?<\/Data>/g, '<Data/>');
  const a = norm(p), b = norm(q);
  if (a !== b) { let i = 0; while (a[i] === b[i]) i++; fail(S14 + ' differs from the new L2_S10 beyond names and values at offset ' + i + ':\n  S10: ' + a.slice(i - 80, i + 80) + '\n  S14: ' + b.slice(i - 80, i + 80)); }
  log.push(S14 + ' identical to the new L2_S10 except the name, the alarm prefix, StaNum / StaNumPre, FailureType 141 and the tag values');
}

// ═══ 3. into the project; everything else as stamped ═══════════════════════
{
  x = x.replace(stampS10, () => p);
  x = x.replace(stampS14, () => q);
  fs.mkdirSync(PROGDIR, { recursive: true });
  fs.writeFileSync(path.join(PROGDIR, S10 + '.xml'), p);
  fs.writeFileSync(path.join(PROGDIR, S14 + '.xml'), q);
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (n !== S10 && n !== S14) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the two programs changed');
  log.push('untouched: ' + (names.length - 2) + ' programs, every module and every controller tag byte-identical to the 0.25 stamp');
}

// ═══ 4. write + gates ══════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, S10 + '.xml'), path.join(PROGDIR, S14 + '.xml')]);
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
must(lint.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources untouched'); process.exit(0); }

// ═══ 5. the returned export stamped; cover note sources (returnIntake delivers and generates the document) ═══
{
  const stampRet = H_ + '/' + M + '_v0.25_returned_L2_S10_' + ISO + '.L5X';
  if (!fs.existsSync(stampRet)) fs.copyFileSync(RET, stampRet);
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>L2_S10_BlueTubeCoiler</b> returned (Jason, Dec 11: StepMethod Z profile, RAxis{Side}Coil, 5 s fault times, test bits) taken in, plus the <b>coil recovery</b> he asked for: a held tube is never released by initialization. CoilStarted{Side} is a latch (set at 13 once the spike gripper has closed, cleared at 43 or when it opens) and holds Work{Side}; from state 2 the station re-enters by situation &ndash; nothing held &rarr; 100, tube held and Z still at pick &rarr; 13, coil finished at place &rarr; 34, otherwise &rarr; <b>121</b> heads back onto the cam profile for where X stands (computed MAM at manual speed, R within 1.0 deg / Z within 0.2 mm) &rarr; 25 &rarr; 28, which locks only a head not already cammed at <code>CamLockPosition</code> = X &minus; place. Any fault stops the X move at the decel entered for it (MAS Move in 127); a safety stop is category 0, nothing commanded; entering manual releases the auto cams; 100 fails a nest attempted without a coil placed (101). Alarms 25 / 26 Waiting For Heads To Profile; TestStationMode / SlowMode are <code>Debug.0 / .1</code> (0); HRTEST, HMI_Toggle, RotaryLimLow, InitializedA / B and states 115 / 118 go; the ZCam MCCP point count follows the selected method. <b>L2_S14_ClearTubeCoiler</b> = the same program on its own devices and values. Recovery document: <i>1163_L2S10_CoilRecovery.docx</i>.</td><td>Jason, Dec 11: review the export, then recover a coil in progress instead of dropping it; X stops at the HMI decel; option 1 (computed resync).</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  const s10 = meta[S10] || fail('meta ' + S10), s14 = meta[S14] || fail('meta ' + S14);
  const recov = 'Recovery (0.26): CoilStarted{Side} latched at 13, cleared at 43 or on the spike gripper opened bit, holds Work{Side}; from state 2 nothing held &rarr; 100, tube held with Z at pick &rarr; 13, coil finished at place (X at place, R at the coil end) &rarr; 34, otherwise &rarr; 121 heads to the profile position for where X stands (R = home + RotaryCoilTravel &times; (CoilTravel &minus; m) / CoilTravel, Z = coil start + the Z profile at m, m = X &minus; place; manual speed; R 1.0 deg / Z 0.2 mm) &rarr; 25 &rarr; 28 lock at CamLockPosition = m. A fault stops the X move at its own decel; manual releases the auto cams; 100 fails a nest attempted without a coil placed (';
  s10.notes = s10.notes.replace(/Failure 101 on a tube released by a restart \(CoilStartedLeft \/ Downstream\)\./, 'Failure 101 on a nest attempted without a coil placed (initialization).')
    .replace('locked to the X command position with MAPC (Once, Immediate, Bi-Directional)', 'locked to the X command position with MAPC (Once, Immediate, Reverse Only, lock position = X &minus; place)')
    .replace(/Fault times 3 s per move/, 'Fault times 5 s per move') + ' ' + recov + '101). Z profile: StepMethod (eight points, Jason) / OriginalMethod / SingleHeight selected by program tag; Debug.0 = test station mode (no indexer or nest sensor wait), Debug.1 = slow mode (no servo timeouts), both 0.';
  s10.extra = { ...(s10.extra || {}), Form: 'Jason&rsquo;s Dec 11 export of the program + S05_ServoPNP resume branches + S04 HoldingPart latch form (0.26 recovery)', Ask: ((s10.extra || {}).Ask ? (s10.extra.Ask + ', ') : '') + '111&ndash;118' };
  s14.notes = s14.notes.replace('Failure 141 on a tube released by a restart.', 'Failure 141 on a nest attempted without a coil placed (initialization).') + ' ' + recov + '141). Same program as L2S10 0.26 on the S14 devices and values.';
  s14.extra = { ...(s14.extra || {}), Form: 'L2_S10_BlueTubeCoiler 0.26 by the name map (scripts/build1163_v026.cjs)', Ask: ((s14.extra || {}).Ask ? (s14.extra.Ask + ', ') : '') + '111&ndash;118' };
  fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  if (!bk.includes('<tr><td>111</td>')) {
    must(/<tr><td>110<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk), 'ask 110 is the last row');
    bk = bk.replace(/(<tr><td>110<\/td>[\s\S]*?<\/tr>)\n<\/table>/, (m, p1) => p1 + '\n' + [
      row(111, 'L2S10 / L2S14 recovery by computed resync (option 1, Dec 11): state 121 moves each un-cammed working head to the profile position for where X stands and 28 locks it there (<code>CamLockPosition</code> = X &minus; place). The cam is incremental from the lock point, so the head must stand on the profile before it locks; a head still cammed (X drive fault) is left alone.', 'Jason &ndash; answered'),
      row(112, 'On-profile tolerance before the re-lock: R 1.0 deg, Z 0.2 mm, literals in the 121 &rarr; 25 compares (two <code>CMP</code> compares against the commanded position).', 'Jason &ndash; answered: hardcoded'),
      row(113, 'Entering manual mid-coil releases the auto cams (MAS Position Cam on the 34 release rung, state 1 and not CamJog); the manual cam jog form of 0.7.6 is unchanged.', 'Jason &ndash; answered: yes'),
      row(114, 'TestStationMode and SlowMode are <code>Debug.0</code> / <code>Debug.1</code> (DINT, operand comments, delivered 0) as L2_S01; the HRTEST bypasses (SS, manual X moves with a cam jog on) are gone.', 'Jason &ndash; answered'),
      row(115, 'StepMethod / OriginalMethod / SingleHeight stay program tags, StepMethod 1. The ZCam MCCP point count now follows the selection (<code>ZCamLength</code> 8 / 2); at 8 the two-point profiles compiled stale points.', 'Jason &ndash; answered'),
      row(116, 'After an X drive fault the X command position re-reads the actual on enable; the heads stay cammed to the command and the 31 move resumes from there. Accepted as is.', 'Jason &ndash; answered: accept'),
      row(117, 'InitializedB and the 115 / 118 / 121 held path of the export are replaced by the situation re-entries (13 / 34 / 121); one <code>Initialized</code> (nothing held, everything home).', 'Jason &ndash; answered: yes'),
      row(118, 'A fault stops an X move with MAS Move at <code>XAxisMotionParameters.Decel</code> (the decel entered for that move, Decel[1] for the coil move); a safety stop is category 0 and commands nothing. Say if the stop should use Decel[0] instead.', 'Jason'),
    ].join('\n') + '\n</table>');
    fs.writeFileSync(backF, bk);
  }
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('## L2S10 / L2S14 coil recovery (0.26')) {
    nc = nc.trimEnd() + '\n\n## L2S10 / L2S14 coil recovery (0.26, Jason 2026-12-11)\n| Item | Name |\n|---|---|\n' +
      '| Base | Jason\'s Dec 11 program export of L2_S10_BlueTubeCoiler (_history/1163_Haemonetics_v0.25_returned_L2_S10_' + ISO + '.L5X); L2_S14 = the same by the name map |\n' +
      '| Tube held | `CoilStarted{Side}` OTL at 13 (Work), OTU at 43 or `SpikeGripper{Side}Opened`; `Work{Side}` holds while set; spike gripper closed while set and not 43 |\n' +
      '| Re-entry from 2 | nothing held -> 100; held and `ZAxis{Side}Pick.InPos` on a held side -> 13; held, `XAxisPlace.InPos`, held sides `RAxis{Side}Coil.InPos` and not at pick -> 34; otherwise -> 121 |\n' +
      '| 121 | `CamLockPosition` = X - place (CoilTravel at `XAxisCoilStart.InPos`, clamped 0..CoilTravel); `RotaryProfileOffset` = RotaryCoilTravel x (CoilTravel - m) / CoilTravel; `ZProfileOffset` = linear inside the ZCam segment at m (`ZCamLength` points); un-cammed working heads MAM to home / coil start + offset at ManualSpeed; -> 25 on MAM.PC and R 1.0 deg / Z 0.2 mm |\n' +
      '| 28 | MAPC per axis only with `PositionCamStatus` off, CamLockPosition instead of CoilTravel; manual cam jog unchanged (CoilTravel) |\n' +
      '| Stops | 127 and `XAxis_MAM.IP` -> `MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,XAxisMotionParameters.Decel,...)`; safety stop: nothing commanded; state 1 and not CamJog -> MAS Position Cam (34 rung) |\n' +
      '| Tracking | 100 (ONS) fails a nest with Attempt and no Success: Failure, FailureType 101 / 141; alarms 19 / 20 Coil Interrupted on the same test |\n' +
      '| Alarms | 25 Waiting For Heads Upstream To Profile, 26 Downstream (121, 5 s); Alarm / AlarmList [27] |\n' +
      '| Debug | `Debug.0` Test Station Mode Toggle (7 without the indexer wait, 28 / 109 without the nest sensors, nest retract alarms off), `Debug.1` Slow Mode Toggle (coil move, rotary home, X return alarms off); delivered 0 |\n' +
      '| Gone | InitializedA / B (one `Initialized`), states 115 / 118, HRTEST, HMI_Toggle, RotaryLimLow, TestStationMode, SlowMode |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | L2_S10 export taken in + coil recovery, rolled to L2_S14, recovery document; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', meta (S10, S14), asks 111-118, NAMES_CONTRACT section, cost_ledger; returned export stamped');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.25');
