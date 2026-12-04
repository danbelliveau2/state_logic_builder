'use strict';
// L2_S11_MacaroniLoadPNP — two pneumatic heads on a shared X axis pick macaroni from the pallets on the transfer conveyor (Pick A / Pick B
// passes) and place them into the dial nests at Place. Form: 1163 L2_S10 (Jason-corrected two-head servo PNP with per-side tracking) +
// S05_ServoPNP one axis + S03_PartLoad pneumatics (Z one sensor + delay, rotary two sensors, nest opener one sensor + delay, gripper delay)
// + the S04_SpikePNP Initialized / re-entry form (0.18.1, Jason 2026-12-02: initialization runs only with no part gripped and parks X at
// Pick A; a held part keeps its gripper closed, Initialized is true at once and state 4 re-enters the sequence by position).
// Jason 2026-12-01 / 12-02: rotary retracted = pick orientation; the nest opener rides the head (extends at the pick after the grippers close,
// retracts at Place before they open); ActuatorsSafe = both Z retracted OR X at Pick A / Pick B; a nest with no part in its pallet fails 111
// and idles; PickPassB cleared at 100 and 127; consecutive failures (S04 ConsecFails form) on failure 111; p_PartsPicked tells the
// transfer conveyor the pallets are done. Jason 2026-12-03 (0.18.1 return): the state-4 re-entry branches also wait on
// q_WaitStationsComplete; ConsecFails adds once on its own rung from either head's Failure bit, not inside the state-7 fail rung.
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const V = require('../s4/servo.cjs');
const { st, states, outputRung, waitAlarm, warnAlarm } = H;

const PROG = 'L2_S11_MacaroniLoadPNP', TC = '\\TC_PalletPick.';
const SIDES = ['Upstream', 'Downstream'], AB = { Upstream: 'A', Downstream: 'B' };
const NEST = (s) => '\\L2_Tracking.p_Data.Nest[NestNumCurrent' + s + ']';
const trk = (s, bit) => NEST(s) + '.PartStatus.Station[StaNum].' + bit;
const working = (s, cond) => '[XIO(Work' + s + ') ,' + cond + ' ]';
const everyHead = (fn) => SIDES.map((s) => working(s, fn(s))).join('');
const held = (s, cond) => '[XIO(HoldingPart' + s + ') ,' + cond + ' ]';
const everyHeld = (fn) => SIDES.map((s) => held(s, fn(s))).join('');
const anyHeld = (fn) => '[' + SIDES.map((s) => 'XIC(HoldingPart' + s + ') ' + fn(s)).join(' ,') + ' ]';
const bothZUp = 'XIC(ZAxisUpstreamRetracted)XIC(ZAxisDownstreamRetracted)';
const anyZDown = '[XIO(ZAxisUpstreamRetracted) ,XIO(ZAxisDownstreamRetracted) ]';
const CC = 43; // cycle complete

function build({ S01, S04, S05, TRK, PREFIX, STA, STAPRE }) {
  const stateComments = { ...C.baseStates,
    4: 'Wait For Index And Pallets', 7: 'Z Axes Down To Pick', 10: 'Close Grippers', 13: 'Extend Nest Openers', 16: 'Z Axes Up', 19: 'Rotate To Place', 22: 'X Axis To Place', 25: 'Z Axes Down To Place',
    28: 'Retract Nest Openers', 31: 'Open Grippers', 34: 'Z Axes Up', 37: 'Rotate To Pick', 40: 'X Axis To Next Pick', [CC]: 'Cycle Complete',
    100: 'Initialization Z Axes Up', 103: 'Initialization Retract Nest Openers', 106: 'Initialization Rotaries To Pick', 109: 'Initialization X Axis To Pick A' };
  const alarms = ['Waiting For Pallets At The Pick',
    'Waiting For Z Upstream To Extend', 'Waiting For Z Downstream To Extend', 'Waiting For Z Upstream To Retract', 'Waiting For Z Downstream To Retract',
    'Waiting For Rotary Upstream To Place', 'Waiting For Rotary Downstream To Place', 'Waiting For Rotary Upstream To Pick', 'Waiting For Rotary Downstream To Pick',
    'Rotary Upstream Sensors/Outputs Misconfigured', 'Rotary Downstream Sensors/Outputs Misconfigured',
    'Waiting For Nest Opener Upstream To Extend', 'Waiting For Nest Opener Downstream To Extend', 'Waiting For Nest Opener Upstream To Retract', 'Waiting For Nest Opener Downstream To Retract',
    'Waiting For X Axis At Place', 'Waiting For X Axis At Pick',
    'Nest Upstream Idle, No Part In Pallet', 'Nest Downstream Idle, No Part In Pallet', 'Consecutive Load Failures'];
  const AX = [['XAxis', 'X Axis']];
  const servo = V.servoAlarms(AX);
  const xr = [['XAxisPickA', 0, 5, 'At Pick A Position'], ['XAxisPickB', 1, 5, 'At Pick B Position'], ['XAxisPlace', 2, 5, 'At Place Position']];

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, servo.list),
    ...V.servoTags(S01, S05, 'XAxis', { label: 'X Axis', positions: [0, 0, 0], ranges: xr }),
    ...SIDES.flatMap((s) => [H.boolTag('i_ZAxis' + s + 'Retracted', { usage: 'Input', desc: 'Z ' + s + ' Retracted' }),
      H.boolTag('i_Rotary' + s + 'Extended', { usage: 'Input', desc: 'Rotary ' + s + ' At Place' }), H.boolTag('i_Rotary' + s + 'Retracted', { usage: 'Input', desc: 'Rotary ' + s + ' At Pick' }),
      H.boolTag('i_NestOpener' + s + 'Retracted', { usage: 'Input', desc: 'Opener ' + s + ' Retracted' })]),
    ...SIDES.flatMap((s) => [H.boolTag('q_ExtendZAxis' + s, { usage: 'Output', desc: 'Extend Z ' + s }), H.boolTag('q_RetractZAxis' + s, { usage: 'Output', desc: 'Retract Z ' + s }),
      H.boolTag('q_ExtendRotary' + s, { usage: 'Output', desc: 'Rotary ' + s + ' To Place' }), H.boolTag('q_RetractRotary' + s, { usage: 'Output', desc: 'Rotary ' + s + ' To Pick' }),
      H.boolTag('q_ExtendNestOpener' + s, { usage: 'Output', desc: 'Extend Opener ' + s }), H.boolTag('q_RetractNestOpener' + s, { usage: 'Output', desc: 'Retract Opener ' + s }),
      H.boolTag('q_CloseGripper' + s, { usage: 'Output', desc: 'Close Gripper ' + s }), H.boolTag('q_OpenGripper' + s, { usage: 'Output', desc: 'Open Gripper ' + s })]),
    H.boolTag('q_ActuatorsSafe', { usage: 'Output', desc: 'Actuators Safe For Index' }), H.boolTag('q_StationComplete', { usage: 'Output' }), H.boolTag('q_Pause', { usage: 'Output' }),
    H.boolTag('p_PnpClearOfPick', { usage: 'Public', desc: 'Clear Of The Pick Positions' }), H.boolTag('p_PartsPicked', { usage: 'Public', desc: 'Pallets Picked' }),
    // tracking per nest side (S10 form)
    H.boolTag('SingleCycle'), H.boolTag('SingleDisableTracking'), H.dintTag('StaNumPreUpstream', 0), H.dintTag('StaNumPreDownstream', 0), H.copyTag(TRK, 'ZeroPartAssyStat', 'ZeroPartAssyStat'),
    ...SIDES.flatMap((s) => [H.dintTag('NestNumCurrent' + s, 0), H.dintTag('NestNumIncoming' + s, 0), H.boolTag('CycleStationA' + s), H.boolTag('CycleStationB' + s), H.boolTag('Lockout' + s), H.boolTag('DryRun' + s),
      H.boolTag('Work' + s), H.boolTag('HoldingPart' + s), H.copyTag(S05, 'SingleResetDelay', 'SingleResetDelay' + s), H.copyTag(S05, 'StationPerformance', 'StationPerformance' + s)]),
    H.boolTag('Holding'), H.boolTag('PickPassB'), H.copyTag(S04, 'ConsecFails', 'ConsecFails'),
    // pallet handshakes
    ...SIDES.map((s) => H.boolTag('PalletReady' + s)), H.boolTag('PickSafeForPnp'),
    // pneumatics per head
    ...SIDES.flatMap((s) => [H.boolTag('ZAxis' + s + 'Retracted'), H.boolTag('ZAxis' + s + 'Extended'), H.timerTag('ZAxis' + s + 'ExtendedDelay', 300, 'Z ' + s + ' Extend Delay'),
      H.boolTag('Rotary' + s + 'Extended'), H.boolTag('Rotary' + s + 'Retracted'),
      H.boolTag('NestOpener' + s + 'Retracted'), H.boolTag('NestOpener' + s + 'Extended'), H.timerTag('NestOpener' + s + 'ExtendedDelay', 100, 'Opener ' + s + ' Extend Delay'),
      H.boolTag('Gripper' + s + 'Closed'), H.boolTag('Gripper' + s + 'Opened'), H.timerTag('CloseGripper' + s + 'Delay', 100, 'Gripper ' + s + ' Close Delay'), H.timerTag('OpenGripper' + s + 'Delay', 100, 'Gripper ' + s + ' Open Delay'),
      H.alarmTimerTag('AlarmTimerZAxis' + s + 'Extended'), H.alarmTimerTag('AlarmTimerZAxis' + s + 'Retracted'),
      H.alarmTimerTag('AlarmTimerRotary' + s + 'Extended'), H.alarmTimerTag('AlarmTimerRotary' + s + 'Retracted'), H.alarmTimerTag('AlarmTimerRotary' + s + 'Misconfigured'),
      H.timerTag('AlarmTimerNestOpener' + s + 'Extended', 1000, 'Alarm Timer'), H.timerTag('AlarmTimerNestOpener' + s + 'Retracted', 1000, 'Alarm Timer')]),
    H.dintCommentTag('HMI_Momentary', SIDES.flatMap((s, i) => [[i * 8, 'Extend Z ' + s], [i * 8 + 1, 'Retract Z ' + s], [i * 8 + 2, 'Rotary ' + s + ' To Place'], [i * 8 + 3, 'Rotary ' + s + ' To Pick'],
      [i * 8 + 4, 'Extend Nest Opener ' + s], [i * 8 + 5, 'Retract Nest Opener ' + s], [i * 8 + 6, 'Close Gripper ' + s], [i * 8 + 7, 'Open Gripper ' + s]])),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R04_XAxisServo,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Nest & Station Numbers', '[MOVE(' + STA + ',StaNum) MOVE(' + STAPRE + ',StaNumPreUpstream) MOVE(' + STAPRE + ',StaNumPreDownstream) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNumA,NestNumCurrentUpstream) MOVE(\\L2_Tracking.p_Data.Station[' + STAPRE + '].NestNumA,NestNumIncomingUpstream) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNumB,NestNumCurrentDownstream) MOVE(\\L2_Tracking.p_Data.Station[' + STAPRE + '].NestNumB,NestNumIncomingDownstream) ];'],
    ['Pallet handshakes from the transfer conveyor', 'XIC(' + TC + 'p_PalletReadyUpstream)OTE(PalletReadyUpstream);'],
    ['', 'XIC(' + TC + 'p_PalletReadyDownstream)OTE(PalletReadyDownstream);'],
    ['', 'XIC(' + TC + 'p_PickSafeForPnp)OTE(PickSafeForPnp);'],
  ];
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Z axes: retracted sensor, extended by delay' : '', 'XIC(i_ZAxis' + s + 'Retracted)XIC(q_RetractZAxis' + s + ')XIO(q_ExtendZAxis' + s + ')OTE(ZAxis' + s + 'Retracted);']);
    R01.push(['', 'XIO(i_ZAxis' + s + 'Retracted)XIC(q_ExtendZAxis' + s + ')XIO(q_RetractZAxis' + s + ')TON(ZAxis' + s + 'ExtendedDelay,?,?)XIC(ZAxis' + s + 'ExtendedDelay.DN)OTE(ZAxis' + s + 'Extended);']);
  });
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Rotary actuators: two sensors, extended = place orientation, retracted = pick orientation' : '', 'XIC(i_Rotary' + s + 'Extended)XIO(i_Rotary' + s + 'Retracted)XIC(q_ExtendRotary' + s + ')XIO(q_RetractRotary' + s + ')OTE(Rotary' + s + 'Extended);']);
    R01.push(['', 'XIC(i_Rotary' + s + 'Retracted)XIO(i_Rotary' + s + 'Extended)XIC(q_RetractRotary' + s + ')XIO(q_ExtendRotary' + s + ')OTE(Rotary' + s + 'Retracted);']);
  });
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Nest openers: retracted sensor, extended by delay' : '', 'XIC(i_NestOpener' + s + 'Retracted)XIC(q_RetractNestOpener' + s + ')XIO(q_ExtendNestOpener' + s + ')OTE(NestOpener' + s + 'Retracted);']);
    R01.push(['', 'XIO(i_NestOpener' + s + 'Retracted)XIC(q_ExtendNestOpener' + s + ')XIO(q_RetractNestOpener' + s + ')TON(NestOpener' + s + 'ExtendedDelay,?,?)XIC(NestOpener' + s + 'ExtendedDelay.DN)OTE(NestOpener' + s + 'Extended);']);
  });
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Grippers: commanded state plus delay' : '', 'XIC(q_CloseGripper' + s + ')XIO(q_OpenGripper' + s + ')TON(CloseGripper' + s + 'Delay,?,?)XIC(CloseGripper' + s + 'Delay.DN)OTE(Gripper' + s + 'Closed);']);
    R01.push(['', 'XIC(q_OpenGripper' + s + ')XIO(q_CloseGripper' + s + ')TON(OpenGripper' + s + 'Delay,?,?)XIC(OpenGripper' + s + 'Delay.DN)OTE(Gripper' + s + 'Opened);']);
  });
  R01.push(['Holding a part on either head', '[XIC(HoldingPartUpstream) ,XIC(HoldingPartDownstream) ]OTE(Holding);']);
  R01.push(...C.logicInputs({
    sides: ['A', 'B'], dial: true, nestSides: SIDES.map((s) => ({ name: s, ab: AB[s] })),
    // S04 form: empty heads all home at Pick A; a held part keeps its gripper closed and the station is initialized as it stands
    initialized: 'XIC(iq_XAxis.AxisHomedStatus)[XIO(Holding) ' + bothZUp + ' XIC(RotaryUpstreamRetracted) XIC(RotaryDownstreamRetracted) XIC(NestOpenerUpstreamRetracted) XIC(NestOpenerDownstreamRetracted) XIC(GripperUpstreamOpened) XIC(GripperDownstreamOpened) XIC(XAxisPickA.InPos) ,XIC(Holding) [XIO(HoldingPartUpstream) ,XIC(GripperUpstreamClosed) ] [XIO(HoldingPartDownstream) ,XIC(GripperDownstreamClosed) ] ]',
    lockoutRungs: [['Lockout per nest side, station lockout when both', 'XIC(' + C.OP + 'LockoutA)XIO(ManualMode)OTE(LockoutUpstream);'], ['', 'XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(LockoutDownstream);'], ['', 'XIC(LockoutUpstream)XIC(LockoutDownstream)OTE(Lockout);']],
    dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) ,XIC(g_HMI_DryRun) ]OTE(DryRunUpstream);'], ['', '[XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRunDownstream);']],
  }));
  const cycleStation = (s) => '[XIC(' + NEST(s) + '.PartStatus.PartLoaded) [XIC(' + NEST(s) + '.PartStatus.Station[StaNumPre' + s + '].Success) ,XIC(' + NEST(s) + '.PartStatus.Station[StaNumPre' + s + '].Lockout) ] ,XIC(DryRun' + s + ') ][XIO(' + trk(s, 'Attempt') + ') OTE(CycleStationA' + s + ') ,OTE(CycleStationB' + s + ') ];';
  R01.push(['Cycle Station per nest side', cycleStation('Upstream')], ['', cycleStation('Downstream')], ...C.clearMomentary());

  const atX = (n) => 'XIC(XAxis_MAM.PC)XIC(' + n + '.InPos)';
  const atPick = '[XIO(PickPassB) XIC(XAxisPickA.InPos) ,XIC(PickPassB) XIC(XAxisPickB.InPos) ]';
  const movedToPick = '[XIO(PickPassB) XIC(XAxisPickA.InPos) ,XIC(PickPassB) XIC(XAxisPickB.InPos) ]XIC(XAxis_MAM.PC)';
  // re-entry by position with a held part (S04 form); every re-entry branch also waits on the indexer (Jason 2026-12-03, 0.18.1 return)
  const re = (cond) => st(4) + ' XIC(Holding) XIC(' + C.IDX + 'q_WaitStationsComplete) ' + cond;
  const R02 = [
    ...C.r02Head([]),
    ['State 4: Start of sequence, wait for the index with the head over the pick; holding parts it re-enters by the head position', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[' + CC + ']) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Nests on station and pallets ready, lower the working heads to the pallets', st(4) + 'XIO(Holding)XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(WorkUpstream) ,XIC(WorkDownstream) ]XIC(PickSafeForPnp)' + atPick + 'XIC(SS_OK)MOVE(7,Control.StateReg)XIO(SingleDisableTracking)[XIC(WorkUpstream) OTL(' + trk('Upstream', 'Attempt') + ') ,XIC(WorkDownstream) OTL(' + trk('Downstream', 'Attempt') + ') ];'],
    ['State 10: Close the grippers on the parts', st(7) + everyHead((s) => 'XIC(ZAxis' + s + 'Extended)') + 'XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Extend the nest openers', st(10) + everyHead((s) => 'XIC(Gripper' + s + 'Closed)') + 'XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Lift the parts out of the pallets', '[' + st(13) + ' ' + everyHead((s) => 'XIC(NestOpener' + s + 'Extended)') + ' ,' + re(anyZDown + ' XIO(XAxisPlace.InPos)') + ' ]XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Rotate the parts to the place orientation', '[' + st(16) + ' ' + bothZUp + ' ,' + re(bothZUp + ' XIO(XAxisPlace.InPos) ' + anyHeld((s) => 'XIO(Rotary' + s + 'Extended)')) + ' ]XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: X axis carries the parts to the nests', '[' + st(19) + ' ' + everyHead((s) => 'XIC(Rotary' + s + 'Extended)') + ' ,' + re(bothZUp + ' XIO(XAxisPlace.InPos) ' + everyHeld((s) => 'XIC(Rotary' + s + 'Extended)')) + ' ]XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Lower the parts into the nests', '[' + st(22) + ' ' + atX('XAxisPlace') + ' ,' + re(bothZUp + ' XIC(XAxisPlace.InPos)') + ' ]XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Retract the nest openers', '[' + st(25) + ' ' + everyHead((s) => 'XIC(ZAxis' + s + 'Extended)') + ' ,' + re(anyZDown + ' XIC(XAxisPlace.InPos) ' + anyHeld((s) => 'XIC(NestOpener' + s + 'Extended)')) + ' ]XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State 31: Open the grippers', '[' + st(28) + ' ' + everyHead((s) => 'XIC(NestOpener' + s + 'Retracted)') + ' ,' + re(anyZDown + ' XIC(XAxisPlace.InPos) ' + everyHeld((s) => 'XIC(NestOpener' + s + 'Retracted)')) + ' ]XIC(SS_OK)MOVE(31,Control.StateReg);'],
    ['State 34: Parts placed, lift the heads clear of the nests', st(31) + everyHead((s) => 'XIC(Gripper' + s + 'Opened)') + 'XIC(SS_OK)MOVE(34,Control.StateReg)XIO(SingleDisableTracking)[XIC(WorkUpstream) OTL(' + trk('Upstream', 'Success') + ') MOVE(0,ConsecFails.Count) ,XIC(WorkDownstream) OTL(' + trk('Downstream', 'Success') + ') MOVE(0,ConsecFails.Count) ];'],
    ['State 37: Rotate back to the pick orientation', st(34) + bothZUp + 'XIC(SS_OK)MOVE(37,Control.StateReg);'],
    ['State 40: X axis to the next pick (the other pass while the pallets hold parts, Pick A for new pallets)', st(37) + 'XIC(RotaryUpstreamRetracted)XIC(RotaryDownstreamRetracted)XIC(SS_OK)MOVE(40,Control.StateReg);'],
    ['State ' + CC + ': Cycle Complete', st(40) + movedToPick + 'MOVE(' + CC + ',Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, lift both heads and open the grippers (runs only with no part held)', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization retract the nest openers', st(100) + bothZUp + 'XIC(GripperUpstreamOpened)XIC(GripperDownstreamOpened)XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 106: Initialization rotaries to the pick orientation', st(103) + 'XIC(NestOpenerUpstreamRetracted)XIC(NestOpenerDownstreamRetracted)XIC(SS_OK)MOVE(106,Control.StateReg);'],
    ['State 109: Initialization X axis to Pick A', st(106) + 'XIC(RotaryUpstreamRetracted)XIC(RotaryDownstreamRetracted)XIC(SS_OK)MOVE(109,Control.StateReg);'],
    ['State 124: Initialization complete', st(109) + atX('XAxisPickA') + 'MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const perf = (s) => 'XIC(g_MachineBasic.AlwaysOn)StationPerformance(StationPerformance' + s + ',' + trk(s, 'Attempt') + ',' + trk(s, 'Success') + ',g_PresetStationPerformLow,g_PresetStationPerformHigh,\\L2_Tracking.p_Data.Station[StaNum].PerformData.Attempts' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Successes' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Failures' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Efficiency' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.HMIColorStatus' + AB[s] + ');';
  // Work: CycleStationA at state 4 with a pallet for the head, sealed to cycle complete; an attempt without a result (restart) counts (Jason 2026-12-02: the form on every tracked station)
  const work = (s) => '[XIC(Status.State[4]) XIC(CycleStationA' + s + ') XIO(Lockout' + s + ') [XIC(PalletReady' + s + ') ,XIC(DryRun' + s + ') ] ,XIC(Work' + s + ') XIO(Status.State[1]) XIO(Status.State[2]) XIO(Status.State[3]) XIO(Status.State[' + CC + ']) XIO(Status.State[127]) ,XIC(' + trk(s, 'Attempt') + ') XIO(' + trk(s, 'Success') + ') XIO(' + trk(s, 'Failure') + ') XIO(' + trk(s, 'Lockout') + ') XIO(Status.State[' + CC + ']) ]OTE(Work' + s + ');';
  const sideDone = (s) => '[XIO(PalletReady' + s + ') ,XIC(Lockout' + s + ') ,XIC(DryRun' + s + ') ,XIO(CycleStationB' + s + ') ]';
  const R03 = [
    ...C.r03Head('XIC(iq_XAxis.ServoActionStatus)XIC(iq_XAxis.AxisHomedStatus)', ['A', 'B'], true),
    ['Actuators Safe For Index: both heads up, or the X axis over the pallets', '[' + bothZUp + ' ,XIC(iq_XAxis.AxisHomedStatus) CMP(iq_XAxis.ActualPosition > HMI_XAxis.Parameters.Positions[0] - 1) ]OTE(q_ActuatorsSafe);'],
    ['Pause Request To Indexer: waiting for pallets', 'XIC(Alarm[0].Active)OTE(q_Pause);'],
    ['Heads working this cycle: a nest with a part, not locked out, a pallet with parts for it; an attempt without a result (restart) counts', work('Upstream')],
    ['', work('Downstream')],
    ['A nest with a part and no pallet part for it fails and idles while the other head works', st(7) + 'ONS(ONS.5)XIO(SingleDisableTracking)[' + SIDES.map((s) => 'XIC(CycleStationA' + s + ') XIO(Lockout' + s + ') XIO(Work' + s + ') OTL(' + trk(s, 'Failure') + ') MOVE(111,' + NEST(s) + '.PartStatus.FailureType)').join(' ,') + ' ];'],
    // consecutive failures add once, on their own rung, from either head's Failure bit (Jason 2026-12-03, 0.18.1 return)
    ['', '[' + SIDES.map((s) => 'XIC(' + trk(s, 'Failure') + ')').join(' ,') + ' ]ONS(ONS.6)ADD(ConsecFails.Count,1,ConsecFails.Count);'],
    ['Holding a part from the pick until the gripper opens on the nest (kept through every stop)', '[' + st(13) + ' XIC(WorkUpstream) OTL(HoldingPartUpstream) ,[' + st(31) + ' ,XIC(GripperUpstreamOpened) ] OTU(HoldingPartUpstream) ];'],
    ['', '[' + st(13) + ' XIC(WorkDownstream) OTL(HoldingPartDownstream) ,[' + st(31) + ' ,XIC(GripperDownstreamOpened) ] OTU(HoldingPartDownstream) ];'],
    ['Next pick is Pick B while the pallets still hold parts, Pick A once they leave, after a fault or at initialization', '[' + st(40) + ' [XIC(PalletReadyUpstream) ,XIC(PalletReadyDownstream) ] OTL(PickPassB) ,[XIO(PickSafeForPnp) ,' + states([100, 127]) + ' ] OTU(PickPassB) ];'],
    ['Pallets picked: every side has no parts left for it (a locked-out, dry-run or empty-nest side counts), held until the lifts lower', '[' + st(40) + ' ' + sideDone('Upstream') + ' ' + sideDone('Downstream') + ' OTL(p_PartsPicked) ,XIO(PickSafeForPnp) OTU(p_PartsPicked) ];'],
    ['Set Part Tracking If Station Or Side Is Locked Out', 'XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(Status.State[99]) ,XIC(LockoutUpstream) ]XIC(' + NEST('Upstream') + '.PartStatus.PartLoaded)OTL(' + trk('Upstream', 'Lockout') + ');'],
    ['', 'XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(Status.State[99]) ,XIC(LockoutDownstream) ]XIC(' + NEST('Downstream') + '.PartStatus.PartLoaded)OTL(' + trk('Downstream', 'Lockout') + ');'],
    ['Station Complete', 'XIC(' + C.IDX + 'q_WaitStationsComplete)' + SIDES.map((s) => '[XIC(CycleStationB' + s + ') [XIC(' + trk(s, 'Success') + ') ,XIC(' + trk(s, 'Failure') + ') ,XIC(' + trk(s, 'Lockout') + ') ] ,XIO(CycleStationB' + s + ') ]').join('') + 'OTE(q_StationComplete);'],
    ['Handshake to the transfer conveyor: both heads up, or the X axis over the nests', '[' + bothZUp + ' ,XIC(iq_XAxis.AxisHomedStatus) CMP(iq_XAxis.ActualPosition < HMI_XAxis.Parameters.Positions[0] - 50) ]OTE(p_PnpClearOfPick);'],
  ];
  SIDES.forEach((s, i) => {
    const b = i * 8, W = 'Work' + s, HP = 'HoldingPart' + s;
    R03.push(['Z Axis ' + s + ' Control: down at the pallet and at the nest on a working head', outputRung('q_ExtendZAxis' + s, states([7, 25]) + ' XIC(' + W + ')', 'XIO(Status.State[16]) XIO(Status.State[34]) XIO(Status.State[100])', b, b + 1)]);
    R03.push(['', outputRung('q_RetractZAxis' + s, states([16, 34, 100]), '[XIO(Status.State[7]) XIO(Status.State[25]) ,XIO(' + W + ') ]', b + 1, b)]);
    R03.push(['Rotary ' + s + ' Control: to the place orientation with a part, back to pick after the place', outputRung('q_ExtendRotary' + s, st(19) + ' XIC(' + W + ')', 'XIO(Status.State[37]) XIO(Status.State[106])', b + 2, b + 3)]);
    R03.push(['', outputRung('q_RetractRotary' + s, states([37, 106]), '[XIO(Status.State[19]) ,XIO(' + W + ') ]', b + 3, b + 2)]);
    R03.push(['Nest Opener ' + s + ' Control: extended from the pick until the part is in the nest', outputRung('q_ExtendNestOpener' + s, st(13) + ' XIC(' + W + ')', 'XIO(Status.State[28]) XIO(Status.State[103])', b + 4, b + 5)]);
    R03.push(['', outputRung('q_RetractNestOpener' + s, states([28, 103]), '[XIO(Status.State[13]) ,XIO(' + W + ') ]', b + 5, b + 4)]);
    R03.push(['Gripper ' + s + ' Control: closed on the part until it is in the nest, held closed through every stop', outputRung('q_CloseGripper' + s, '[' + st(10) + ' XIC(' + W + ') ,XIC(' + HP + ') XIO(Status.State[100]) ]', 'XIO(Status.State[31]) XIO(Status.State[100])', b + 6, b + 7)]);
    R03.push(['', outputRung('q_OpenGripper' + s, states([31, 100]), '[XIO(Status.State[10]) ,XIO(' + W + ') ]', b + 7, b + 6)]);
  });
  R03.push(['Station Performance per nest side', perf('Upstream')], ['', perf('Downstream')]);

  const R04 = V.servoRoutine('XAxis', {
    permissive: bothZUp,
    manual: ['PickA', 'PickB', 'Place'],
    autoComment: 'Auto Mode - 0 Pick A, 1 Pick B, 2 Place',
    auto: [V.autoBranch('XAxis', [22], 2), '[' + st(40) + ' XIO(PickPassB) ,' + st(109) + ' ] MOVE(HMI_XAxis.Parameters.Positions[0],XAxisMotionParameters.Position)',
      st(40) + ' XIC(PickPassB) MOVE(HMI_XAxis.Parameters.Positions[1],XAxisMotionParameters.Position)'].join(' ,'),
    mamGate: states([22, 40, 109]), ranges: xr,
  });

  const A = 'AlarmONS.';
  const pickNotDone = '[XIO(PickPassB) XIO(XAxisPickA.InPos) ,XIC(PickPassB) XIO(XAxisPickB.InPos) ]';
  const R20 = [
    ...servo.rungs,
    [alarms[0], warnAlarm(0, st(4) + 'XIO(Holding)XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(CycleStationAUpstream) ,XIC(CycleStationADownstream) ][XIO(WorkUpstream) XIO(WorkDownstream) ,XIO(PickSafeForPnp) ]MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], H.deviceAlarm(1, 'LockoutUpstream', 'q_ExtendZAxisUpstream', 'ZAxisUpstreamExtended', 'AlarmTimerZAxisUpstreamExtended', A + 1)],
    [alarms[2], H.deviceAlarm(2, 'LockoutDownstream', 'q_ExtendZAxisDownstream', 'ZAxisDownstreamExtended', 'AlarmTimerZAxisDownstreamExtended', A + 2)],
    [alarms[3], H.deviceAlarm(3, 'LockoutUpstream', 'q_RetractZAxisUpstream', 'ZAxisUpstreamRetracted', 'AlarmTimerZAxisUpstreamRetracted', A + 3)],
    [alarms[4], H.deviceAlarm(4, 'LockoutDownstream', 'q_RetractZAxisDownstream', 'ZAxisDownstreamRetracted', 'AlarmTimerZAxisDownstreamRetracted', A + 4)],
    [alarms[5], H.deviceAlarm(5, 'LockoutUpstream', 'q_ExtendRotaryUpstream', 'RotaryUpstreamExtended', 'AlarmTimerRotaryUpstreamExtended', A + 5)],
    [alarms[6], H.deviceAlarm(6, 'LockoutDownstream', 'q_ExtendRotaryDownstream', 'RotaryDownstreamExtended', 'AlarmTimerRotaryDownstreamExtended', A + 6)],
    [alarms[7], H.deviceAlarm(7, 'LockoutUpstream', 'q_RetractRotaryUpstream', 'RotaryUpstreamRetracted', 'AlarmTimerRotaryUpstreamRetracted', A + 7)],
    [alarms[8], H.deviceAlarm(8, 'LockoutDownstream', 'q_RetractRotaryDownstream', 'RotaryDownstreamRetracted', 'AlarmTimerRotaryDownstreamRetracted', A + 8)],
    [alarms[9], H.misconfiguredAlarm(9, 'LockoutUpstream', 'q_RetractRotaryUpstream', 'q_ExtendRotaryUpstream', 'i_RotaryUpstreamExtended', 'i_RotaryUpstreamRetracted', 'AlarmTimerRotaryUpstreamMisconfigured', A + 9)],
    [alarms[10], H.misconfiguredAlarm(10, 'LockoutDownstream', 'q_RetractRotaryDownstream', 'q_ExtendRotaryDownstream', 'i_RotaryDownstreamExtended', 'i_RotaryDownstreamRetracted', 'AlarmTimerRotaryDownstreamMisconfigured', A + 10)],
    [alarms[11], H.deviceAlarm(11, 'LockoutUpstream', 'q_ExtendNestOpenerUpstream', 'NestOpenerUpstreamExtended', 'AlarmTimerNestOpenerUpstreamExtended', A + 11)],
    [alarms[12], H.deviceAlarm(12, 'LockoutDownstream', 'q_ExtendNestOpenerDownstream', 'NestOpenerDownstreamExtended', 'AlarmTimerNestOpenerDownstreamExtended', A + 12)],
    [alarms[13], H.deviceAlarm(13, 'LockoutUpstream', 'q_RetractNestOpenerUpstream', 'NestOpenerUpstreamRetracted', 'AlarmTimerNestOpenerUpstreamRetracted', A + 13)],
    [alarms[14], H.deviceAlarm(14, 'LockoutDownstream', 'q_RetractNestOpenerDownstream', 'NestOpenerDownstreamRetracted', 'AlarmTimerNestOpenerDownstreamRetracted', A + 14)],
    [alarms[15], waitAlarm(15, [22], 10000, 'XIO(XAxisPlace.InPos) ', A + 15)],
    [alarms[16], waitAlarm(16, [40, 109], 10000, '[' + st(40) + ' ' + pickNotDone + ' ,' + st(109) + ' XIO(XAxisPickA.InPos) ] ', A + 16)],
    [alarms[17], warnAlarm(17, st(7) + 'XIC(CycleStationAUpstream)XIO(LockoutUpstream)XIO(WorkUpstream)', A + 17)],
    [alarms[18], warnAlarm(18, st(7) + 'XIC(CycleStationADownstream)XIO(LockoutDownstream)XIO(WorkDownstream)', A + 18)],
    [alarms[19], H.sealedAlarm(19, 'GT(ConsecFails.Count,ConsecFails.Setpoint)', A + 19)],
    ['', 'XIC(Alarm[19].Active)MOVE(0,ConsecFails.Count);'],
    ...C.r20Tail(true),
  ];
  return H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 },
    { name: 'R04_XAxisServo', rungs: R04 }, { name: 'R20_Alarms', rungs: R20 }]);
}
module.exports = { PROG, CC, build };
