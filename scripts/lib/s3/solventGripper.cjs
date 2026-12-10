'use strict';
// L2_S03_SolventGripper — the solvent apply head on the L2 indexer: diagonal slide (retracted switch + D-MP050B analog position), horizontal slide
// (extended switch), dispenser slide (two switches), one tube gripper and one nest opener per nest side, one tube verify laser per side.
// Form: L2_S06_SoftCapGripper (pneumatic one action per state, TubeFeed device-form faults, held-part memory that initialization never opens)
// + L2_S04_SpikePNP (Station[3] tracking per nest side, Work per side, judge with ConsecFails, restart by situation; Work drops at 127,
// the held-part latch clears when the gripper opens - Jason's returned rules). The two Marposs dispensers are L2_S03_Dispenser{Side}.
// Slide position: VB10 EX600-AXA CH0, 4-20 mA over 50 mm = 0.01221 mm per count, zone bits on the actual position (Jason, 2026-12-04).
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const { st, states, outputRung, waitAlarm, warnAlarm, sealedAlarm } = H;

const PROG = 'L2_S03_SolventGripper', DISP = (s) => '\\L2_S03_Dispenser' + s + '.';
const SIDES = ['Upstream', 'Downstream'], AB = { Upstream: 'A', Downstream: 'B' };
const NEST = (s) => '\\L2_Tracking.p_Data.Nest[NestNumCurrent' + s + ']';
const trk = (s, bit) => NEST(s) + '.PartStatus.Station[StaNum].' + bit;
const working = (s, cond) => '[XIO(Work' + s + ') ,' + cond + ' ]';
const everyHead = (fn) => SIDES.map((s) => working(s, fn(s))).join('');
const everyDip = (fn) => SIDES.map((s) => '[XIO(Work' + s + ') ,XIC(DryRun' + s + ') ,' + fn(s) + ' ]').join('');

function build({ S01, S05, TRK, PREFIX, STA, STAPRE }) {
  const stateComments = { ...C.baseStates,
    4: 'Wait For Index And Tubes', 7: 'Extend Diagonal Slide To Nests', 10: 'Close Tube Grippers', 13: 'Open Nests', 16: 'Retract Diagonal Slide', 19: 'Extend Horizontal Slide', 22: 'Extend Dispenser Slide', 25: 'Dispense Dwell',
    28: 'Retract Dispenser Slide', 31: 'Return Diagonal Slide To Nests', 34: 'Retract Horizontal Slide', 37: 'Close Nests', 40: 'Judge Dip', 43: 'Open Tube Grippers', 46: 'Retract Diagonal Slide', 49: 'Cycle Complete',
    100: 'Initialization Retract Dispenser Slide', 103: 'Initialization Open Tube Grippers', 106: 'Initialization Retract Horizontal Slide', 109: 'Initialization Retract Diagonal Slide', 112: 'Initialization Close Nests' };
  const alarms = ['Waiting For Diagonal Slide To Extend', 'Waiting For Diagonal Slide To Retract', 'Waiting For Horizontal Slide To Extend', 'Waiting For Dispenser Slide To Extend', 'Waiting For Dispenser Slide To Retract',
    'Dispenser Slide Sensors/Outputs Misconfigured', 'Waiting For Nest Opener Upstream To Open', 'Waiting For Nest Opener Downstream To Open', 'Waiting For Nest Opener Upstream To Close', 'Waiting For Nest Opener Downstream To Close',
    'Waiting For Dispenser Upstream Ready', 'Waiting For Dispenser Downstream Ready', 'Waiting For Dip Upstream To Complete', 'Waiting For Dip Downstream To Complete',
    'Tube Upstream Missing', 'Tube Downstream Missing', 'Dip Upstream Not Completed', 'Dip Downstream Not Completed', 'Consecutive Dip Failures'];

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, []),
    H.boolTag('i_DispenserSlideExtended', { usage: 'Input', desc: 'Dispenser Slide Extended' }), H.boolTag('i_DispenserSlideRetracted', { usage: 'Input', desc: 'Dispenser Slide Retracted' }),
    H.boolTag('i_HorizontalSlideExtended', { usage: 'Input', desc: 'Horizontal Slide Extended' }), H.boolTag('i_DiagonalSlideRetracted', { usage: 'Input', desc: 'Diagonal Slide Retracted' }),
    H.sintTag('i_DiagonalSlidePositionByte0', 0, { usage: 'Input', desc: 'Diagonal Slide Position Byte 0' }), H.sintTag('i_DiagonalSlidePositionByte1', 0, { usage: 'Input', desc: 'Diagonal Slide Position Byte 1' }),
    ...SIDES.flatMap((s) => [H.boolTag('i_NestOpener' + s + 'Retracted', { usage: 'Input', desc: 'Nest ' + s + ' Closed' }), H.boolTag('i_TubePresent' + s, { usage: 'Input', desc: 'Tube Present ' + s })]),
    H.boolTag('q_ExtendDiagonalSlide', { usage: 'Output', desc: 'Extend Diagonal Slide' }), H.boolTag('q_RetractDiagonalSlide', { usage: 'Output', desc: 'Retract Diagonal Slide' }),
    H.boolTag('q_ExtendHorizontalSlide', { usage: 'Output', desc: 'Extend Horizontal Slide' }), H.boolTag('q_RetractHorizontalSlide', { usage: 'Output', desc: 'Retract Horizontal Slide' }),
    H.boolTag('q_ExtendDispenserSlide', { usage: 'Output', desc: 'Extend Dispenser Slide' }), H.boolTag('q_RetractDispenserSlide', { usage: 'Output', desc: 'Retract Dispenser Slide' }),
    ...SIDES.flatMap((s) => [H.boolTag('q_ExtendNestOpener' + s, { usage: 'Output', desc: 'Open Nest ' + s }), H.boolTag('q_RetractNestOpener' + s, { usage: 'Output', desc: 'Close Nest ' + s }),
      H.boolTag('q_CloseTubeGripper' + s, { usage: 'Output', desc: 'Close Tube Gripper ' + s }), H.boolTag('q_OpenTubeGripper' + s, { usage: 'Output', desc: 'Open Tube Gripper ' + s })]),
    H.boolTag('q_ActuatorsSafe', { usage: 'Output', desc: 'Actuators Safe For Index' }), H.boolTag('q_StationComplete', { usage: 'Output' }), H.boolTag('q_Pause', { usage: 'Output' }),
    H.boolTag('p_DispenseRequest', { usage: 'Public', desc: 'Tube Ends In The Bushings' }), H.boolTag('p_TubeOutOfDispenser', { usage: 'Public', desc: 'Tube Ends Out Of Bushings' }),
    // tracking per nest side (S04 form)
    H.boolTag('SingleCycle'), H.boolTag('SingleDisableTracking'), H.dintTag('StaNumPre', 0), H.copyTag(TRK, 'ZeroPartAssyStat', 'ZeroPartAssyStat'),
    ...SIDES.flatMap((s) => [H.dintTag('NestNumCurrent' + s, 0), H.dintTag('NestNumIncoming' + s, 0), H.boolTag('CycleStationA' + s), H.boolTag('CycleStationB' + s), H.boolTag('Lockout' + s), H.boolTag('DryRun' + s),
      H.boolTag('Work' + s), H.boolTag('HoldingTube' + s), H.copyTag(S05, 'SingleResetDelay', 'SingleResetDelay' + s), H.copyTag(S05, 'StationPerformance', 'StationPerformance' + s)]),
    H.boolTag('Holding'), H.boolTag('Dipped'), ...SIDES.flatMap((s) => [H.boolTag('DipComplete' + s), H.boolTag('DispenseReady' + s), H.boolTag('DispenseComplete' + s)]),
    ...SIDES.flatMap((s) => [H.copyTag(S01, 'TubeALoadedDebounce', 'TubePresent' + s + 'Debounce', 'Tube Present ' + s), H.boolTag('TubePresent' + s)]),
    // the head
    H.dintTag('DiagonalSlidePositionCounts', 0, { desc: 'Diagonal Slide Position Counts' }), H.realTag('DiagonalSlidePosition', 0, { desc: 'Diagonal Slide Position mm' }),
    H.realTag('HMI_SlideExtendedPosition', 48, { desc: 'Diagonal Slide Extended mm' }), H.realTag('HMI_SlideSlackPosition', 38, { desc: 'Diagonal Slide Slack Point mm' }), H.realTag('HMI_SlideReturnPosition', 43, { desc: 'Diagonal Slide Return Point mm' }),
    H.boolTag('DiagonalSlideExtended'), H.boolTag('DiagonalSlideRetracted'), H.boolTag('DiagonalSlidePastSlack'), H.boolTag('DiagonalSlideNearNest'),
    H.boolTag('HorizontalSlideExtended'), H.boolTag('HorizontalSlideRetracted'), H.timerTag('HorizontalSlideRetractedDelay', 500, 'Horizontal Slide Retract Delay'),
    H.boolTag('DispenserSlideExtended'), H.boolTag('DispenserSlideRetracted'), H.timerTag('DispenseDwellDelay', 700, 'Dwell In The Dispensers'),
    ...SIDES.flatMap((s) => [H.boolTag('NestOpener' + s + 'Retracted'), H.boolTag('NestOpener' + s + 'Extended'), H.timerTag('NestOpener' + s + 'ExtendedDelay', 100, 'Nest ' + s + ' Open Delay'),
      H.boolTag('TubeGripper' + s + 'Closed'), H.boolTag('TubeGripper' + s + 'Opened'), H.copyTag(S05, 'CloseGripperDelay', 'CloseTubeGripper' + s + 'Delay', 'Tube ' + s + ' Close Delay'), H.copyTag(S05, 'OpenGripperDelay', 'OpenTubeGripper' + s + 'Delay', 'Tube ' + s + ' Open Delay')]),
    H.alarmTimerTag('AlarmTimerDiagonalSlideExtended'), H.alarmTimerTag('AlarmTimerDiagonalSlideRetracted'), H.alarmTimerTag('AlarmTimerHorizontalSlideExtended'),
    H.alarmTimerTag('AlarmTimerDispenserSlideExtended'), H.alarmTimerTag('AlarmTimerDispenserSlideRetracted'), H.alarmTimerTag('AlarmTimerDispenserSlideMisconfigured'),
    ...SIDES.flatMap((s) => [H.alarmTimerTag('AlarmTimerNestOpener' + s + 'Extended'), H.alarmTimerTag('AlarmTimerNestOpener' + s + 'Retracted')]),
    H.copyTag(S01, 'ConsecFails', 'ConsecFails'),
    H.dintCommentTag('HMI_Momentary', [[0, 'Extend Diagonal Slide'], [1, 'Retract Diagonal Slide'], [2, 'Extend Horizontal Slide'], [3, 'Retract Horizontal Slide'], [4, 'Extend Dispenser Slide'], [5, 'Retract Dispenser Slide'],
      [6, 'Open Nest Upstream'], [7, 'Close Nest Upstream'], [8, 'Open Nest Downstream'], [9, 'Close Nest Downstream'],
      [10, 'Close Tube Gripper Upstream'], [11, 'Open Tube Gripper Upstream'], [12, 'Close Tube Gripper Downstream'], [13, 'Open Tube Gripper Downstream']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Nest & Station Numbers', '[MOVE(' + STA + ',StaNum) MOVE(' + STAPRE + ',StaNumPre) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNumA,NestNumCurrentUpstream) MOVE(\\L2_Tracking.p_Data.Station[StaNumPre].NestNumA,NestNumIncomingUpstream) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNumB,NestNumCurrentDownstream) MOVE(\\L2_Tracking.p_Data.Station[StaNumPre].NestNumB,NestNumIncomingDownstream) ];'],
    ['Diagonal slide position: two EX600-AXA bytes to counts, 12 bits over 50 mm = 0.01221 mm per count', 'MUL(i_DiagonalSlidePositionByte1,256,DiagonalSlidePositionCounts)ADD(DiagonalSlidePositionCounts,i_DiagonalSlidePositionByte0,DiagonalSlidePositionCounts);'],
    ['', 'LT(i_DiagonalSlidePositionByte0,0)ADD(DiagonalSlidePositionCounts,256,DiagonalSlidePositionCounts);'],
    ['', 'CPT(DiagonalSlidePosition,DiagonalSlidePositionCounts*0.01221);'],
    ['Diagonal slide zones on the actual position: extended at the nests, past the slack point on the retract, near the nests on the return', 'GE(DiagonalSlidePosition,HMI_SlideExtendedPosition)OTE(DiagonalSlideExtended);'],
    ['', 'LE(DiagonalSlidePosition,HMI_SlideSlackPosition)OTE(DiagonalSlidePastSlack);'],
    ['', 'GE(DiagonalSlidePosition,HMI_SlideReturnPosition)OTE(DiagonalSlideNearNest);'],
    ['Diagonal slide: retracted switch', 'XIC(i_DiagonalSlideRetracted)XIC(q_RetractDiagonalSlide)XIO(q_ExtendDiagonalSlide)OTE(DiagonalSlideRetracted);'],
    ['Horizontal slide: extended switch, retracted by delay', 'XIC(i_HorizontalSlideExtended)XIC(q_ExtendHorizontalSlide)XIO(q_RetractHorizontalSlide)OTE(HorizontalSlideExtended);'],
    ['', 'XIC(q_RetractHorizontalSlide)XIO(q_ExtendHorizontalSlide)TON(HorizontalSlideRetractedDelay,?,?)XIC(HorizontalSlideRetractedDelay.DN)OTE(HorizontalSlideRetracted);'],
    ['Dispenser slide: two switches', 'XIC(i_DispenserSlideExtended)XIC(q_ExtendDispenserSlide)XIO(q_RetractDispenserSlide)OTE(DispenserSlideExtended);'],
    ['', 'XIC(i_DispenserSlideRetracted)XIC(q_RetractDispenserSlide)XIO(q_ExtendDispenserSlide)OTE(DispenserSlideRetracted);'],
  ];
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Nest openers: closed switch, opened by delay' : '', 'XIC(i_NestOpener' + s + 'Retracted)XIC(q_RetractNestOpener' + s + ')XIO(q_ExtendNestOpener' + s + ')OTE(NestOpener' + s + 'Retracted);']);
    R01.push(['', 'XIO(i_NestOpener' + s + 'Retracted)XIC(q_ExtendNestOpener' + s + ')XIO(q_RetractNestOpener' + s + ')TON(NestOpener' + s + 'ExtendedDelay,?,?)XIC(NestOpener' + s + 'ExtendedDelay.DN)OTE(NestOpener' + s + 'Extended);']);
  });
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Tube grippers: commanded state plus delay' : '', 'XIC(q_CloseTubeGripper' + s + ')XIO(q_OpenTubeGripper' + s + ')TON(CloseTubeGripper' + s + 'Delay,?,?)XIC(CloseTubeGripper' + s + 'Delay.DN)OTE(TubeGripper' + s + 'Closed);']);
    R01.push(['', 'XIC(q_OpenTubeGripper' + s + ')XIO(q_CloseTubeGripper' + s + ')TON(OpenTubeGripper' + s + 'Delay,?,?)XIC(OpenTubeGripper' + s + 'Delay.DN)OTE(TubeGripper' + s + 'Opened);']);
  });
  SIDES.forEach((s, i) => R01.push([i === 0 ? 'Tube verify lasers' : '', 'AOI_Debounce(TubePresent' + s + 'Debounce,i_TubePresent' + s + ',100,100)XIC(TubePresent' + s + 'Debounce.On)OTE(TubePresent' + s + ');']));
  SIDES.forEach((s, i) => R01.push([i === 0 ? 'Dispenser handshakes' : '', 'XIC(' + DISP(s) + 'p_DispenseReady)OTE(DispenseReady' + s + ');'], ['', 'XIC(' + DISP(s) + 'p_DispenseComplete)OTE(DispenseComplete' + s + ');']));
  R01.push(['Holding tubes on either side', '[XIC(HoldingTubeUpstream) ,XIC(HoldingTubeDownstream) ]OTE(Holding);']);
  R01.push(...C.logicInputs({
    sides: ['A', 'B'], dial: true, nestSides: SIDES.map((s) => ({ name: s, ab: AB[s] })),
    initialized: 'XIC(DispenserSlideRetracted)[XIO(Holding) XIC(DiagonalSlideRetracted) XIC(HorizontalSlideRetracted) XIC(NestOpenerUpstreamRetracted) XIC(NestOpenerDownstreamRetracted) XIC(TubeGripperUpstreamOpened) XIC(TubeGripperDownstreamOpened) ,XIC(Holding) [XIO(HoldingTubeUpstream) ,XIC(TubeGripperUpstreamClosed) ] [XIO(HoldingTubeDownstream) ,XIC(TubeGripperDownstreamClosed) ] ]',
    lockoutRungs: [['Lockout per nest side, station lockout when both', 'XIC(' + C.OP + 'LockoutA)XIO(ManualMode)OTE(LockoutUpstream);'], ['', 'XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(LockoutDownstream);'], ['', 'XIC(LockoutUpstream)XIC(LockoutDownstream)OTE(Lockout);']],
    dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) ,XIC(g_HMI_DryRun) ]OTE(DryRunUpstream);'], ['', '[XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRunDownstream);']],
  }));
  const cycleStation = (s) => '[XIC(' + NEST(s) + '.PartStatus.PartLoaded) [XIC(' + NEST(s) + '.PartStatus.Station[StaNumPre].Success) ,XIC(' + NEST(s) + '.PartStatus.Station[StaNumPre].Lockout) ] ,XIC(DryRun' + s + ') ][XIO(' + trk(s, 'Attempt') + ') OTE(CycleStationA' + s + ') ,OTE(CycleStationB' + s + ') ];';
  R01.push(['Cycle Station per nest side', cycleStation('Upstream')], ['', cycleStation('Downstream')], ...C.clearMomentary());

  const resume = st(4) + ' XIC(Holding)';
  const R02 = [
    ...C.r02Head([]),
    ['State 4: Start of sequence, wait for the index with the head retracted; holding tubes it re-enters by the head position', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[49]) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Nests on station with tubes, extend the diagonal slide to the nests', st(4) + 'XIO(Holding)XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(WorkUpstream) ,XIC(WorkDownstream) ]XIC(SS_OK)MOVE(7,Control.StateReg)XIO(SingleDisableTracking)[XIC(WorkUpstream) OTL(' + trk('Upstream', 'Attempt') + ') ,XIC(WorkDownstream) OTL(' + trk('Downstream', 'Attempt') + ') ];'],
    ['State 10: The diagonal slide at the nests, close the tube grippers on the working sides', st(7) + 'XIC(DiagonalSlideExtended)XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Grippers closed, open the nests on the working sides', '[' + st(10) + ' ' + everyHead((s) => 'XIC(TubeGripper' + s + 'Closed)') + ' ,' + resume + ' XIO(Dipped) XIC(DiagonalSlideExtended) ]XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Nests open, retract the diagonal slide to lift the tube ends out', '[' + st(13) + ' ' + everyHead((s) => 'XIC(NestOpener' + s + 'Extended)') + ' ,' + resume + ' XIO(Dipped) XIO(DiagonalSlideExtended) XIO(HorizontalSlideExtended) ]XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: The diagonal slide past the slack point, extend the horizontal slide while the diagonal slide keeps retracting', '[' + st(16) + ' XIC(DiagonalSlidePastSlack) ,' + resume + ' XIO(Dipped) XIO(DiagonalSlideExtended) XIC(HorizontalSlideExtended) ]XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: Head retracted and the working dispensers ready, extend the dispenser slide onto the tube ends', st(19) + 'XIC(HorizontalSlideExtended)XIC(DiagonalSlideRetracted)' + everyDip((s) => 'XIC(DispenseReady' + s + ')') + 'XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Slide extended, dwell with the tube ends in the bushings', st(22) + 'XIC(DispenserSlideExtended)XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Dwell done, retract the dispenser slide', st(25) + 'XIC(DispenseDwellDelay.DN)XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State 31: Slide retracted and the dips complete, extend the diagonal slide back toward the nests', '[' + st(28) + ' XIC(DispenserSlideRetracted) ' + everyDip((s) => 'XIC(DipComplete' + s + ')') + ' ,' + resume + ' XIC(Dipped) XIO(DiagonalSlideExtended) ]XIC(SS_OK)MOVE(31,Control.StateReg);'],
    ['State 34: The diagonal slide near the nests, retract the horizontal slide while the diagonal slide finishes extending', '[' + st(31) + ' XIC(DiagonalSlideNearNest) ,' + resume + ' XIC(Dipped) XIC(DiagonalSlideExtended) ]XIC(SS_OK)MOVE(34,Control.StateReg);'],
    ['State 37: The horizontal slide retracted and the diagonal slide at the nests, close the nests', st(34) + 'XIC(HorizontalSlideRetracted)XIC(DiagonalSlideExtended)XIC(SS_OK)MOVE(37,Control.StateReg);'],
    ['State 40: Nests closed, judge each side', st(37) + 'XIC(NestOpenerUpstreamRetracted)XIC(NestOpenerDownstreamRetracted)XIC(SS_OK)MOVE(40,Control.StateReg);'],
    ['State 43: Open the tube grippers', st(40) + 'XIC(SS_OK)MOVE(43,Control.StateReg);'],
    ['State 46: Grippers open, retract the diagonal slide', st(43) + everyHead((s) => 'XIC(TubeGripper' + s + 'Opened)') + 'XIC(SS_OK)MOVE(46,Control.StateReg);'],
    ['State 49: Cycle Complete', st(46) + 'XIC(DiagonalSlideRetracted)MOVE(49,Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, retract the dispenser slide', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization open the tube grippers (no tube held)', st(100) + 'XIC(DispenserSlideRetracted)XIO(Holding)XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 106: Initialization retract the horizontal slide', st(103) + 'XIC(TubeGripperUpstreamOpened)XIC(TubeGripperDownstreamOpened)XIC(SS_OK)MOVE(106,Control.StateReg);'],
    ['State 109: Initialization retract the diagonal slide', st(106) + 'XIC(HorizontalSlideRetracted)XIC(SS_OK)MOVE(109,Control.StateReg);'],
    ['State 112: Initialization close the nests', st(109) + 'XIC(DiagonalSlideRetracted)XIC(SS_OK)MOVE(112,Control.StateReg);'],
    ['State 124: Initialization complete; held tubes stay in the closed grippers', '[' + st(112) + ' XIC(NestOpenerUpstreamRetracted) XIC(NestOpenerDownstreamRetracted) ,' + st(100) + ' XIC(DispenserSlideRetracted) XIC(Holding) [XIO(HoldingTubeUpstream) ,XIC(TubeGripperUpstreamClosed) ] [XIO(HoldingTubeDownstream) ,XIC(TubeGripperDownstreamClosed) ] ]MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const perf = (s) => 'XIC(g_MachineBasic.AlwaysOn)StationPerformance(StationPerformance' + s + ',' + trk(s, 'Attempt') + ',' + trk(s, 'Success') + ',g_PresetStationPerformLow,g_PresetStationPerformHigh,\\L2_Tracking.p_Data.Station[StaNum].PerformData.Attempts' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Successes' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Failures' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Efficiency' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.HMIColorStatus' + AB[s] + ');';
  const work = (s) => '[XIC(Status.State[4]) XIC(CycleStationA' + s + ') XIO(Lockout' + s + ') XIC(TubePresent' + s + ') ,XIC(Work' + s + ') XIO(Status.State[1]) XIO(Status.State[2]) XIO(Status.State[3]) XIO(Status.State[49]) XIO(Status.State[127]) ,XIC(' + trk(s, 'Attempt') + ') XIO(' + trk(s, 'Success') + ') XIO(' + trk(s, 'Failure') + ') XIO(' + trk(s, 'Lockout') + ') XIO(Status.State[49]) ]OTE(Work' + s + ');';
  const missing = (s, bit) => 'XIC(' + C.IDX + 'q_WaitStationsComplete)XIC(CycleStationA' + s + ')XIO(Lockout' + s + ')XIO(DryRun' + s + ')XIO(TubePresent' + s + ')XIO(SingleDisableTracking)ONS(ONS.' + bit + ')[OTL(' + trk(s, 'Attempt') + ') ,OTL(' + trk(s, 'Failure') + ') MOVE(31,' + NEST(s) + '.PartStatus.FailureType) ];';
  const R03 = [
    ...C.r03Head('XIC(SafetyOK)', ['A', 'B'], true),
    ['Actuators Safe For Index: the diagonal slide retracted and both nests closed', 'XIC(DiagonalSlideRetracted)XIC(NestOpenerUpstreamRetracted)XIC(NestOpenerDownstreamRetracted)OTE(q_ActuatorsSafe);'],
    ['Pause Request To Indexer: none at this station', 'XIC(g_MachineBasic.AlwaysOff)OTE(q_Pause);'],
    ['Heads working this cycle: a nest with a part, not locked out, a tube present; an attempt without a result (restart) counts', work('Upstream')],
    ['', work('Downstream')],
    ['A nest on station without a tube fails without a cycle', missing('Upstream', 5)],
    ['', missing('Downstream', 6)],
    ['Holding a tube from the gripper close until it is released or the gripper opens (kept through every stop)', '[' + st(10) + ' XIC(WorkUpstream) OTL(HoldingTubeUpstream) ,[' + st(43) + ' ,XIC(TubeGripperUpstreamOpened) ] OTU(HoldingTubeUpstream) ];'],
    ['', '[' + st(10) + ' XIC(WorkDownstream) OTL(HoldingTubeDownstream) ,[' + st(43) + ' ,XIC(TubeGripperDownstreamOpened) ] OTU(HoldingTubeDownstream) ];'],
    ['Dipped: the dwell in the bushings is done (kept through every stop)', '[' + st(28) + ' OTL(Dipped) ,' + st(4) + ' OTU(Dipped) ];'],
    ['Dip complete per side: the dispenser held START its minimum while the tube end was in the bushing', '[' + states([25, 28]) + ' XIC(DispenseCompleteUpstream) OTL(DipCompleteUpstream) ,' + st(4) + ' OTU(DipCompleteUpstream) ];'],
    ['', '[' + states([25, 28]) + ' XIC(DispenseCompleteDownstream) OTL(DipCompleteDownstream) ,' + st(4) + ' OTU(DipCompleteDownstream) ];'],
    ['Set Part Tracking If Station Or Side Is Locked Out', 'XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(Status.State[99]) ,XIC(LockoutUpstream) ]XIC(' + NEST('Upstream') + '.PartStatus.PartLoaded)OTL(' + trk('Upstream', 'Lockout') + ');'],
    ['', 'XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(Status.State[99]) ,XIC(LockoutDownstream) ]XIC(' + NEST('Downstream') + '.PartStatus.PartLoaded)OTL(' + trk('Downstream', 'Lockout') + ');'],
    ['Station Complete', 'XIC(' + C.IDX + 'q_WaitStationsComplete)' + SIDES.map((s) => '[XIC(CycleStationB' + s + ') [XIC(' + trk(s, 'Success') + ') ,XIC(' + trk(s, 'Failure') + ') ,XIC(' + trk(s, 'Lockout') + ') ] ,XIO(CycleStationB' + s + ') ]').join('') + 'OTE(q_StationComplete);'],
    ['Dispense dwell', st(25) + 'TON(DispenseDwellDelay,?,?);'],
  ];
  SIDES.forEach((s, i) => {
    const FT = NEST(s) + '.PartStatus.FailureType';
    R03.push([i === 0 ? 'Judge each dip once at state 40: success when the dwell ran and that dispenser completed (or dry run)' : '',
      st(40) + 'ONS(ONS.' + (8 + i) + ')XIC(Work' + s + ')XIO(SingleDisableTracking)XIC(Dipped)[XIC(DipComplete' + s + ') ,XIC(DryRun' + s + ') ]OTL(' + trk(s, 'Success') + ')MOVE(0,ConsecFails.Count);']);
    R03.push(['', st(40) + 'ONS(ONS.' + (10 + i) + ')XIC(Work' + s + ')XIO(SingleDisableTracking)[XIO(Dipped) ,XIO(DipComplete' + s + ') XIO(DryRun' + s + ') ]MOVE(32,' + FT + ')OTL(' + trk(s, 'Failure') + ')ADD(ConsecFails.Count,1,ConsecFails.Count);']);
  });
  R03.push(['Handshake to the dispensers', st(25) + 'OTE(p_DispenseRequest);']);
  R03.push(['', '[XIC(DispenserSlideRetracted) ,XIO(DiagonalSlideRetracted) ]XIO(Status.State[25])OTE(p_TubeOutOfDispenser);']);
  R03.push(['Diagonal Slide Control: to the nests to grip and to return, retracted to lift out and after the release', outputRung('q_ExtendDiagonalSlide', states([7, 31, 34]), 'XIO(Status.State[16]) XIO(Status.State[46]) XIO(Status.State[109])', 0, 1)]);
  R03.push(['', outputRung('q_RetractDiagonalSlide', states([16, 19, 46, 109]), 'XIO(Status.State[7]) XIO(Status.State[31])', 1, 0)]);
  R03.push(['Horizontal Slide Control: extended for the dip, retracted as the diagonal slide returns to the nests', outputRung('q_ExtendHorizontalSlide', states([19, 22, 25, 28]), 'XIO(Status.State[34]) XIO(Status.State[106])', 2, 3)]);
  R03.push(['', outputRung('q_RetractHorizontalSlide', states([34, 106]), 'XIO(Status.State[19])', 3, 2)]);
  R03.push(['Dispenser Slide Control: onto the tube ends for the dwell', outputRung('q_ExtendDispenserSlide', states([22, 25]), 'XIO(Status.State[28]) XIO(Status.State[100])', 4, 5)]);
  R03.push(['', outputRung('q_RetractDispenserSlide', states([28, 100]), 'XIO(Status.State[22])', 5, 4)]);
  SIDES.forEach((s, i) => {
    const n = 6 + i * 2, g = 10 + i * 2;
    R03.push(['Nest Opener ' + s + ' Control: open while the tube ends are out of the nest', outputRung('q_ExtendNestOpener' + s, st(13) + ' XIC(Work' + s + ')', 'XIO(Status.State[37]) XIO(Status.State[112])', n, n + 1)]);
    R03.push(['', outputRung('q_RetractNestOpener' + s, states([37, 112]), '[XIO(Status.State[13]) ,XIO(Work' + s + ') ]', n + 1, n)]);
    R03.push(['Tube Gripper ' + s + ' Control: closed from the nest through the dip, re-commanded from the held memory after a stop', outputRung('q_CloseTubeGripper' + s, '[' + st(10) + ' XIC(Work' + s + ') ,XIC(HoldingTube' + s + ') XIO(Status.State[103]) ]', 'XIO(Status.State[43]) XIO(Status.State[103])', g, g + 1)]);
    R03.push(['', outputRung('q_OpenTubeGripper' + s, states([43, 103]), '[XIO(Status.State[10]) ,XIO(Work' + s + ') ]', g + 1, g)]);
  });
  R03.push(['Station Performance per nest side', perf('Upstream')], ['', perf('Downstream')]);

  const A = 'AlarmONS.';
  const R20 = [
    [alarms[0], H.deviceAlarm(0, 'Lockout', 'q_ExtendDiagonalSlide', 'DiagonalSlideExtended', 'AlarmTimerDiagonalSlideExtended', A + 0)],
    [alarms[1], H.deviceAlarm(1, 'Lockout', 'q_RetractDiagonalSlide', 'DiagonalSlideRetracted', 'AlarmTimerDiagonalSlideRetracted', A + 1)],
    [alarms[2], H.deviceAlarm(2, 'Lockout', 'q_ExtendHorizontalSlide', 'HorizontalSlideExtended', 'AlarmTimerHorizontalSlideExtended', A + 2)],
    [alarms[3], H.deviceAlarm(3, 'Lockout', 'q_ExtendDispenserSlide', 'DispenserSlideExtended', 'AlarmTimerDispenserSlideExtended', A + 3)],
    [alarms[4], H.deviceAlarm(4, 'Lockout', 'q_RetractDispenserSlide', 'DispenserSlideRetracted', 'AlarmTimerDispenserSlideRetracted', A + 4)],
    [alarms[5], H.misconfiguredAlarm(5, 'Lockout', 'q_ExtendDispenserSlide', 'q_RetractDispenserSlide', 'i_DispenserSlideExtended', 'i_DispenserSlideRetracted', 'AlarmTimerDispenserSlideMisconfigured', A + 5)],
    [alarms[6], H.deviceAlarm(6, 'LockoutUpstream', 'q_ExtendNestOpenerUpstream', 'NestOpenerUpstreamExtended', 'AlarmTimerNestOpenerUpstreamExtended', A + 6)],
    [alarms[7], H.deviceAlarm(7, 'LockoutDownstream', 'q_ExtendNestOpenerDownstream', 'NestOpenerDownstreamExtended', 'AlarmTimerNestOpenerDownstreamExtended', A + 7)],
    [alarms[8], H.deviceAlarm(8, 'LockoutUpstream', 'q_RetractNestOpenerUpstream', 'NestOpenerUpstreamRetracted', 'AlarmTimerNestOpenerUpstreamRetracted', A + 8)],
    [alarms[9], H.deviceAlarm(9, 'LockoutDownstream', 'q_RetractNestOpenerDownstream', 'NestOpenerDownstreamRetracted', 'AlarmTimerNestOpenerDownstreamRetracted', A + 9)],
    [alarms[10], waitAlarm(10, [19], 10000, 'XIC(WorkUpstream) XIO(DryRunUpstream) XIO(DispenseReadyUpstream) ', A + 10)],
    [alarms[11], waitAlarm(11, [19], 10000, 'XIC(WorkDownstream) XIO(DryRunDownstream) XIO(DispenseReadyDownstream) ', A + 11)],
    [alarms[12], waitAlarm(12, [28], 10000, 'XIC(WorkUpstream) XIO(DryRunUpstream) XIO(DipCompleteUpstream) ', A + 12)],
    [alarms[13], waitAlarm(13, [28], 10000, 'XIC(WorkDownstream) XIO(DryRunDownstream) XIO(DipCompleteDownstream) ', A + 13)],
    [alarms[14], warnAlarm(14, 'XIC(' + C.IDX + 'q_WaitStationsComplete)XIC(CycleStationBUpstream)XIC(' + trk('Upstream', 'Failure') + ')EQ(' + NEST('Upstream') + '.PartStatus.FailureType,31)', A + 14)],
    [alarms[15], warnAlarm(15, 'XIC(' + C.IDX + 'q_WaitStationsComplete)XIC(CycleStationBDownstream)XIC(' + trk('Downstream', 'Failure') + ')EQ(' + NEST('Downstream') + '.PartStatus.FailureType,31)', A + 15)],
    [alarms[16], warnAlarm(16, st(43) + 'XIC(WorkUpstream)EQ(' + NEST('Upstream') + '.PartStatus.FailureType,32)', A + 16)],
    [alarms[17], warnAlarm(17, st(43) + 'XIC(WorkDownstream)EQ(' + NEST('Downstream') + '.PartStatus.FailureType,32)', A + 17)],
    [alarms[18], sealedAlarm(18, 'GT(ConsecFails.Count,ConsecFails.Setpoint)', A + 18)],
    ['', 'XIC(Alarm[18].Active)MOVE(0,ConsecFails.Count);'],
    ...C.r20Tail(false),
  ];
  return { PROG, xml: H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 }, { name: 'R20_Alarms', rungs: R20 }]) };
}
module.exports = { PROG, build };
