'use strict';
// TC_UnloadPNP — one pneumatic head on a servo X axis takes two inspected macaroni out of the vision station and loads them into the
// pallet raised at the transfer conveyor's place end; a failed part goes to the reject bin, the good one of a pass / fail pair is kept in
// the storage fixture and picked back up next time so a pallet always receives two good parts.
// Form: L2_S11_MacaroniLoadPNP with one head and no tracking (S05_ServoPNP one axis + S03_PartLoad pneumatics: Z one sensor + delay,
// nest opener one sensor + delay, two sensorless gripper sets by delay) + the S04_SpikePNP Initialized / re-entry form (initialization
// runs only with no part held and parks the head at Reject; a held part keeps its gripper closed and state 4 re-enters by what is held)
// + the TC_PalletPlace self-actuated block (StaNum 11 OpStatus reads, no tracking writes, L2_S01 photoeye debounce).
// Jason 2026-12-01 (asks 1-7e): inspection complete = Passed or Failed per part, the bits hold until the PNP lifts out; five X positions
// Pick, Reject, Storage A, Storage B, Place; the nest opener unlocks the pallet nests and the storage fixture - retracted at Pick, extends
// while X travels, Z down, opener retracts, grippers open, Z up; rejects open at height over the bin; safe for the robot = parked at a
// known position other than Pick with Z retracted, the wait is at Reject; with no pallet ready the head picks anyway and waits at Place;
// after a place the head goes straight to Pick when parts are ready and the robot is clear, else to Reject.
// Jason 2026-12-03: a cross-program handshake is a direct reference to the other program's public parameter in R01.
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const V = require('../s4/servo.cjs');
const B = require('./belt.cjs');
const { st, states, outputRung, waitAlarm, warnAlarm } = H;

const PROG = 'TC_UnloadPNP', PLACE = '\\TC_PalletPlace.';
const CC = 37;
const GR = ['A', 'B'];
const bothGoodHeld = 'XIC(HoldingA)XIC(GoodA)XIC(HoldingB)XIC(GoodB)';
const anyBadHeld = '[XIC(HoldingA) XIC(BadA) ,XIC(HoldingB) XIC(BadB) ]';
const oneGoodHeld = '[XIC(HoldingA) XIC(GoodA) XIO(HoldingB) ,XIC(HoldingB) XIC(GoodB) XIO(HoldingA) ]';
const noneHeld = 'XIO(HoldingA)XIO(HoldingB)';
const ready = 'XIC(InspectionComplete)XIC(RobotClear)';
const notReady = '[XIO(InspectionComplete) ,XIO(RobotClear) ]';
const atX = (n) => 'XIC(XAxis_MAM.PC)XIC(' + n + '.InPos)';
const atStorage = '[XIO(StorageGripperB) XIC(XAxisStorageA.InPos) ,XIC(StorageGripperB) XIC(XAxisStorageB.InPos) ]XIC(XAxis_MAM.PC)';
const zUpHeld = '[' + st(16) + ' ,' + st(4) + ' XIC(Holding) ]XIC(ZAxisRetracted)';
const zUpHeldIn = '[' + st(16) + ' ,' + st(4) + ' XIC(Holding) ] XIC(ZAxisRetracted)'; // inside an outer branch (Studio's spacing)
const rejectDone = st(43) + ' XIO(BadA) XIO(BadB)';
const sel = (g) => (g === 'A' ? 'XIO' : 'XIC') + '(StorageGripperB)';

// VISION (2026-12-07, Jason ask 86 / 88): the vision station's prefix ('\TC_MacaroniVerify.'); given, the four i_Vision inputs go and
// R01 reads its p_VisionPassed / Failed publics (the TC_PalletPlace precedent of 2026-12-03) into PassedA / FailedA / PassedB / FailedB;
// R03 uses the local bits (0.21.1 return, 2026-12-08: a \Program. reference lives in R01_Inputs only)
function build({ S01, S05, PREFIX, STA, VISION }) {
  const vis = (n) => (VISION ? VISION + 'p_' : 'i_') + n;
  const res = (n, g) => (VISION ? n + g : 'i_Vision' + n + g);
  const stateComments = { ...C.baseStates,
    4: 'Wait At Reject For Inspection', 7: 'X Axis To Pick', 10: 'Z Axis Down To Pick', 13: 'Close Grippers', 16: 'Z Axis Up',
    19: 'X Axis To Place', 22: 'Z Axis Down To Place', 25: 'Retract Nest Opener', 28: 'Open Grippers', 31: 'Z Axis Up', 34: 'X Axis To Reject', [CC]: 'Cycle Complete',
    40: 'X Axis To Reject Bin', 43: 'Open Failed Grippers',
    46: 'X Axis To Store The Part', 49: 'Z Axis Down To Storage', 52: 'Retract Nest Opener', 55: 'Open Gripper In Storage', 58: 'Z Axis Up', 61: 'X Axis To Reject',
    64: 'X Axis To Take The Part', 67: 'Z Axis Down To Storage', 70: 'Close Gripper In Storage', 73: 'Z Axis Up',
    100: 'Initialization Z Axis Up', 103: 'Initialization Retract Nest Opener', 106: 'Initialization X Axis To Reject' };
  const alarms = ['Waiting For Inspection Results', 'Waiting For Robot Clear Of Vision Station',
    'Waiting For Z Axis To Extend', 'Waiting For Z Axis To Retract', 'Waiting For Nest Opener To Extend', 'Waiting For Nest Opener To Retract',
    'Waiting For X Axis At Pick', 'Waiting For X Axis At Place', 'Waiting For Pallet At The Place', 'Waiting For X Axis At Reject', 'Waiting For X Axis At Storage'];
  const AX = [['XAxis', 'X Axis']];
  const servo = V.servoAlarms(AX);
  const xr = [['XAxisPick', 0, 5, 'At Pick Position'], ['XAxisReject', 1, 5, 'At Reject Position'], ['XAxisStorageA', 2, 5, 'At Storage A Position'], ['XAxisStorageB', 3, 5, 'At Storage B Position'], ['XAxisPlace', 4, 5, 'At Place Position']];

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, servo.list),
    ...V.servoTags(S01, S05, 'XAxis', { label: 'X Axis', positions: [0, 0, 0, 0, 0], ranges: xr }),
    H.boolTag('i_ZAxisRetracted', { usage: 'Input', desc: 'Z Axis Retracted' }), H.boolTag('i_NestOpenerRetracted', { usage: 'Input', desc: 'Nest Opener Retracted' }), H.boolTag('i_PartInStorage', { usage: 'Input', desc: 'Part In Storage Fixture' }),
    ...(VISION ? GR.flatMap((g) => [H.boolTag('Passed' + g), H.boolTag('Failed' + g)]) : GR.flatMap((g) => [H.boolTag('i_VisionPassed' + g, { usage: 'Input', desc: 'Vision Part ' + g + ' Passed' }), H.boolTag('i_VisionFailed' + g, { usage: 'Input', desc: 'Vision Part ' + g + ' Failed' })])),
    H.boolTag('i_RobotClearOfVisionStation', { usage: 'Input', desc: 'Robot Clear Of Vision Station' }),
    H.boolTag('q_ExtendZAxis', { usage: 'Output', desc: 'Extend Z Axis' }), H.boolTag('q_RetractZAxis', { usage: 'Output', desc: 'Retract Z Axis' }),
    H.boolTag('q_ExtendNestOpener', { usage: 'Output', desc: 'Extend Nest Opener' }), H.boolTag('q_RetractNestOpener', { usage: 'Output', desc: 'Retract Nest Opener' }),
    ...GR.flatMap((g) => [H.boolTag('q_CloseGripper' + g, { usage: 'Output', desc: 'Close Gripper ' + g }), H.boolTag('q_OpenGripper' + g, { usage: 'Output', desc: 'Open Gripper ' + g })]),
    H.boolTag('q_ClearOfVisionStation', { usage: 'Output', desc: 'Clear Of Vision Station' }),
    H.boolTag('p_PalletLoaded', { usage: 'Public', desc: 'Pallet Loaded' }), H.boolTag('p_PnpClearOfPlace', { usage: 'Public', desc: 'Clear Of The Place' }),
    // handshakes in
    H.boolTag('PalletReadyForPlace'), H.boolTag('PlaceSafeForPnp'), H.boolTag('ResultA'), H.boolTag('ResultB'), H.boolTag('InspectionComplete'), H.boolTag('RobotClear'),
    ...B.debounceTags(S01, 'PartInStorage', 'Part In Storage Fixture'),
    // memories
    ...GR.flatMap((g) => [H.boolTag('Holding' + g, { desc: 'Gripper ' + g + ' Holds A Part' }), H.boolTag('Bad' + g, { desc: 'Gripper ' + g + ' Holds A Failed Part' }), H.boolTag('Good' + g, { desc: 'Gripper ' + g + ' Holds A Passed Part' })]),
    H.boolTag('Holding'), H.boolTag('StorageGripperB', { desc: 'Gripper B Works The Fixture' }), H.boolTag('DryRun'),
    // pneumatics
    H.boolTag('ZAxisRetracted'), H.boolTag('ZAxisExtended'), H.timerTag('ZAxisExtendedDelay', 300, 'Z Axis Extend Delay'),
    H.boolTag('NestOpenerRetracted'), H.boolTag('NestOpenerExtended'), H.timerTag('NestOpenerExtendedDelay', 100, 'Opener Extend Delay'),
    ...GR.flatMap((g) => [H.boolTag('Gripper' + g + 'Closed'), H.boolTag('Gripper' + g + 'Opened'), H.timerTag('CloseGripper' + g + 'Delay', 100, 'Gripper ' + g + ' Close Delay'), H.timerTag('OpenGripper' + g + 'Delay', 100, 'Gripper ' + g + ' Open Delay')]),
    H.alarmTimerTag('AlarmTimerZAxisExtended'), H.alarmTimerTag('AlarmTimerZAxisRetracted'), H.timerTag('AlarmTimerNestOpenerExtended', 1000, 'Alarm Timer'), H.timerTag('AlarmTimerNestOpenerRetracted', 1000, 'Alarm Timer'),
    H.dintCommentTag('HMI_Momentary', [[0, 'Extend Z Axis'], [1, 'Retract Z Axis'], [2, 'Extend Nest Opener'], [3, 'Retract Nest Opener'], [4, 'Close Gripper A'], [5, 'Open Gripper A'], [6, 'Close Gripper B'], [7, 'Open Gripper B']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R04_XAxisServo,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Station Number', 'MOVE(' + STA + ',StaNum);'],
    ['Pallet place end: a pallet raised for the load, nothing moving at the place', 'XIC(' + PLACE + 'p_PalletReadyForPlace)OTE(PalletReadyForPlace);'],
    ['', 'XIC(' + PLACE + 'p_PlaceSafeForPnp)OTE(PlaceSafeForPnp);'],
    ['Vision station: a part is inspected once it has passed or failed, the robot is clear of the station', '[XIC(' + vis('VisionPassedA') + ') ,XIC(' + vis('VisionFailedA') + ') ]OTE(ResultA);'],
    ['', '[XIC(' + vis('VisionPassedB') + ') ,XIC(' + vis('VisionFailedB') + ') ]OTE(ResultB);'],
    ['', 'XIC(ResultA)XIC(ResultB)OTE(InspectionComplete);'],
    ...(VISION ? GR.flatMap((g) => [['', 'XIC(' + VISION + 'p_VisionPassed' + g + ')OTE(Passed' + g + ');'], ['', 'XIC(' + VISION + 'p_VisionFailed' + g + ')OTE(Failed' + g + ');']]) : []),
    ['', 'XIC(i_RobotClearOfVisionStation)OTE(RobotClear);'],
    ['Storage fixture sensor', B.debounce('PartInStorage')],
    ['Z axis: retracted sensor, extended by delay', B.oneSensorNear('ZAxis')],
    ['', B.oneSensorFar('ZAxis')],
    ['Nest opener: retracted sensor, extended by delay', B.oneSensorNear('NestOpener')],
    ['', B.oneSensorFar('NestOpener')],
  ];
  GR.forEach((g, i) => {
    R01.push([i === 0 ? 'Grippers: commanded state plus delay' : '', 'XIC(q_CloseGripper' + g + ')XIO(q_OpenGripper' + g + ')TON(CloseGripper' + g + 'Delay,?,?)XIC(CloseGripper' + g + 'Delay.DN)OTE(Gripper' + g + 'Closed);']);
    R01.push(['', 'XIC(q_OpenGripper' + g + ')XIO(q_CloseGripper' + g + ')TON(OpenGripper' + g + 'Delay,?,?)XIC(OpenGripper' + g + 'Delay.DN)OTE(Gripper' + g + 'Opened);']);
  });
  R01.push(['Holding a part in either gripper', '[XIC(HoldingA) ,XIC(HoldingB) ]OTE(Holding);']);
  R01.push(...C.logicInputs({
    sides: ['A', 'B'], dial: false,
    // S04 form: an empty head is home at Reject; a held part keeps its gripper closed and the station is initialized as it stands
    initialized: 'XIC(iq_XAxis.AxisHomedStatus)[XIO(Holding) XIC(ZAxisRetracted) XIC(NestOpenerRetracted) XIC(GripperAOpened) XIC(GripperBOpened) XIC(XAxisReject.InPos) ,XIC(Holding) [XIO(HoldingA) ,XIC(GripperAClosed) ] [XIO(HoldingB) ,XIC(GripperBClosed) ] ]',
    lockoutRungs: [['Lockout', 'XIC(' + C.OP + 'LockoutA)XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(Lockout);']],
    dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRun);']],
  }), ...C.clearMomentary());

  const R02 = [
    ...C.r02Head([19]),
    ['State 4: Start of sequence at the reject position; holding parts it re-enters the sequence by what it holds', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[' + CC + ']) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Inspection complete and the robot clear, X axis to the pick', '[' + st(4) + ' XIO(Holding) ,[' + st(31) + ' ,' + st(58) + ' ] XIC(ZAxisRetracted) ]' + ready + 'XIC(SS_OK)MOVE(7,Control.StateReg);'],
    ['State 10: At the pick with the nest opener retracted and the robot clear, Z axis down to the parts', st(7) + atX('XAxisPick') + 'XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Close both grippers on the parts', st(10) + 'XIC(ZAxisExtended)XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Lift the parts out of the vision station', '[' + st(13) + ' XIC(GripperAClosed) XIC(GripperBClosed) ,' + st(4) + ' XIC(Holding) XIO(ZAxisRetracted) ]XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Both parts good, X axis to the place with the nest opener extending', '[' + st(16) + ' ,' + st(73) + ' ,' + st(4) + ' XIC(Holding) ]XIC(ZAxisRetracted)' + bothGoodHeld + 'XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: At the place with a pallet raised and the opener extended, Z axis down into the pallet', st(19) + atX('XAxisPlace') + 'XIC(NestOpenerExtended)XIC(PalletReadyForPlace)XIC(PlaceSafeForPnp)XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Retract the nest opener to lock the parts in the pallet', st(22) + 'XIC(ZAxisExtended)XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Open both grippers', st(25) + 'XIC(NestOpenerRetracted)XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State 31: Parts placed, Z axis up', st(28) + 'XIC(GripperAOpened)XIC(GripperBOpened)XIC(SS_OK)MOVE(31,Control.StateReg);'],
    ['State 34: Nothing ready at the vision station, X axis to the reject position to wait', st(31) + 'XIC(ZAxisRetracted)' + notReady + 'XIC(SS_OK)MOVE(34,Control.StateReg);'],
    ['State ' + CC + ': Cycle Complete', '[[' + st(34) + ' ,' + st(61) + ' ] XIC(XAxis_MAM.PC) XIC(XAxisReject.InPos) ,' + rejectDone + ' XIO(HoldingA) XIO(HoldingB) ]MOVE(' + CC + ',Control.StateReg);'],
    ['State 40: A failed part held, X axis to the reject bin', zUpHeld + anyBadHeld + 'XIC(SS_OK)MOVE(40,Control.StateReg);'],
    ['State 43: Over the bin, open the gripper holding a failed part', st(40) + atX('XAxisReject') + 'XIC(SS_OK)MOVE(43,Control.StateReg);'],
    ['State 46: One good part held and the storage fixture empty, X axis puts that gripper over the fixture with the opener extending', '[' + zUpHeldIn + ' ,' + rejectDone + ' ]' + oneGoodHeld + 'XIC(PartInStorageOff)XIC(SS_OK)MOVE(46,Control.StateReg);'],
    ['State 49: Over the fixture with the opener extended, Z axis down', st(46) + atStorage + 'XIC(NestOpenerExtended)XIC(SS_OK)MOVE(49,Control.StateReg);'],
    ['State 52: Retract the nest opener to lock the part in the fixture', st(49) + 'XIC(ZAxisExtended)XIC(SS_OK)MOVE(52,Control.StateReg);'],
    ['State 55: Open the gripper over the fixture', st(52) + 'XIC(NestOpenerRetracted)XIC(SS_OK)MOVE(55,Control.StateReg);'],
    ['State 58: Part stored, Z axis up', st(55) + '[XIO(StorageGripperB) XIC(GripperAOpened) ,XIC(StorageGripperB) XIC(GripperBOpened) ]XIC(SS_OK)MOVE(58,Control.StateReg);'],
    ['State 61: Nothing ready at the vision station, X axis to the reject position to wait', st(58) + 'XIC(ZAxisRetracted)' + notReady + 'XIC(SS_OK)MOVE(61,Control.StateReg);'],
    ['State 64: One good part held and a part in the storage fixture, X axis puts the empty gripper over the fixture with the opener extending', '[' + zUpHeldIn + ' ,' + rejectDone + ' ]' + oneGoodHeld + 'XIC(PartInStorageOn)XIC(SS_OK)MOVE(64,Control.StateReg);'],
    ['State 67: Over the fixture with the opener extended, Z axis down', st(64) + atStorage + 'XIC(NestOpenerExtended)XIC(SS_OK)MOVE(67,Control.StateReg);'],
    ['State 70: Close the empty gripper on the stored part', st(67) + 'XIC(ZAxisExtended)XIC(SS_OK)MOVE(70,Control.StateReg);'],
    ['State 73: Two good parts held, Z axis up', st(70) + '[XIO(StorageGripperB) XIC(GripperAClosed) ,XIC(StorageGripperB) XIC(GripperBClosed) ]XIC(SS_OK)MOVE(73,Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, Z axis up and open the grippers (runs only with no part held)', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization retract the nest opener', st(100) + 'XIC(ZAxisRetracted)XIC(GripperAOpened)XIC(GripperBOpened)XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 106: Initialization X axis to the reject position', st(103) + 'XIC(NestOpenerRetracted)XIC(SS_OK)MOVE(106,Control.StateReg);'],
    ['State 124: Initialization complete', st(106) + atX('XAxisReject') + 'MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const R03 = [
    ...C.r03Head('XIC(iq_XAxis.ServoActionStatus)XIC(iq_XAxis.AxisHomedStatus)', ['A', 'B'], false),
    ['Handshake to the pallet place end: pallet loaded once both grippers have opened, held until the pallet leaves', '[' + st(31) + ' OTL(p_PalletLoaded) ,XIO(PalletReadyForPlace) OTU(p_PalletLoaded) ];'],
    ['', 'XIC(i_ZAxisRetracted)OTE(p_PnpClearOfPlace);'],
    ['Handshake to the robot: the head is parked at a known position other than the pick with the Z axis up', 'XIC(i_ZAxisRetracted)XIC(iq_XAxis.AxisHomedStatus)CMP(iq_XAxis.ActualPosition < HMI_XAxis.Parameters.Positions[1] + 1)OTE(q_ClearOfVisionStation);'],
  ];
  GR.forEach((g, i) => {
    R03.push([i === 0 ? 'Holding a part from the lift-out until the gripper opens on the pallet, the bin or the fixture (kept through every stop)' : '',
      '[[' + st(16) + ' XIC(Gripper' + g + 'Closed) ,' + st(73) + ' ' + sel(g) + ' ] OTL(Holding' + g + ') ,XIC(Gripper' + g + 'Opened) OTU(Holding' + g + ') ];']); // opened bit alone (0.21.1 return, 2026-12-08)
  });
  GR.forEach((g, i) => {
    R03.push([i === 0 ? 'A failed part is remembered at the lift-out until its gripper opens' : '', '[' + st(16) + ' XIC(Gripper' + g + 'Closed) [XIC(' + res('Failed', g) + ') XIO(' + res('Passed', g) + ') OTL(Bad' + g + ') ,XIC(' + res('Passed', g) + ') XIO(' + res('Failed', g) + ') OTL(Good' + g + ') ] ,XIC(Gripper' + g + 'Opened) OTU(Bad' + g + ') OTU(Good' + g + ') ];']);
  });
  R03.push(['Gripper over the storage fixture: the one holding the good part when storing, the empty one when taking the part back', '[[' + st(46) + ' XIC(HoldingB) ,' + st(64) + ' XIO(HoldingB) ] OTL(StorageGripperB) ,[' + st(46) + ' XIC(HoldingA) ,' + st(64) + ' XIO(HoldingA) ] OTU(StorageGripperB) ];']);
  R03.push(['Z Axis Control: down at the pick, the pallet and the fixture', outputRung('q_ExtendZAxis', states([10, 22, 49, 67]), 'XIO(Status.State[16]) XIO(Status.State[31]) XIO(Status.State[58]) XIO(Status.State[73]) XIO(Status.State[100])', 0, 1)]);
  R03.push(['', outputRung('q_RetractZAxis', states([16, 31, 58, 73, 100]), 'XIO(Status.State[10]) XIO(Status.State[22]) XIO(Status.State[49]) XIO(Status.State[67])', 1, 0)]);
  R03.push(['Nest Opener Control: extended while the X axis carries parts to the pallet or the fixture, retracted to lock them in', outputRung('q_ExtendNestOpener', states([19, 46, 64]), 'XIO(Status.State[25]) XIO(Status.State[52]) XIO(Status.State[103])', 2, 3)]);
  R03.push(['', outputRung('q_RetractNestOpener', states([25, 52, 103]), 'XIO(Status.State[19]) XIO(Status.State[46]) XIO(Status.State[64])', 3, 2)]);
  GR.forEach((g, i) => {
    const b = 4 + 2 * i;
    R03.push(['Gripper ' + g + ' Control: closed on its part until it is in the pallet, the bin or the fixture, held closed through every stop',
      outputRung('q_CloseGripper' + g, '[' + st(13) + ' ,' + st(70) + ' ' + sel(g) + ' ,XIC(Holding' + g + ') XIO(Status.State[100]) ]', 'XIO(Status.State[28]) XIO(Status.State[43]) XIO(Status.State[55]) XIO(Status.State[100])', b, b + 1)]);
    R03.push(['', outputRung('q_OpenGripper' + g, '[' + st(28) + ' ,' + st(43) + ' XIC(Bad' + g + ') ,' + st(55) + ' ' + sel(g) + ' ,' + st(100) + ' ]', 'XIO(Status.State[13]) XIO(Status.State[70])', b + 1, b)]);
  });

  const R04 = V.servoRoutine('XAxis', {
    permissive: 'XIC(ZAxisRetracted)',
    manual: ['Pick', 'Reject', 'StorageA', 'StorageB', 'Place'],
    autoComment: 'Auto Mode - 0 Pick, 1 Reject, 2 Storage A, 3 Storage B, 4 Place',
    auto: [V.autoBranch('XAxis', [7], 0), V.autoBranch('XAxis', [34, 40, 61, 106], 1),
      states([46, 64]) + ' XIO(StorageGripperB) MOVE(HMI_XAxis.Parameters.Positions[2],XAxisMotionParameters.Position)',
      states([46, 64]) + ' XIC(StorageGripperB) MOVE(HMI_XAxis.Parameters.Positions[3],XAxisMotionParameters.Position)',
      V.autoBranch('XAxis', [19], 4)].join(' ,'),
    mamGate: states([7, 19, 34, 40, 46, 61, 64, 106]), ranges: xr,
  });

  const A = 'AlarmONS.';
  const R20 = [
    ...servo.rungs,
    [alarms[0], warnAlarm(0, st(4) + 'XIO(Holding)XIO(InspectionComplete)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], warnAlarm(1, st(4) + 'XIO(Holding)XIC(InspectionComplete)XIO(RobotClear)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 1)],
    [alarms[2], H.deviceAlarm(2, 'Lockout', 'q_ExtendZAxis', 'ZAxisExtended', 'AlarmTimerZAxisExtended', A + 2)],
    [alarms[3], H.deviceAlarm(3, 'Lockout', 'q_RetractZAxis', 'ZAxisRetracted', 'AlarmTimerZAxisRetracted', A + 3)],
    [alarms[4], H.deviceAlarm(4, 'Lockout', 'q_ExtendNestOpener', 'NestOpenerExtended', 'AlarmTimerNestOpenerExtended', A + 4)],
    [alarms[5], H.deviceAlarm(5, 'Lockout', 'q_RetractNestOpener', 'NestOpenerRetracted', 'AlarmTimerNestOpenerRetracted', A + 5)],
    [alarms[6], waitAlarm(6, [7], 10000, 'XIO(XAxisPick.InPos) ', A + 6)],
    [alarms[7], waitAlarm(7, [19], 10000, 'XIO(XAxisPlace.InPos) ', A + 7)],
    [alarms[8], warnAlarm(8, st(19) + 'XIC(XAxisPlace.InPos)XIO(PalletReadyForPlace)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 8)],
    [alarms[9], waitAlarm(9, [34, 40, 61, 106], 10000, 'XIO(XAxisReject.InPos) ', A + 9)],
    [alarms[10], waitAlarm(10, [46, 64], 10000, '[XIO(StorageGripperB) XIO(XAxisStorageA.InPos) ,XIC(StorageGripperB) XIO(XAxisStorageB.InPos) ] ', A + 10)],
    ...C.r20Tail(true),
  ];
  return H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 },
    { name: 'R04_XAxisServo', rungs: R04 }, { name: 'R20_Alarms', rungs: R20 }]);
}
module.exports = { PROG, CC, build };
