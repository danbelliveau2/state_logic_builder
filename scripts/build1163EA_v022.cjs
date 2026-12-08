'use strict';
// build1163EA_v022 — 1163 v0.22: L2_S01_TubeFeedUpstream empty-station priming (Jon, 2026-12-07 / 08).
// Spec: generated/1163/TUBE_FEED_PRIME_PROPOSAL.md. Base: the v0.21.1 stamp (the 0.21 return). Upstream only; Downstream and S02 untouched.
//   node scripts/build1163EA_v022.cjs [--dry] [--version 0.22] [--verbose]
//
// What changes, by rung, on the stamped program (no regeneration):
//   R01  StagingAVisible / StagingBVisible (selector away + inserter extended); the staging debounces no longer drive q_TubeXLoaded;
//        DriveEmpty (both micrometers under 0.5 mm), StationEmpty; Initialized accepts the parked empty posture.
//   R02  4 -> 7 one more tube after the spool runs out (LastTube); 4 -> 37 empty and parked; 4 -> 43 empty with the selector at A;
//        37 new (wait for tube A, gripped) -> 43; 49 -> 52 with the tube in the drive, else -> 55 jog with the gripper closed -> 58 -> 52 -> 61;
//        init 100 -> 103 (retract inserter) -> 106 (selector to B) -> 109 (extend inserter, grippers open) -> 124 when empty, 100 -> 124 otherwise.
//   R03  q_TubeALoaded / q_TubeBLoaded are latches (seen while visible; cleared gone-while-visible with the gripper open, or fed through at 40);
//        ReleasedA / ReleasedB (opened at 52, cleared with the latch); LastTube (7 with the spool empty, cleared at 46); q_ActiveTubeB also set
//        at 106 and at 46 with nothing loaded; grippers close on the latch and open on release; inserter 37 / 49 / 109 out, 43 / 103 in;
//        selector follows the active tube at 46 and 106.
//   R20  the operator-load warning moves from 46 to 37.
//   L2_S01_DereelerUpstream: the spool-empty clear no longer needs the other side active.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, cdataOf, rungList, rungText, newRung, programBody, getRoutine, putRungs, tagXml, insertBefore, countOf, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const M = '1163_Haemonetics', JOB = '1163', SHORT = 'Dec 8';
const VERSION = (() => { const i = process.argv.indexOf('--version'); return i >= 0 ? process.argv[i + 1] : '0.22'; })();
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.21\.1_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.21.1 stamp'); })();
const UP = 'L2_S01_TubeFeedUpstream', DER = 'L2_S01_DereelerUpstream';
const log = [];

const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const commentOf = (r) => cdataOf((/<Comment>([\s\S]*?)<\/Comment>/.exec(r) || [])[1]);
const findOne = (rungs, text, what) => { const i = rungs.findIndex((r) => rungText(r) === text); must(i >= 0 && rungs.findIndex((r, j) => j > i && rungText(r) === text) < 0, 'rung once: ' + what); return i; };
// swap: replace the one rung whose text is `from` with a rung of `to`; comment kept unless given
const swap = (rungs, from, to, comment, what) => { const i = findOne(rungs, from, what); rungs[i] = newRung(comment === undefined ? commentOf(rungs[i]) : comment, to); return rungs; };
const after = (rungs, text, add, what) => { const i = findOne(rungs, text, what); rungs.splice(i + 1, 0, ...add); return rungs; };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); replaceProgram(prog, b); };
const addTag = (prog, beforeName, xml) => { let b = programBody(x, prog) || fail(prog); const marker = '<Tag Name="' + beforeName + '"'; must(countOf(b, marker) === 1, 'tag anchor once: ' + beforeName); b = insertBefore(b, marker, xml + '\n', beforeName); replaceProgram(prog, b); };
const addStateComment = (prog, n, text, beforeN) => {
  let b = programBody(x, prog) || fail(prog);
  const marker = '<Comment Operand=".STATE[' + beforeN + ']">';
  must(countOf(b, marker) === 1 && !b.includes('<Comment Operand=".STATE[' + n + ']">'), 'state comment ' + n);
  b = insertBefore(b, marker, '<Comment Operand=".STATE[' + n + ']">\n<![CDATA[' + text + ']]>\n</Comment>\n', 'state ' + beforeN);
  replaceProgram(prog, b);
};

// ═══ 0. the base is what we think it is ═════════════════════════════════════
{
  const up = programBody(x, UP) || fail(UP);
  must(countOf(up, 'OTL(') === 3 && countOf(up, 'OTU(') === 3, UP + ' carries the three 0.21.1 latches (PrimeCycle, q_ActiveTubeB, q_TubeReady)');
  must(rungList(getRoutine(up, 'R02_StateTransitions')).length === 28 && rungList(getRoutine(up, 'R03_StateLogic')).length === 21 && rungList(getRoutine(up, 'R01_Inputs')).length === 37, UP + ' rung counts as stamped');
  must((up.match(/<Tag Name=/g) || []).length === 167, UP + ' 167 tags as stamped');
  for (const n of ['StagingAVisible', 'DriveEmpty', 'StationEmpty', 'ReleasedA', 'LastTube', 'TubeALoadedOn']) must(!tagXml(up, n), n + ' not yet declared');
}

// ═══ 1. tags ════════════════════════════════════════════════════════════════
addTag(UP, 'DryRun', H.boolTag('DriveEmpty', { desc: 'No Tube At The Micrometers' }));
addTag(UP, 'LengthError', H.boolTag('LastTube', { desc: 'Last Tube From This Spool' }));
addTag(UP, 'RestartState', H.boolTag('ReleasedA', { desc: 'Tube A Released Into Drive' }) + '\n' + H.boolTag('ReleasedB', { desc: 'Tube B Released Into Drive' }));
addTag(UP, 'StagingEmpty', H.boolTag('StagingAVisible', { desc: 'Staging A Sensor Can See' }) + '\n' + H.boolTag('StagingBVisible', { desc: 'Staging B Sensor Can See' }));
addTag(UP, 'Status', H.boolTag('StationEmpty', { desc: 'No Tube Anywhere In Station' }));
addTag(UP, 'TubeBGripperClosed', H.boolTag('TubeALoadedOff') + '\n' + H.boolTag('TubeALoadedOn'));
addTag(UP, 'TubeInDrive', H.boolTag('TubeBLoadedOff') + '\n' + H.boolTag('TubeBLoadedOn'));
addStateComment(UP, 37, 'Wait For Operator To Load Tube A', 40);
addStateComment(UP, 103, 'Initialization Retract Inserter', 124);
addStateComment(UP, 106, 'Initialization Selector To Tube B', 124);
addStateComment(UP, 109, 'Initialization Extend Inserter', 124);
log.push('tags: DriveEmpty, StationEmpty, StagingAVisible, StagingBVisible, ReleasedA, ReleasedB, LastTube; state comments 37, 103, 106, 109');

// ═══ 2. R01_Inputs ══════════════════════════════════════════════════════════
editRoutine(UP, 'R01_Inputs', (r) => {
  after(r, 'XIC(i_InserterRetracted)XIC(q_RetractInserter)XIO(q_ExtendInserter)OTE(InserterRetracted);', [
    newRung('Staging A is in view of its sensor with the selector at B and the inserter extended; B the mirror', 'XIC(SelectorExtended)XIC(InserterExtended)OTE(StagingAVisible);'),
    newRung('', 'XIC(SelectorRetracted)XIC(InserterExtended)OTE(StagingBVisible);'),
  ], 'inserter retracted');
  swap(r, 'AOI_Debounce(TubeALoadedDebounce,i_TubeALoaded,100,100)XIC(TubeALoadedDebounce.On)OTE(q_TubeALoaded);', 'AOI_Debounce(TubeALoadedDebounce,i_TubeALoaded,100,100)[XIC(TubeALoadedDebounce.On) OTE(TubeALoadedOn) ,XIC(TubeALoadedDebounce.Off) OTE(TubeALoadedOff) ];', undefined, 'debounce A');
  swap(r, 'AOI_Debounce(TubeBLoadedDebounce,i_TubeBLoaded,100,100)XIC(TubeBLoadedDebounce.On)OTE(q_TubeBLoaded);', 'AOI_Debounce(TubeBLoadedDebounce,i_TubeBLoaded,100,100)[XIC(TubeBLoadedDebounce.On) OTE(TubeBLoadedOn) ,XIC(TubeBLoadedDebounce.Off) OTE(TubeBLoadedOff) ];', undefined, 'debounce B');
  after(r, 'DIV(i_MicrometerX,MicrometerCountsPerMm,DiameterX)DIV(i_MicrometerY,MicrometerCountsPerMm,DiameterY)SUB(DiameterX,DiameterY,OvalityXY)SUB(DiameterY,DiameterX,OvalityYX);', [
    newRung('Drive empty: both micrometers read under 0.5 mm', 'LT(DiameterX,0.5)LT(DiameterY,0.5)OTE(DriveEmpty);'),
    newRung('Station empty: nothing in the drive and no tube loaded on either side', 'XIC(DriveEmpty)XIO(TubeInDrive)XIO(q_TubeALoaded)XIO(q_TubeBLoaded)OTE(StationEmpty);'),
  ], 'micrometers');
  swap(r, 'XIC(CutterRetracted)XIC(iq_FeedAxis.ServoActionStatus)OTE(Initialized);',
    'XIC(CutterRetracted)XIC(iq_FeedAxis.ServoActionStatus)[XIO(StationEmpty) ,XIC(StationEmpty) XIC(InserterExtended) XIC(SelectorExtended) XIC(TubeAGripperOpened) XIC(TubeBGripperOpened) ]OTE(Initialized);',
    'Initialized with a tube somewhere, or empty and parked at B with the inserter extended and both grippers open', 'initialized');
  return r;
});

// ═══ 3. R02_StateTransitions ════════════════════════════════════════════════
editRoutine(UP, 'R02_StateTransitions', (r) => {
  swap(r, '[[XIC(Status.State[2]) ,XIC(CycleStopped) ] XIC(Initialized) ,[XIC(Status.State[4]) ,XIC(Status.State[25]) ,XIC(Status.State[124]) ] XIO(CycleRunning) ]MOVE(3,Control.StateReg);',
    '[[XIC(Status.State[2]) ,XIC(CycleStopped) ] XIC(Initialized) ,[XIC(Status.State[4]) ,XIC(Status.State[25]) ,XIC(Status.State[37]) ,XIC(Status.State[124]) ] XIO(CycleRunning) ]MOVE(3,Control.StateReg);', undefined, 'state 3');
  swap(r, 'XIC(Status.State[4])XIC(StagingEmpty)XIC(SelectorAtActiveTube)XIC(TubeInDrive)XIO(ActiveSpoolEmpty)XIO(PayoutRunning)XIC(SS_OK)MOVE(7,Control.StateReg);',
    'XIC(Status.State[4])XIC(StagingEmpty)XIC(SelectorAtActiveTube)XIC(TubeInDrive)[XIO(ActiveSpoolEmpty) ,XIO(LastTube) ]XIO(PayoutRunning)XIC(SS_OK)MOVE(7,Control.StateReg);',
    'State 7: Selector at the active tube and tube in the drive, reset the payout encoder; one more tube after the spool runs out', 'state 7');
  after(r, 'XIC(Status.State[22])XIC(CutterRetracted)XIC(SS_OK)MOVE(25,Control.StateReg);', [
    newRung('State 37: Station empty and parked at B, wait for the operator to load tube A', '[XIC(Status.State[4]) XIC(StationEmpty) ,XIC(Status.State[46]) XIO(q_TubeALoaded) XIO(q_TubeBLoaded) ]XIC(SelectorExtended)XIC(SS_OK)MOVE(37,Control.StateReg);'),
  ], 'state 25');
  swap(r, 'XIC(Status.State[4])XIC(StagingEmpty)[XIO(TubeInDrive) ,XIC(ActiveSpoolEmpty) ]XIO(PayoutRunning)XIC(SS_OK)MOVE(40,Control.StateReg);',
    'XIC(Status.State[4])XIC(StagingEmpty)XIO(StationEmpty)[XIO(TubeInDrive) ,XIC(ActiveSpoolEmpty) XIC(LastTube) ]XIO(PayoutRunning)XIC(SS_OK)MOVE(40,Control.StateReg);',
    'State 40: No tube in the drive or the last tube is cut, back out and change over', 'state 40');
  swap(r, 'XIC(Status.State[40])XIO(TubeInDrive)XIC(FeedAxis_MAM.PC)XIC(SS_OK)MOVE(43,Control.StateReg);',
    '[XIC(Status.State[40]) XIO(TubeInDrive) XIC(FeedAxis_MAM.PC) ,XIC(Status.State[37]) XIC(InserterExtended) XIC(q_TubeALoaded) XIC(TubeAGripperClosed) ,XIC(Status.State[4]) XIC(StationEmpty) XIC(SelectorRetracted) ]XIC(SS_OK)MOVE(43,Control.StateReg);',
    'State 43: Retract inserter once the tube is clear of the drive, with tube A loaded and gripped, or empty with the selector at A', 'state 43');
  swap(r, 'XIC(Status.State[49])XIC(InserterExtended)XIC(SS_OK)MOVE(52,Control.StateReg);',
    '[XIC(Status.State[49]) XIC(InserterExtended) XIC(TubeInDrive) ,XIC(Status.State[58]) XIO(FeedAxisAuto_MAJ.IP) ]XIC(SS_OK)MOVE(52,Control.StateReg);',
    'State 52: Open the active gripper once the tube is in the drive', 'state 52');
  swap(r, 'XIC(Status.State[52])XIC(ActiveGripperOpened)XIC(SS_OK)MOVE(55,Control.StateReg);',
    'XIC(Status.State[49])XIC(InserterExtended)XIO(TubeInDrive)XIC(SS_OK)MOVE(55,Control.StateReg);',
    'State 55: Jog until TubeInDrive turns on, gripper closed', 'state 55');
  swap(r, 'XIC(Status.State[58])XIO(FeedAxisAuto_MAJ.IP)XIC(SS_OK)MOVE(61,Control.StateReg)OTL(PrimeCycle);',
    'XIC(Status.State[52])XIC(ActiveGripperOpened)XIC(SS_OK)MOVE(61,Control.StateReg)OTL(PrimeCycle);',
    'State 61: Prime feed past the cutter once the gripper is open', 'state 61');
  const i124 = findOne(r, 'XIC(Status.State[100])XIC(CutterRetracted)XIC(iq_FeedAxis.ServoActionStatus)MOVE(124,Control.StateReg);', 'state 124');
  r.splice(i124, 1,
    newRung('State 103: Station empty with the selector at A, retract the inserter', 'XIC(Status.State[100])XIC(CutterRetracted)XIC(iq_FeedAxis.ServoActionStatus)XIC(StationEmpty)XIC(SelectorRetracted)MOVE(103,Control.StateReg);'),
    newRung('State 106: Selector to tube B', 'XIC(Status.State[103])XIC(InserterRetracted)MOVE(106,Control.StateReg);'),
    newRung('State 109: Station empty at B, extend the inserter with the grippers open', '[XIC(Status.State[100]) XIC(CutterRetracted) XIC(iq_FeedAxis.ServoActionStatus) XIC(StationEmpty) XIC(SelectorExtended) ,XIC(Status.State[106]) XIC(SelectorExtended) ]MOVE(109,Control.StateReg);'),
    newRung('State 124: Initialization complete', '[XIC(Status.State[100]) XIC(CutterRetracted) XIC(iq_FeedAxis.ServoActionStatus) XIO(StationEmpty) ,XIC(Status.State[109]) XIC(InserterExtended) XIC(TubeAGripperOpened) XIC(TubeBGripperOpened) ]MOVE(124,Control.StateReg);'));
  return r;
});

// ═══ 4. R03_StateLogic ══════════════════════════════════════════════════════
editRoutine(UP, 'R03_StateLogic', (r) => {
  swap(r, 'XIC(Status.State[46])[XIO(q_ActiveTubeB) [XIC(ActiveSpoolEmpty) ,XIO(q_TubeALoaded) ] XIC(q_TubeBLoaded) OTL(q_ActiveTubeB) ,XIC(q_ActiveTubeB) [XIC(ActiveSpoolEmpty) ,XIO(q_TubeBLoaded) ] XIC(q_TubeALoaded) OTU(q_ActiveTubeB) ];',
    '[[XIC(Status.State[46]) [XIO(q_ActiveTubeB) [XIC(ActiveSpoolEmpty) ,XIO(q_TubeALoaded) ] XIC(q_TubeBLoaded) ,XIO(q_TubeALoaded) XIO(q_TubeBLoaded) ] ,XIC(Status.State[106]) ] OTL(q_ActiveTubeB) ,XIC(Status.State[46]) XIC(q_ActiveTubeB) [XIC(ActiveSpoolEmpty) ,XIO(q_TubeBLoaded) ] XIC(q_TubeALoaded) OTU(q_ActiveTubeB) ];',
    'Active Tube: the other staging position takes over when it holds a tube; B when nothing is loaded', 'active tube');
  after(r, '[[XIC(Status.State[46]) [XIO(q_ActiveTubeB) [XIC(ActiveSpoolEmpty) ,XIO(q_TubeALoaded) ] XIC(q_TubeBLoaded) ,XIO(q_TubeALoaded) XIO(q_TubeBLoaded) ] ,XIC(Status.State[106]) ] OTL(q_ActiveTubeB) ,XIC(Status.State[46]) XIC(q_ActiveTubeB) [XIC(ActiveSpoolEmpty) ,XIO(q_TubeBLoaded) ] XIC(q_TubeALoaded) OTU(q_ActiveTubeB) ];', [
    newRung('Tube A loaded: seen at staging A while in view, held until it is taken away with the gripper open or fed through', '[XIC(StagingAVisible) XIC(TubeALoadedOn) OTL(q_TubeALoaded) ,[XIC(StagingAVisible) XIC(TubeALoadedOff) XIC(TubeAGripperOpened) ,XIC(Status.State[40]) XIO(q_ActiveTubeB) XIC(ReleasedA) ] OTU(q_TubeALoaded) ];'),
    newRung('', '[XIC(StagingBVisible) XIC(TubeBLoadedOn) OTL(q_TubeBLoaded) ,[XIC(StagingBVisible) XIC(TubeBLoadedOff) XIC(TubeBGripperOpened) ,XIC(Status.State[40]) XIC(q_ActiveTubeB) XIC(ReleasedB) ] OTU(q_TubeBLoaded) ];'),
    newRung('Tube released into the drive: its gripper stays open until the tube is gone', '[XIC(Status.State[52]) XIO(q_ActiveTubeB) OTL(ReleasedA) ,XIO(q_TubeALoaded) OTU(ReleasedA) ];'),
    newRung('', '[XIC(Status.State[52]) XIC(q_ActiveTubeB) OTL(ReleasedB) ,XIO(q_TubeBLoaded) OTU(ReleasedB) ];'),
    newRung('Last tube: the feed that starts after the spool ran out is the last one before the changeover', '[XIC(Status.State[7]) XIC(ActiveSpoolEmpty) OTL(LastTube) ,XIC(Status.State[46]) OTU(LastTube) ];'),
  ], 'active tube');
  swap(r, 'XIC(InserterRetracted)[XIC(Status.State[1]) [XIC(HMI_Momentary.3) OTE(OkManExtendSelector) ,XIC(HMI_Momentary.2) OTE(OkManRetractSelector) ] ,XIO(Status.State[1]) XIC(Status.State[46]) [XIC(q_ActiveTubeB) OTE(OkAutoExtendSelector) ,XIO(q_ActiveTubeB) OTE(OkAutoRetractSelector) ] ];',
    'XIC(InserterRetracted)[XIC(Status.State[1]) [XIC(HMI_Momentary.3) OTE(OkManExtendSelector) ,XIC(HMI_Momentary.2) OTE(OkManRetractSelector) ] ,XIO(Status.State[1]) [XIC(Status.State[46]) ,XIC(Status.State[106]) ] [XIC(q_ActiveTubeB) OTE(OkAutoExtendSelector) ,XIO(q_ActiveTubeB) OTE(OkAutoRetractSelector) ] ];', undefined, 'selector ok bits');
  swap(r, '[XIO(Status.State[1]) [XIC(Status.State[49]) ,XIC(q_ExtendInserter) XIO(Status.State[43]) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.4) ,XIC(q_ExtendInserter) XIO(HMI_Momentary.5) ] ]OTE(q_ExtendInserter);',
    '[XIO(Status.State[1]) [XIC(Status.State[37]) ,XIC(Status.State[49]) ,XIC(Status.State[109]) ,XIC(q_ExtendInserter) XIO(Status.State[43]) XIO(Status.State[103]) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.4) ,XIC(q_ExtendInserter) XIO(HMI_Momentary.5) ] ]OTE(q_ExtendInserter);', undefined, 'inserter extend');
  swap(r, '[XIO(Status.State[1]) [XIC(Status.State[43]) ,XIC(q_RetractInserter) XIO(Status.State[49]) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.5) ,XIC(q_RetractInserter) XIO(HMI_Momentary.4) ] ]OTE(q_RetractInserter);',
    '[XIO(Status.State[1]) [XIC(Status.State[43]) ,XIC(Status.State[103]) ,XIC(q_RetractInserter) XIO(Status.State[37]) XIO(Status.State[49]) XIO(Status.State[109]) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.5) ,XIC(q_RetractInserter) XIO(HMI_Momentary.4) ] ]OTE(q_RetractInserter);', undefined, 'inserter retract');
  swap(r, '[XIO(Status.State[1]) XIC(q_TubeALoaded) [XIC(q_ActiveTubeB) ,XIO(InserterExtended) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.6) ,XIC(q_CloseTubeAGripper) XIO(HMI_Momentary.7) ] ]OTE(q_CloseTubeAGripper);',
    '[XIO(Status.State[1]) XIC(q_TubeALoaded) XIO(ReleasedA) ,XIC(Status.State[1]) [XIC(HMI_Momentary.6) ,XIC(q_CloseTubeAGripper) XIO(HMI_Momentary.7) ] ]OTE(q_CloseTubeAGripper);',
    'Tube A Gripper Control: closed on a loaded tube until it is released into the drive', 'gripper A close');
  swap(r, '[XIO(Status.State[1]) [XIO(q_TubeALoaded) ,XIO(q_ActiveTubeB) XIC(InserterExtended) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.7) ,XIC(q_OpenTubeAGripper) XIO(HMI_Momentary.6) ] ]OTE(q_OpenTubeAGripper);',
    '[XIO(Status.State[1]) [XIO(q_TubeALoaded) ,XIC(ReleasedA) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.7) ,XIC(q_OpenTubeAGripper) XIO(HMI_Momentary.6) ] ]OTE(q_OpenTubeAGripper);', undefined, 'gripper A open');
  swap(r, '[XIO(Status.State[1]) XIC(q_TubeBLoaded) [XIO(q_ActiveTubeB) ,XIO(InserterExtended) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.8) ,XIC(q_CloseTubeBGripper) XIO(HMI_Momentary.9) ] ]OTE(q_CloseTubeBGripper);',
    '[XIO(Status.State[1]) XIC(q_TubeBLoaded) XIO(ReleasedB) ,XIC(Status.State[1]) [XIC(HMI_Momentary.8) ,XIC(q_CloseTubeBGripper) XIO(HMI_Momentary.9) ] ]OTE(q_CloseTubeBGripper);', undefined, 'gripper B close');
  swap(r, '[XIO(Status.State[1]) [XIO(q_TubeBLoaded) ,XIC(q_ActiveTubeB) XIC(InserterExtended) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.9) ,XIC(q_OpenTubeBGripper) XIO(HMI_Momentary.8) ] ]OTE(q_OpenTubeBGripper);',
    '[XIO(Status.State[1]) [XIO(q_TubeBLoaded) ,XIC(ReleasedB) ] ,XIC(Status.State[1]) [XIC(HMI_Momentary.9) ,XIC(q_OpenTubeBGripper) XIO(HMI_Momentary.8) ] ]OTE(q_OpenTubeBGripper);', undefined, 'gripper B open');
  return r;
});

// ═══ 5. R20_Alarms ══════════════════════════════════════════════════════════
editRoutine(UP, 'R20_Alarms', (r) => {
  swap(r, 'XIC(Status.State[46])MOVE(10000,Control.FaultTime)XIC(Status.TimeoutFlt)XIO(q_TubeALoaded)XIO(q_TubeBLoaded)[OTE(Alarm[0].Active) ,ONS(ONS.6) MOVE(1,Alarm[0].Severity) CONCAT(g_L2StationList[StaNum],AlarmList[0],Alarm[0].Message) ];',
    'XIC(Status.State[37])MOVE(10000,Control.FaultTime)XIC(Status.TimeoutFlt)[OTE(Alarm[0].Active) ,ONS(ONS.6) MOVE(1,Alarm[0].Severity) CONCAT(g_L2StationList[StaNum],AlarmList[0],Alarm[0].Message) ];', undefined, 'operator load warning');
  return r;
});

// ═══ 6. the dereeler clear ══════════════════════════════════════════════════
editRoutine(DER, 'R03_StateLogic', (r) => {
  swap(r, '[XIC(Status.State[13]) XIO(ActiveTubeB) OTL(q_SpoolAEmpty) ,XIC(q_SpoolAEmpty) XIC(ActiveTubeB) XIC(\\L2_S01_TubeFeedUpstream.q_TubeALoaded) ONS(ONS.5) OTU(q_SpoolAEmpty) ];',
    '[XIC(Status.State[13]) XIO(ActiveTubeB) OTL(q_SpoolAEmpty) ,XIC(q_SpoolAEmpty) XIC(\\L2_S01_TubeFeedUpstream.q_TubeALoaded) ONS(ONS.5) OTU(q_SpoolAEmpty) ];', undefined, 'spool A clear');
  swap(r, '[XIC(Status.State[13]) XIC(ActiveTubeB) OTL(q_SpoolBEmpty) ,XIC(q_SpoolBEmpty) XIO(ActiveTubeB) XIC(\\L2_S01_TubeFeedUpstream.q_TubeBLoaded) ONS(ONS.6) OTU(q_SpoolBEmpty) ];',
    '[XIC(Status.State[13]) XIC(ActiveTubeB) OTL(q_SpoolBEmpty) ,XIC(q_SpoolBEmpty) XIC(\\L2_S01_TubeFeedUpstream.q_TubeBLoaded) ONS(ONS.6) OTU(q_SpoolBEmpty) ];', undefined, 'spool B clear');
  return r;
});

// ═══ 7. checks ══════════════════════════════════════════════════════════════
const up = programBody(x, UP), der = programBody(x, DER);
{
  const rt = (b, rn) => rungList(getRoutine(b, rn) || fail(rn)).map(rungText);
  const r01 = rt(up, 'R01_Inputs'), r02 = rt(up, 'R02_StateTransitions'), r03 = rt(up, 'R03_StateLogic'), r20 = rt(up, 'R20_Alarms');
  must(r01.length === 41 && r02.length === 32 && r03.length === 26 && r20.length === 29, 'rung counts 41 / 32 / 26 / 29: ' + [r01.length, r02.length, r03.length, r20.length].join(' / '));
  must((up.match(/<Tag Name=/g) || []).length === 178, '178 tags');
  must(countOf(up, 'OTL(') === 8 && countOf(up, 'OTU(') === 8, 'eight latched bits');
  for (const n of [37, 103, 106, 109]) must(countOf(up, '<Comment Operand=".STATE[' + n + ']">') === 1, 'state comment ' + n);
  // every destination once, every new state entered and left
  const dest = (n) => r02.filter((t) => t.endsWith('MOVE(' + n + ',Control.StateReg);') || t.includes('MOVE(' + n + ',Control.StateReg)')).length;
  for (const n of [2, 3, 4, 7, 10, 13, 16, 19, 22, 25, 37, 40, 43, 46, 49, 52, 55, 58, 61, 99, 100, 103, 106, 109, 124, 127, 1, 0]) must(dest(n) === 1, 'one rung into state ' + n);
  for (const n of [37, 103, 106, 109]) must(r02.some((t) => t.includes('XIC(Status.State[' + n + '])') && !t.includes('MOVE(' + n + ',')), 'state ' + n + ' is left');
  must(!r02.some((t) => t.includes('XIC(Status.State[52])XIC(ActiveGripperOpened)XIC(SS_OK)MOVE(55')), 'the gripper no longer opens before the jog');
  must(r02.some((t) => t.startsWith('XIC(Status.State[49])XIC(InserterExtended)XIO(TubeInDrive)') && t.includes('MOVE(55')), '55 from 49 with no tube in the drive');
  must(r02.some((t) => t.startsWith('XIC(Status.State[52])XIC(ActiveGripperOpened)') && t.includes('MOVE(61')), '61 from 52 on the gripper open');
  must(!r03.some((t) => t.includes('XIO(InserterExtended)') && t.includes('Gripper')), 'grippers no longer follow the inserter');
  must(r03.filter((t) => t.includes('OTL(q_TubeALoaded)')).length === 1 && r03.filter((t) => t.includes('OTL(q_TubeBLoaded)')).length === 1, 'presence latched once per side');
  must(!r01.some((t) => t.includes('OTE(q_TubeALoaded)') || t.includes('OTE(q_TubeBLoaded)')), 'presence no longer an OTE in R01');
  must(r01.some((t) => t === 'AOI_Debounce(TubeALoadedDebounce,i_TubeALoaded,100,100)[XIC(TubeALoadedDebounce.On) OTE(TubeALoadedOn) ,XIC(TubeALoadedDebounce.Off) OTE(TubeALoadedOff) ];'), 'debounce A in the On / Off local form every other program uses');
  must(!r03.some((t) => /Debounce\.(On|Off)\)/.test(t)), 'R03 reads the On / Off locals, never the AOI members');
  must(r20.some((t) => t.startsWith('XIC(Status.State[37])') && t.includes('Alarm[0]')) && !r20.some((t) => t.startsWith('XIC(Status.State[46])')), 'operator warning on 37, nothing on 46');
  must(/XIC\(ReleasedA\) \] OTU\(q_TubeALoaded\)/.test(up) && /XIC\(TubeAGripperOpened\) ,XIC\(Status\.State\[40\]\)/.test(up), 'a gripped tube is never cleared by its sensor');
  must(countOf(der, 'XIC(ActiveTubeB) XIC(\\L2_S01') === 0 && countOf(der, 'XIO(ActiveTubeB) XIC(\\L2_S01') === 0, 'dereeler clear on the latch alone');
  // nothing else moved
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (n !== UP && n !== DER) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the two programs changed');
  const derDiff = rt(der, 'R03_StateLogic').filter((t, i) => t !== rt(programBody(base, DER), 'R03_StateLogic')[i]).length;
  must(derDiff === 2 && rungList(der).length === rungList(programBody(base, DER)).length, 'dereeler differs in the two spool-empty rungs only');
  log.push('untouched: ' + (names.length - 2) + ' programs byte-identical to the 0.21.1 stamp; ' + UP + ' ' + rungList(up).length + ' rungs / 178 tags / 8 latched bits (was 143 / 167 / 3); ' + DER + ' two rungs');
}
fs.mkdirSync(PROGDIR, { recursive: true });
fs.writeFileSync(path.join(PROGDIR, UP + '.xml'), up);
fs.writeFileSync(path.join(PROGDIR, DER + '.xml'), der);

// ═══ 8. write + gates ═══════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, UP + '.xml'), path.join(PROGDIR, DER + '.xml')]);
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

// ═══ 9. deliver + stamp ═════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ 10. cover note ═════════════════════════════════════════════════════════
{
  const rep = (s, a, b, what) => { must(s.split(a).length === 2, 'anchor not found once: ' + what); return s.replace(a, () => b); };
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', frontF = OUT + '/' + JOB + '_CoverNote_front.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>L2_S01_TubeFeedUpstream</b> empty-station priming (Jon, Dec 7). The staging sensors are stationary and see their own staging position only, and only with the inserter extended, so a loaded tube is now a <b>latch per side</b> (<code>q_TubeALoaded</code> / <code>q_TubeBLoaded</code>): set when the sensor sees a tube while that position is in view (selector away, inserter extended), cleared when it is taken away with the gripper open or after it has been fed through and backed out at state 40. The grippers close on the latch and open at state 52 once the tube is in the drive (<code>ReleasedA / B</code>), not on the inserter; the insert jog (55 / 58) runs with the gripper closed, then 52 opens it and 61 primes. When the spool runs out the feed pays out <b>one more tube</b> (<code>LastTube</code>, set at state 7 after the flag), cuts it, backs the material out and changes over to the other loaded gripper on its own. An empty station (both micrometers under 0.5 mm, nothing loaded: <code>StationEmpty</code>) parks at B with the inserter extended and both grippers open, by initialization (100 &rarr; 103 retract inserter &rarr; 106 selector to B &rarr; 109 extend inserter &rarr; 124) or from 46, and waits in new <b>state 37</b> for the operator to load tube A; gripped, it goes 43 &rarr; 46 (selector to A) &rarr; 49 &rarr; 55 / 52 &rarr; 61 and runs. A tube loaded at the other staging position while running latches, is gripped and is ready for the automatic changeover. <b>L2_S01_DereelerUpstream</b> clears a spool-empty flag when that side&rsquo;s latch comes on, any state. Upstream only; Downstream and S02 untouched. Shape checker 0, import simulation PASS, regression pass; 45 programs byte-identical to 0.21.1.</td><td>Jon, Dec 7: &ldquo;If the feed rollers are empty, the initialized state must be inserter extended, selector at station B, both grippers opened, then wait for the operator to load a tube in position A.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'head row');
  }
  must(meta[UP], UP + ' meta');
  meta[UP].does = 'Feeds one 29&Prime; length of blue tube from the active spool through the belt drive, confirms the length on the encoder wheel, measures diameter and ovality on the fly, cuts, and leaves the tube in the staging position with a good / bad result for the pick and place. A tube the operator loads at the staging position in view (the side the selector is not on, inserter extended) is latched and gripped at once. When the spool runs out it feeds one more tube, cuts it, backs the material out and changes over to the other loaded gripper by itself; no tube in the drive changes over the same way. With nothing in the drive and nothing loaded it parks at B with the inserter extended and both grippers open and waits for a tube at A, then retracts, selects A, inserts, jogs the drive until the tube reaches the air spring, opens the gripper, primes past the cutter and discards the slug.';
  meta[UP].notes = 'StaNum 1, no nest tracking (feeder); reads Station[1].OpStatus LockoutA / DryRunA / SingleStepA. q_TubeReady, q_TubeGood and q_TubeFailureCode (0 good, 11 slug, 12 length, 13 diameter, 14 ovality) are the handoff to the pick and place; StagingEmpty is AlwaysOn until that program exists. Memories: q_TubeALoaded / q_TubeBLoaded (set by the staging sensor while that position is in view: StagingAVisible = selector at B and inserter extended; cleared taken-away with the gripper open, or at state 40 once released and backed out), ReleasedA / B (set at 52, cleared with the latch), LastTube (set at 7 with the spool empty, cleared at 46), q_ActiveTubeB (switched at 46 to the loaded side, B when nothing is loaded, set at 106). Grippers close on the latch and open on release; the inserter extends at 37 / 49 / 109 and retracts at 43 / 103; the selector follows the active tube at 46 and 106 through OkAutoExtendSelector / OkAutoRetractSelector, inserter retracted. StationEmpty = both micrometers under 0.5 mm, no tube in the drive, nothing loaded; Initialized = cutter retracted and servo on, with the parked posture when empty. A feed starts only with the selector at the active tube (SelectorAtActiveTube) and the tube in the drive. Consecutive failures in ConsecFails (+1 per failure code, 0 on a good tube), alarm when Count &gt; Setpoint (default 3). Feeding and changeover wait for the Dereeler&rsquo;s q_PayoutRunning to clear; q_FeedIdle tells the Dereeler when it may pay out. Setpoints: HMI_TubeLength 736.6 mm, HMI_LengthTolerance 2 mm, HMI_PrimeLength 100 mm, HMI_BackoutLength 300 mm, diameter 0&ndash;99 mm, ovality 99 mm (open until set). Servo speeds in HMI_FeedAxis.Parameters are zero in the file (template form); AutoSpeed[1] is the insert jog. Fault times: 15 s feed, 10 s insert jog / back-out / prime, 3 s drive stop / gripper open, 5 s cylinders, 2 s encoder reset; waiting for the operator (37, 10 s) and staging-empty are warnings.';
  meta[UP].extra.Logic = '7 &ndash; sequence per the walkthrough and Jon&rsquo;s Dec 7 priming rulings; the 0.5 mm empty threshold, the one-tube-after-the-flag count and the inserter delay as the in-view gate are the assumptions';
  meta[UP].extra.Ask = '1, 2, 4, 6, 7, 9, 92, 93';
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  must(/<tr><td>91<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk) || bk.includes('<tr><td>92</td>'), 'ask 91 is the last row');
  if (!bk.includes('<tr><td>92</td>')) bk = bk.replace(/(<tr><td>91<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n' + [
    row(92, 'L2_S01 Upstream: a staging position is &ldquo;in view&rdquo; when the selector is on the other side and <code>InserterExtended</code> (command + 500 ms) is on; the loaded latch sets on the debounced sensor while in view and clears only when the sensor drops with that gripper open, so a gripped tube is never dropped by its own sensor during the inserter stroke. <code>DriveEmpty</code> is both micrometers under 0.5 mm. Say if the 500 ms or the 0.5 mm are wrong for the real machine.', 'Jon'),
    row(93, 'L2_S01 Upstream only, as asked. L2_S01_TubeFeedDownstream, L2_S02 Upstream / Downstream and their Dereelers keep the 0.21 form; say when to mirror the priming rework onto them.', 'Jon'),
  ].join('\n') + '\n</table>');
  fs.writeFileSync(headF, h); fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const cfgF = B + '/intake.json', cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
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

// ═══ 11. plan files on the share ════════════════════════════════════════════
{
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('## L2_S01_TubeFeedUpstream priming (0.22')) {
    nc = nc.trimEnd() + '\n\n## L2_S01_TubeFeedUpstream priming (0.22, 2026-12-08, Jon 2026-12-07; Upstream only)\n| Item | Name |\n|---|---|\n' +
      '| In view | `StagingAVisible` = `SelectorExtended AND InserterExtended`; `StagingBVisible` = `SelectorRetracted AND InserterExtended` |\n' +
      '| Loaded latches | `q_TubeALoaded` / `q_TubeBLoaded`: OTL in view + debounce On; OTU in view + debounce Off + gripper opened, or state 40 with that side active and released |\n' +
      '| Released | `ReleasedA` / `ReleasedB`: OTL 52 with that side active; OTU when the loaded latch drops. Gripper close = loaded AND NOT released; open otherwise |\n' +
      '| Last tube | `LastTube`: OTL 7 with `ActiveSpoolEmpty`; OTU 46. 4 -> 7 needs NOT (spool empty AND LastTube); 4 -> 40 on NOT TubeInDrive or (spool empty AND LastTube) |\n' +
      '| Empty | `DriveEmpty` = both diameters < 0.5 mm; `StationEmpty` = DriveEmpty AND NOT TubeInDrive AND nothing loaded. Initialized adds the parked posture (inserter extended, selector at B, grippers open) when empty |\n' +
      '| States | 37 wait for tube A (from 4 empty and parked, from 46 nothing loaded) -> 43 gripped; 49 -> 52 TubeInDrive / 55 jog closed -> 58 -> 52 -> 61; init 100 -> 103 -> 106 -> 109 -> 124 when empty |\n' +
      '| Active tube | `q_ActiveTubeB` OTL 46 (B loaded, or nothing loaded) and 106; OTU 46 (A loaded) |\n' +
      '| Dereeler | `q_SpoolAEmpty` OTU on `\\L2_S01_TubeFeedUpstream.q_TubeALoaded` rising, any state (B mirror) |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  let led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | L2_S01_TubeFeedUpstream empty-station priming + Dereeler clear, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('plan files: NAMES_CONTRACT (priming section), cost_ledger.md\ndone: v' + VERSION);
}
