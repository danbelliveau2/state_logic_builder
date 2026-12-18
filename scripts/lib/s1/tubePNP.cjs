'use strict';
// L2_S0n_TubePNP{Upstream|Downstream} — one pneumatic head per nest side at the two tube load stations (1163 v0.37, 2026-12-18): picks the cut
// tube its own tube feeder left in the staging and places it into the indexer nest. X, Z, gripper and nest opener are a leading and a trailing
// cylinder on one valve (both cylinders' switches read); a top retainer plate holds the tube in the staging until the gripper has it.
// Form: template S01_PartLoad (two-switch axes, gripper by delay, Attempt at the first nest motion, PartLoaded + Success at the release) with the
// machine's own forms laid over it: held-part latch cleared on the gripper opened alone and the 3 / 124 -> 4 resume (L2_S03_SolventGripper,
// Jason 2026-12-18), nest opener closed-switch / opened-by-delay (L2_S06_SoftCapGripper), the dial station-trigger block, per-side Lockout.
// Z pick and place are different elevations (Jason, ask 138): pick = retracted switches off and extended switches on; place = every switch off
// for the place delay. Every tube presented is good (the feeder pushes its reject out): Success at the release, no failure path here.
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const { st, states, outputRung, warnAlarm, sealedAlarm, deviceAlarm } = H;

const NEST = '\\L2_Tracking.p_Data.Nest[NestNumCurrent]';
const trk = (bit) => NEST + '.PartStatus.Station[StaNum].' + bit;
const WAIT = 'XIC(' + C.IDX + 'q_WaitStationsComplete)';
const progName = (sta, side) => 'L2_S' + String(sta).padStart(2, '0') + '_TubePNP' + side;

// cfg: { sta, staPre (null at the first station), side 'Upstream' | 'Downstream', ab 'A' | 'B', feeder (program name), prefix }
function build({ S01, S05, TRK, cfg }) {
  const PROG = progName(cfg.sta, cfg.side);
  const FEED = '\\' + cfg.feeder + '.';
  const first = cfg.staPre == null;
  const stateComments = { ...C.baseStates,
    4: 'Wait For Index', 7: 'Wait For Tube Ready', 10: 'Extend Z Axis To The Tube', 13: 'Close Gripper', 16: 'Retract Top Retainer', 19: 'Retract Z Axis', 22: 'Extend X Axis, Top Retainer And Nest Opener',
    25: 'Extend Z Axis To The Nest', 28: 'Retract Nest Opener', 31: 'Open Gripper', 34: 'Retract Z Axis', 37: 'Retract X Axis', 40: 'Cycle Complete',
    100: 'Initialization Retract Z Axis', 103: 'Initialization Retract X Axis', 106: 'Initialization Open Gripper', 109: 'Initialization Retract Nest Opener', 112: 'Initialization Extend Top Retainer' };
  const alarms = ['Waiting For Tube Ready', 'Waiting For X Axis To Extend', 'Waiting For X Axis To Retract', 'X Axis Sensors/Outputs Misconfigured', 'Waiting For Z Axis To Extend', 'Waiting For Z Axis To Retract',
    'Z Axis Sensors/Outputs Misconfigured', 'Waiting For Nest Opener To Close', 'Waiting For Top Retainer To Retract'];

  const tags = [
    ...C.engineTags(S01, cfg.prefix, stateComments, alarms, []), H.boolTag('SingleCycle'), H.boolTag('SingleDisableTracking'),
    H.boolTag('i_LeadingNestOpenerRetracted', { usage: 'Input', desc: 'Leading Nest Opener Retracted' }), H.boolTag('i_TrailingNestOpenerRetracted', { usage: 'Input', desc: 'Trailing Nest Opener Retracted' }),
    H.boolTag('i_LeadingXAxisExtended', { usage: 'Input', desc: 'Leading X Axis Extended' }), H.boolTag('i_LeadingXAxisRetracted', { usage: 'Input', desc: 'Leading X Axis Retracted' }),
    H.boolTag('i_TrailingXAxisExtended', { usage: 'Input', desc: 'Trailing X Axis Extended' }), H.boolTag('i_TrailingXAxisRetracted', { usage: 'Input', desc: 'Trailing X Axis Retracted' }),
    H.boolTag('i_LeadingZAxisExtended', { usage: 'Input', desc: 'Leading Z Axis Extended' }), H.boolTag('i_LeadingZAxisRetracted', { usage: 'Input', desc: 'Leading Z Axis Retracted' }),
    H.boolTag('i_TrailingZAxisExtended', { usage: 'Input', desc: 'Trailing Z Axis Extended' }), H.boolTag('i_TrailingZAxisRetracted', { usage: 'Input', desc: 'Trailing Z Axis Retracted' }),
    H.boolTag('i_TopRetainerRetracted', { usage: 'Input', desc: 'Top Retainer Retracted' }),
    H.boolTag('q_ExtendNestOpener', { usage: 'Output', desc: 'Open Nest' }), H.boolTag('q_RetractNestOpener', { usage: 'Output', desc: 'Close Nest' }),
    H.boolTag('q_ExtendXAxis', { usage: 'Output', desc: 'Extend X Axis' }), H.boolTag('q_RetractXAxis', { usage: 'Output', desc: 'Retract X Axis' }),
    H.boolTag('q_ExtendZAxis', { usage: 'Output', desc: 'Extend Z Axis' }), H.boolTag('q_RetractZAxis', { usage: 'Output', desc: 'Retract Z Axis' }),
    H.boolTag('q_CloseGripper', { usage: 'Output', desc: 'Close Gripper' }), H.boolTag('q_OpenGripper', { usage: 'Output', desc: 'Open Gripper' }),
    H.boolTag('q_ExtendTopRetainer', { usage: 'Output', desc: 'Extend Top Retainer' }), H.boolTag('q_RetractTopRetainer', { usage: 'Output', desc: 'Retract Top Retainer' }),
    H.boolTag('q_ActuatorsSafe', { usage: 'Output', desc: 'Actuators Safe For Index' }), H.boolTag('q_StationComplete', { usage: 'Output' }), H.boolTag('q_Pause', { usage: 'Output' }),
    H.boolTag('p_TubeTaken', { usage: 'Public', desc: 'Tube Taken From Staging' }),
    // tracking (template S01_PartLoad form on this nest side)
    H.dintTag('NestNumCurrent', 0), H.copyTag(TRK, 'ZeroPartAssyStat', 'ZeroPartAssyStat'), H.boolTag('CycleStationA'), H.boolTag('CycleStationB'), H.boolTag('DryRun'),
    H.copyTag(S05, 'SingleResetDelay', 'SingleResetDelay'), H.copyTag(S05, 'StationPerformance', 'StationPerformance'),
    ...(first ? [] : [H.dintTag('StaNumPre', 0), H.dintTag('NestNumIncoming', 0)]),
    // the head
    H.boolTag('HoldingTube'), H.boolTag('TubeReady'),
    H.boolTag('XAxisExtended'), H.boolTag('XAxisRetracted'), H.boolTag('ZAxisRetracted'), H.boolTag('ZAxisAtPick'), H.boolTag('ZAxisAtPlace'), H.timerTag('ZAxisPlaceDelay', 500, 'Z Axis Place Delay'),
    H.boolTag('NestOpenerRetracted'), H.boolTag('NestOpenerExtended'), H.timerTag('NestOpenerExtendedDelay', 500, 'Nest Open Delay'),
    H.boolTag('TopRetainerRetracted'), H.boolTag('TopRetainerExtended'), H.timerTag('TopRetainerExtendedDelay', 500, 'Top Retainer Extend Delay'),
    H.boolTag('GripperClosed'), H.boolTag('GripperOpened'), H.timerTag('CloseGripperDelay', 300, 'Close Gripper Delay'), H.timerTag('OpenGripperDelay', 300, 'Open Gripper Delay'),
    H.alarmTimerTag('AlarmTimerXAxisExtended'), H.alarmTimerTag('AlarmTimerXAxisRetracted'), H.alarmTimerTag('AlarmTimerXAxisMisconfigured'),
    H.alarmTimerTag('AlarmTimerZAxisExtended'), H.alarmTimerTag('AlarmTimerZAxisRetracted'), H.alarmTimerTag('AlarmTimerZAxisMisconfigured'),
    H.alarmTimerTag('AlarmTimerNestOpenerRetracted'), H.alarmTimerTag('AlarmTimerTopRetainerRetracted'),
    H.dintCommentTag('HMI_Momentary', [[0, 'Extend X Axis'], [1, 'Retract X Axis'], [2, 'Extend Z Axis'], [3, 'Retract Z Axis'], [4, 'Close Gripper'], [5, 'Open Gripper'],
      [6, 'Open Nest'], [7, 'Close Nest'], [8, 'Extend Top Retainer'], [9, 'Retract Top Retainer']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R20_Alarms,0);']];
  const nestNum = first
    ? '[MOVE(' + cfg.sta + ',StaNum) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNum' + cfg.ab + ',NestNumCurrent) ];'
    : '[MOVE(' + cfg.sta + ',StaNum) MOVE(' + cfg.staPre + ',StaNumPre) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNum' + cfg.ab + ',NestNumCurrent) MOVE(\\L2_Tracking.p_Data.Station[StaNumPre].NestNum' + cfg.ab + ',NestNumIncoming) ];';
  const R01 = [
    ['Nest & Station Numbers', nestNum],
    ['X axis: both cylinders\' switches', 'XIC(i_LeadingXAxisExtended)XIC(i_TrailingXAxisExtended)XIO(i_LeadingXAxisRetracted)XIO(i_TrailingXAxisRetracted)XIC(q_ExtendXAxis)XIO(q_RetractXAxis)OTE(XAxisExtended);'],
    ['', 'XIC(i_LeadingXAxisRetracted)XIC(i_TrailingXAxisRetracted)XIO(i_LeadingXAxisExtended)XIO(i_TrailingXAxisExtended)XIC(q_RetractXAxis)XIO(q_ExtendXAxis)OTE(XAxisRetracted);'],
    ['Z axis: retracted on both switches; at the pick the extended switches are made, at the place every switch is off for the place delay', 'XIC(i_LeadingZAxisRetracted)XIC(i_TrailingZAxisRetracted)XIO(i_LeadingZAxisExtended)XIO(i_TrailingZAxisExtended)XIC(q_RetractZAxis)XIO(q_ExtendZAxis)OTE(ZAxisRetracted);'],
    ['', 'XIO(i_LeadingZAxisRetracted)XIO(i_TrailingZAxisRetracted)XIC(i_LeadingZAxisExtended)XIC(i_TrailingZAxisExtended)XIC(q_ExtendZAxis)XIO(q_RetractZAxis)OTE(ZAxisAtPick);'],
    ['', 'XIO(i_LeadingZAxisRetracted)XIO(i_TrailingZAxisRetracted)XIO(i_LeadingZAxisExtended)XIO(i_TrailingZAxisExtended)XIC(q_ExtendZAxis)XIO(q_RetractZAxis)TON(ZAxisPlaceDelay,?,?)XIC(ZAxisPlaceDelay.DN)OTE(ZAxisAtPlace);'],
    ['Nest opener: closed on both switches, opened by delay', 'XIC(i_LeadingNestOpenerRetracted)XIC(i_TrailingNestOpenerRetracted)XIC(q_RetractNestOpener)XIO(q_ExtendNestOpener)OTE(NestOpenerRetracted);'],
    ['', 'XIO(i_LeadingNestOpenerRetracted)XIO(i_TrailingNestOpenerRetracted)XIC(q_ExtendNestOpener)XIO(q_RetractNestOpener)TON(NestOpenerExtendedDelay,?,?)XIC(NestOpenerExtendedDelay.DN)OTE(NestOpenerExtended);'],
    ['Top retainer: retracted switch, extended by delay', 'XIC(i_TopRetainerRetracted)XIC(q_RetractTopRetainer)XIO(q_ExtendTopRetainer)OTE(TopRetainerRetracted);'],
    ['', 'XIO(i_TopRetainerRetracted)XIC(q_ExtendTopRetainer)XIO(q_RetractTopRetainer)TON(TopRetainerExtendedDelay,?,?)XIC(TopRetainerExtendedDelay.DN)OTE(TopRetainerExtended);'],
    ['Gripper: commanded state plus delay', 'XIC(q_CloseGripper)XIO(q_OpenGripper)TON(CloseGripperDelay,?,?)XIC(CloseGripperDelay.DN)OTE(GripperClosed);'],
    ['', 'XIC(q_OpenGripper)XIO(q_CloseGripper)TON(OpenGripperDelay,?,?)XIC(OpenGripperDelay.DN)OTE(GripperOpened);'],
    ['Tube feeder handshake', 'XIC(' + FEED + 'q_TubeReadyAtPNP)OTE(TubeReady);'],
    ...C.logicInputs({ sides: [cfg.ab], dial: true, nestSides: [{ name: '', ab: cfg.ab }],
      initialized: 'XIC(ZAxisRetracted)[XIO(HoldingTube) XIC(XAxisRetracted) XIC(GripperOpened) XIC(NestOpenerRetracted) XIC(TopRetainerExtended) ,XIC(HoldingTube) XIC(GripperClosed) ]',
      lockoutRungs: [['Lockout', 'XIC(' + C.OP + 'Lockout' + cfg.ab + ')XIO(ManualMode)OTE(Lockout);']],
      dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRun' + cfg.ab + ') ,XIC(g_HMI_DryRun) ]OTE(DryRun);']] }),
    first
      ? ['Cycle Station', 'XIO(' + NEST + '.OpStatus.Lockout)XIO(\\HMI.q_CleanoutModeEnabled)[XIO(' + trk('Attempt') + ') OTE(CycleStationA) ,OTE(CycleStationB) ];']
      : ['Cycle Station', '[XIC(' + NEST + '.PartStatus.PartLoaded) [XIC(' + NEST + '.PartStatus.Station[StaNumPre].Success) ,XIC(' + NEST + '.PartStatus.Station[StaNumPre].Lockout) ] ,XIC(DryRun) ][XIO(' + trk('Attempt') + ') OTE(CycleStationA) ,OTE(CycleStationB) ];'],
    ...C.clearMomentary(),
  ];

  const unjudged = 'XIC(' + trk('Attempt') + ') XIO(' + trk('Success') + ') XIO(' + trk('Failure') + ') XIO(' + trk('Lockout') + ')';
  const release = first ? '[OTL(' + NEST + '.PartStatus.PartLoaded) ,OTL(' + trk('Success') + ') ]' : 'OTL(' + trk('Success') + ')';
  const R02 = [
    ...C.r02Head([40]),
    ['State 4: Start of sequence, wait for the index; holding a tube it re-enters at the top retainer', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[40]) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Nest on station, wait for the feeder\'s tube', st(4) + 'XIO(HoldingTube)[' + WAIT + ' XIC(CycleStationA) ,XIC(SS) ]XIC(SS_OK)MOVE(7,Control.StateReg);'],
    ['State 10: A tube ready in the staging and not yet taken, extend Z onto it', st(7) + '[XIC(TubeReady) XIO(p_TubeTaken) ,XIC(DryRun) ]XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Z at the pick, close the gripper', st(10) + 'XIC(ZAxisAtPick)XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Gripper closed, retract the top retainer; a held tube resumes here once the indexer waits and the nest on station is this station\'s', '[' + st(13) + ' XIC(GripperClosed) ,' + st(4) + ' XIC(HoldingTube) [' + WAIT + ' [XIC(CycleStationA) ,' + unjudged + ' ] ,XIC(SS) ] ]XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Top retainer retracted, retract Z with the tube', st(16) + 'XIC(TopRetainerRetracted)XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: Tube out of the staging, extend X to the nest, extend the top retainer and open the nest', st(19) + 'XIC(ZAxisRetracted)XIC(SS_OK)MOVE(22,Control.StateReg)XIO(SingleDisableTracking)OTL(' + trk('Attempt') + ');'],
    ['State 25: X extended, top retainer extended and nest open, extend Z into the nest', st(22) + 'XIC(XAxisExtended)XIC(TopRetainerExtended)XIC(NestOpenerExtended)XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Z at the place, close the nest', st(25) + 'XIC(ZAxisAtPlace)XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State 31: Nest closed, open the gripper', st(28) + 'XIC(NestOpenerRetracted)XIC(SS_OK)MOVE(31,Control.StateReg);'],
    ['State 34: Gripper open, the tube is in the nest, retract Z', st(31) + 'XIC(GripperOpened)XIC(SS_OK)MOVE(34,Control.StateReg)XIO(SingleDisableTracking)' + release + ';'],
    ['State 37: Z retracted, retract X', st(34) + 'XIC(ZAxisRetracted)XIC(SS_OK)MOVE(37,Control.StateReg);'],
    ['State 40: Cycle Complete', st(37) + 'XIC(XAxisRetracted)MOVE(40,Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, retract Z', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization retract X (no tube held)', st(100) + 'XIC(ZAxisRetracted)XIO(HoldingTube)XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 106: Initialization open the gripper', st(103) + 'XIC(XAxisRetracted)XIC(SS_OK)MOVE(106,Control.StateReg);'],
    ['State 109: Initialization close the nest', st(106) + 'XIC(GripperOpened)XIC(SS_OK)MOVE(109,Control.StateReg);'],
    ['State 112: Initialization extend the top retainer', st(109) + 'XIC(NestOpenerRetracted)XIC(SS_OK)MOVE(112,Control.StateReg);'],
    ['State 124: Initialization complete; a held tube stays in the closed gripper', '[' + st(112) + ' XIC(TopRetainerExtended) ,' + st(100) + ' XIC(ZAxisRetracted) XIC(HoldingTube) XIC(GripperClosed) ]MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const perf = 'XIC(g_MachineBasic.AlwaysOn)StationPerformance(StationPerformance,' + trk('Attempt') + ',' + trk('Success') + ',g_PresetStationPerformLow,g_PresetStationPerformHigh,\\L2_Tracking.p_Data.Station[StaNum].PerformData.Attempts' + cfg.ab + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Successes' + cfg.ab + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Failures' + cfg.ab + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Efficiency' + cfg.ab + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.HMIColorStatus' + cfg.ab + ');';
  const R03 = [
    ...C.r03Head('XIC(SafetyOK)', [cfg.ab], true),
    ['Actuators Safe For Index: Z retracted and the nest closed', 'XIC(ZAxisRetracted)XIC(NestOpenerRetracted)OTE(q_ActuatorsSafe);'],
    ['Pause Request To Indexer', 'XIC(Alarm[0].Active)OTE(q_Pause);'],
    ['Holding a tube from the gripper close until the gripper opens (kept through every stop)', '[' + st(13) + ' OTL(HoldingTube) ,XIC(GripperOpened) OTU(HoldingTube) ];'],
    ['Tube taken from the staging until the feeder starts the next one', '[' + st(22) + ' OTL(p_TubeTaken) ,XIO(TubeReady) OTU(p_TubeTaken) ];'],
    first
      ? ['Set Part Tracking If Station Is Locked Out', WAIT + 'XIC(Status.State[99])OTL(' + trk('Lockout') + ');']
      : ['Set Part Tracking If Station Is Locked Out', WAIT + 'XIC(Status.State[99])XIC(' + NEST + '.PartStatus.PartLoaded)OTL(' + trk('Lockout') + ');'],
    ['Station Complete', WAIT + '[XIC(CycleStationB) [XIC(' + trk('Success') + ') ,XIC(' + trk('Failure') + ') ,XIC(' + trk('Lockout') + ') ] ,XIO(CycleStationB) ]OTE(q_StationComplete);'],
    ['X Axis Control: to the nest with the tube, back after the release', outputRung('q_ExtendXAxis', st(22), 'XIO(Status.State[37]) XIO(Status.State[103])', 0, 1)],
    ['', outputRung('q_RetractXAxis', states([37, 103]), 'XIO(Status.State[22])', 1, 0)],
    ['Z Axis Control: down onto the tube and down into the nest, up with the tube and after the release', outputRung('q_ExtendZAxis', states([10, 25]), 'XIO(Status.State[19]) XIO(Status.State[34]) XIO(Status.State[100])', 2, 3)],
    ['', outputRung('q_RetractZAxis', states([19, 34, 100]), 'XIO(Status.State[10]) XIO(Status.State[25])', 3, 2)],
    ['Gripper Control: closed from the pick to the release, re-commanded from the held memory after a stop', outputRung('q_CloseGripper', '[' + st(13) + ' ,XIC(HoldingTube) XIO(Status.State[106]) ]', 'XIO(Status.State[31]) XIO(Status.State[106])', 4, 5)],
    ['', outputRung('q_OpenGripper', states([31, 106]), 'XIO(Status.State[13])', 5, 4)],
    ['Nest Opener Control: open while the tube goes into the nest', outputRung('q_ExtendNestOpener', st(22), 'XIO(Status.State[28]) XIO(Status.State[109])', 6, 7)],
    ['', outputRung('q_RetractNestOpener', states([28, 109]), 'XIO(Status.State[22])', 7, 6)],
    ['Top Retainer Control: retracted once the gripper has the tube, extended as X carries it away', outputRung('q_ExtendTopRetainer', states([22, 112]), 'XIO(Status.State[16])', 8, 9)],
    ['', outputRung('q_RetractTopRetainer', st(16), 'XIO(Status.State[22]) XIO(Status.State[112])', 9, 8)],
    ['Station Performance', perf],
  ];

  const A = 'AlarmONS.';
  const R20 = [
    [alarms[0], warnAlarm(0, st(7) + 'MOVE(10000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], deviceAlarm(1, 'Lockout', 'q_ExtendXAxis', 'XAxisExtended', 'AlarmTimerXAxisExtended', A + 1)],
    [alarms[2], deviceAlarm(2, 'Lockout', 'q_RetractXAxis', 'XAxisRetracted', 'AlarmTimerXAxisRetracted', A + 2)],
    [alarms[3], sealedAlarm(3, 'XIO(Lockout) [XIC(q_RetractXAxis) XIC(q_ExtendXAxis) ,XIC(i_LeadingXAxisExtended) XIC(i_LeadingXAxisRetracted) ,XIC(i_TrailingXAxisExtended) XIC(i_TrailingXAxisRetracted) ] TON(AlarmTimerXAxisMisconfigured,?,?) XIC(AlarmTimerXAxisMisconfigured.DN)', A + 3)],
    [alarms[4], sealedAlarm(4, 'XIO(Lockout) XIC(q_ExtendZAxis) XIO(ZAxisAtPick) XIO(ZAxisAtPlace) TON(AlarmTimerZAxisExtended,?,?) XIC(AlarmTimerZAxisExtended.DN)', A + 4)],
    [alarms[5], deviceAlarm(5, 'Lockout', 'q_RetractZAxis', 'ZAxisRetracted', 'AlarmTimerZAxisRetracted', A + 5)],
    [alarms[6], sealedAlarm(6, 'XIO(Lockout) [XIC(q_RetractZAxis) XIC(q_ExtendZAxis) ,XIC(i_LeadingZAxisExtended) XIC(i_LeadingZAxisRetracted) ,XIC(i_TrailingZAxisExtended) XIC(i_TrailingZAxisRetracted) ] TON(AlarmTimerZAxisMisconfigured,?,?) XIC(AlarmTimerZAxisMisconfigured.DN)', A + 6)],
    [alarms[7], deviceAlarm(7, 'Lockout', 'q_RetractNestOpener', 'NestOpenerRetracted', 'AlarmTimerNestOpenerRetracted', A + 7)],
    [alarms[8], deviceAlarm(8, 'Lockout', 'q_RetractTopRetainer', 'TopRetainerRetracted', 'AlarmTimerTopRetainerRetracted', A + 8)],
    ...C.r20Tail(false),
  ];
  return { PROG, xml: H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 }, { name: 'R20_Alarms', rungs: R20 }]) };
}

// Valve-bank points per head. Inputs are the same IN1-IN3 channels on VB9 (L2S1) and VB10 (L2S2); the coils are valve n -> bits 2n-2 (A: extend /
// close) and 2n-1 (B) from the bank's first own coil byte (VB9 byte 0; VB10 byte 2, after the VB12 DYPE bytes).
function points(side, outBase) {
  const inBits = side === 'Upstream'
    ? { nestLead: [0, 0], xLeadExt: [0, 1], xLeadRet: [0, 2], zLeadExt: [0, 3], zLeadRet: [0, 4], nestTrail: [0, 5], xTrailExt: [0, 6], xTrailRet: [0, 7], zTrailExt: [1, 0], zTrailRet: [1, 1], retainer: [1, 2] }
    : { nestLead: [1, 3], xLeadExt: [1, 4], xLeadRet: [1, 5], zLeadExt: [1, 6], zLeadRet: [1, 7], nestTrail: [2, 0], xTrailExt: [2, 1], xTrailRet: [2, 2], zTrailExt: [2, 3], zTrailRet: [2, 4], retainer: [2, 5] };
  const v0 = side === 'Upstream' ? 1 : 6;
  const coil = (valve, b) => { const bit = outBase * 8 + 2 * (valve - 1) + b; return [Math.floor(bit / 8), bit % 8]; };
  const inputs = [['i_LeadingNestOpenerRetracted', inBits.nestLead], ['i_LeadingXAxisExtended', inBits.xLeadExt], ['i_LeadingXAxisRetracted', inBits.xLeadRet], ['i_LeadingZAxisExtended', inBits.zLeadExt], ['i_LeadingZAxisRetracted', inBits.zLeadRet],
    ['i_TrailingNestOpenerRetracted', inBits.nestTrail], ['i_TrailingXAxisExtended', inBits.xTrailExt], ['i_TrailingXAxisRetracted', inBits.xTrailRet], ['i_TrailingZAxisExtended', inBits.zTrailExt], ['i_TrailingZAxisRetracted', inBits.zTrailRet], ['i_TopRetainerRetracted', inBits.retainer]];
  const outputs = [['q_ExtendNestOpener', coil(v0, 0)], ['q_RetractNestOpener', coil(v0, 1)], ['q_ExtendXAxis', coil(v0 + 1, 0)], ['q_RetractXAxis', coil(v0 + 1, 1)], ['q_ExtendZAxis', coil(v0 + 2, 0)], ['q_RetractZAxis', coil(v0 + 2, 1)],
    ['q_CloseGripper', coil(v0 + 3, 0)], ['q_OpenGripper', coil(v0 + 3, 1)], ['q_ExtendTopRetainer', coil(v0 + 4, 0)], ['q_RetractTopRetainer', coil(v0 + 4, 1)]];
  return { inputs, outputs };
}
module.exports = { build, points, progName };
