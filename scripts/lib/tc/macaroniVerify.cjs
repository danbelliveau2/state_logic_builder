'use strict';
// TC_MacaroniVerify — the DLD Macaroni Forming Verify station: an upstream robot loads two macaroni into the fixture; once the robot is
// clear the flipper slide extends, both parallel grippers close, both rotary actuators turn the parts to orientation 2, the grippers
// open, the slide retracts and camera 2 of the shared Keyence CV-X400 (cam01_L1Inspections) takes the picture; the rotaries return to
// orientation 1 while the camera inspects. Passed / Failed per part are latched as publics for TC_UnloadPNP and unlatched once its head
// has been in the fixture and is clear again (\TC_UnloadPNP.q_ClearOfVisionStation). No tracking: StaNum 11 for the OpStatus reads.
// Form: S03_PartLoad pneumatics (one-sensor slide + extend delay, two-sensor rotaries, sensorless grippers by delay, TubeFeed fault
// forms) + S04_PartVerify pass / fail (ConsecFails) + the S09Control_SM_SUB camera sequence (ready, trigger, acknowledge, results)
// on the CV-X PLC link + the TC_UnloadPNP self-actuated block.
// Jason 2026-12-07 (asks 82-88): judgment = Tool Judge Value10 (part A) / Value11 (part B); results are read when IN[4] Total Count
// changes from the value at the trigger; no program select; the camera 1 program owns Error Reset; gripper 1 = A, gripper 2 = B; the
// robot handshake is the only "loaded" signal and a restart with parts in the fixture inspects again; orientation 1 is the load / pick
// orientation and the rotate-back overlaps the inspection; robot and camera signals are i_ / q_ parameters, each connected to one element.
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const B = require('./belt.cjs');
const { st, states, outputRung, waitAlarm, warnAlarm } = H;

const PROG = 'TC_MacaroniVerify', UNLOAD = '\\TC_UnloadPNP.';
const CC = 31;
const GR = ['A', 'B'];
const VIS = GR.flatMap((g) => ['p_VisionPassed' + g, 'p_VisionFailed' + g]);
const unlatchResults = VIS.map((n) => 'OTU(' + n + ')').join('');
const rot = (g, o) => 'FlipperRotary' + g + 'Orientation' + o;
const bothAt = (o) => GR.map((g) => 'XIC(' + rot(g, o) + ')').join('');
const grippers = (s) => GR.map((g) => 'XIC(Gripper' + g + s + ')').join('');

function build({ S01, S04, PREFIX, STA }) {
  const stateComments = { ...C.baseStates,
    4: 'Wait For Robot Load', 7: 'Extend Flipper Slide', 10: 'Close Grippers', 13: 'Rotate To Orientation 2', 16: 'Open Grippers', 19: 'Retract Flipper Slide',
    22: 'Trigger Camera', 25: 'Wait For Inspection Results', 28: 'Rotaries To Orientation 1', [CC]: 'Cycle Complete',
    100: 'Initialization Rotaries To Orientation 1', 103: 'Initialization Open Grippers', 106: 'Initialization Retract Flipper Slide' };
  const alarms = ['Waiting For Robot To Load Fixture',
    'Waiting For Flipper Slide To Extend', 'Waiting For Flipper Slide To Retract',
    'Waiting For Rotary A To Orientation 2', 'Waiting For Rotary A To Orientation 1', 'Rotary A Sensors/Outputs Misconfigured',
    'Waiting For Rotary B To Orientation 2', 'Waiting For Rotary B To Orientation 1', 'Rotary B Sensors/Outputs Misconfigured',
    'Waiting For Camera Ready', 'Waiting For Camera Trigger Acknowledge', 'Waiting For Camera Results', 'Consecutive Inspection Failures'];

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, []),
    H.copyTag(S04, 'ConsecFails', 'ConsecFails'),
    // pneumatics (valve bank not configured: declared, unconnected)
    H.boolTag('i_FlipperSlideRetracted', { usage: 'Input', desc: 'Flipper Slide Retracted' }),
    H.boolTag('q_ExtendFlipperSlide', { usage: 'Output', desc: 'Extend Flipper Slide' }), H.boolTag('q_RetractFlipperSlide', { usage: 'Output', desc: 'Retract Flipper Slide' }),
    ...GR.flatMap((g) => [
      H.boolTag('i_' + rot(g, 1), { usage: 'Input', desc: 'Rotary ' + g + ' At Orientation 1' }), H.boolTag('i_' + rot(g, 2), { usage: 'Input', desc: 'Rotary ' + g + ' At Orientation 2' }),
      H.boolTag('q_' + rot(g, 1), { usage: 'Output', desc: 'Rotary ' + g + ' To Orientation 1' }), H.boolTag('q_' + rot(g, 2), { usage: 'Output', desc: 'Rotary ' + g + ' To Orientation 2' }),
      H.boolTag('q_CloseGripper' + g, { usage: 'Output', desc: 'Close Gripper ' + g }), H.boolTag('q_OpenGripper' + g, { usage: 'Output', desc: 'Open Gripper ' + g }),
    ]),
    // robot (no module yet: declared, unconnected)
    H.boolTag('i_RobotPartsLoaded', { usage: 'Input', desc: 'Robot Parts Loaded' }), H.boolTag('i_RobotClearOfFixture', { usage: 'Input', desc: 'Robot Clear Of Fixture' }),
    H.boolTag('q_FixtureReadyForLoad', { usage: 'Output', desc: 'Fixture Ready For Load' }),
    // camera 2 on cam01_L1Inspections, one element per parameter
    H.boolTag('i_CameraReady', { usage: 'Input', desc: 'Camera 2 Ready' }), H.boolTag('i_CameraTriggerAck', { usage: 'Input', desc: 'Camera 2 Trigger Acknowledge' }),
    H.boolTag('i_CameraPassA', { usage: 'Input', desc: 'Camera Part A Passed' }), H.boolTag('i_CameraPassB', { usage: 'Input', desc: 'Camera Part B Passed' }),
    H.dintTag('i_CameraTotalCount', 0, { usage: 'Input', desc: 'Camera Total Count' }),
    H.boolTag('q_CameraTrigger', { usage: 'Output', desc: 'Trigger Camera 2' }),
    // results for TC_UnloadPNP
    ...GR.flatMap((g) => [H.boolTag('p_VisionPassed' + g, { usage: 'Public', desc: 'Part ' + g + ' Passed' }), H.boolTag('p_VisionFailed' + g, { usage: 'Public', desc: 'Part ' + g + ' Failed' })]),
    // handshakes in
    H.boolTag('RobotPartsLoaded'), H.boolTag('RobotClear'), H.boolTag('PnpClear'), H.boolTag('PnpInFixture', { desc: 'PNP Head Has Entered Fixture' }),
    H.boolTag('CameraReady'), H.boolTag('CameraTriggerAck'), H.dintTag('CameraTotalCountPre', 0, { desc: 'Total Count At The Trigger' }),
    H.boolTag('ResultA'), H.boolTag('ResultB'), H.boolTag('InspectionComplete'), H.boolTag('DryRun'),
    // pneumatics
    H.boolTag('FlipperSlideRetracted'), H.boolTag('FlipperSlideExtended'), H.timerTag('FlipperSlideExtendedDelay', 300, 'Flipper Slide Extend Delay'),
    ...GR.flatMap((g) => [H.boolTag(rot(g, 1)), H.boolTag(rot(g, 2)),
      H.boolTag('Gripper' + g + 'Closed'), H.boolTag('Gripper' + g + 'Opened'), H.timerTag('CloseGripper' + g + 'Delay', 100, 'Gripper ' + g + ' Close Delay'), H.timerTag('OpenGripper' + g + 'Delay', 100, 'Gripper ' + g + ' Open Delay')]),
    H.alarmTimerTag('AlarmTimerFlipperSlideExtended'), H.alarmTimerTag('AlarmTimerFlipperSlideRetracted'),
    ...GR.flatMap((g) => [H.alarmTimerTag('AlarmTimer' + rot(g, 1)), H.alarmTimerTag('AlarmTimer' + rot(g, 2)), H.alarmTimerTag('AlarmTimerFlipperRotary' + g + 'Misconfigured')]),
    H.dintCommentTag('HMI_Momentary', [[0, 'Extend Flipper Slide'], [1, 'Retract Flipper Slide'], [2, 'Rotary A To Orientation 2'], [3, 'Rotary A To Orientation 1'],
      [4, 'Rotary B To Orientation 2'], [5, 'Rotary B To Orientation 1'], [6, 'Close Gripper A'], [7, 'Open Gripper A'], [8, 'Close Gripper B'], [9, 'Open Gripper B']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Station Number', 'MOVE(' + STA + ',StaNum);'],
    ['Robot: both parts loaded in the fixture, robot clear of the fixture', 'XIC(i_RobotPartsLoaded)OTE(RobotPartsLoaded);'],
    ['', 'XIC(i_RobotClearOfFixture)OTE(RobotClear);'],
    ['Unload pick and place: head parked clear of the fixture', 'XIC(' + UNLOAD + 'q_ClearOfVisionStation)OTE(PnpClear);'],
    ['Camera 2: ready for a trigger, trigger acknowledged', 'XIC(i_CameraReady)OTE(CameraReady);'],
    ['', 'XIC(i_CameraTriggerAck)OTE(CameraTriggerAck);'],
    ['Inspection complete once each part has passed or failed', '[XIC(p_VisionPassedA) ,XIC(p_VisionFailedA) ]OTE(ResultA);'],
    ['', '[XIC(p_VisionPassedB) ,XIC(p_VisionFailedB) ]OTE(ResultB);'],
    ['', 'XIC(ResultA)XIC(ResultB)OTE(InspectionComplete);'],
    ['Flipper slide: retracted sensor, extended by delay', B.oneSensorNear('FlipperSlide')],
    ['', B.oneSensorFar('FlipperSlide')],
  ];
  GR.forEach((g, i) => {
    R01.push([i === 0 ? 'Rotary actuators: two sensors, orientation 1 is the load orientation' : '', 'XIC(i_' + rot(g, 1) + ')XIO(i_' + rot(g, 2) + ')XIC(q_' + rot(g, 1) + ')XIO(q_' + rot(g, 2) + ')OTE(' + rot(g, 1) + ');']);
    R01.push(['', 'XIC(i_' + rot(g, 2) + ')XIO(i_' + rot(g, 1) + ')XIC(q_' + rot(g, 2) + ')XIO(q_' + rot(g, 1) + ')OTE(' + rot(g, 2) + ');']);
  });
  GR.forEach((g, i) => {
    R01.push([i === 0 ? 'Grippers: commanded state plus delay' : '', 'XIC(q_CloseGripper' + g + ')XIO(q_OpenGripper' + g + ')TON(CloseGripper' + g + 'Delay,?,?)XIC(CloseGripper' + g + 'Delay.DN)OTE(Gripper' + g + 'Closed);']);
    R01.push(['', 'XIC(q_OpenGripper' + g + ')XIO(q_CloseGripper' + g + ')TON(OpenGripper' + g + 'Delay,?,?)XIC(OpenGripper' + g + 'Delay.DN)OTE(Gripper' + g + 'Opened);']);
  });
  R01.push(...C.logicInputs({
    sides: ['A', 'B'], dial: false,
    initialized: 'XIC(FlipperSlideRetracted)' + bothAt(1) + grippers('Opened'),
    lockoutRungs: [['Lockout', 'XIC(' + C.OP + 'LockoutA)XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(Lockout);']],
    dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRun);']],
  }), ...C.clearMomentary());

  const R02 = [
    ...C.r02Head([]),
    ['State 4: Start of sequence, wait for the robot to load the fixture', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[' + CC + ']) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Previous results taken, both parts loaded and the robot clear, extend the flipper slide to the parts', st(4) + 'XIO(ResultA)XIO(ResultB)XIC(RobotPartsLoaded)XIC(RobotClear)XIC(SS_OK)MOVE(7,Control.StateReg);'],
    ['State 10: Slide extended, close both grippers on the parts', st(7) + 'XIC(FlipperSlideExtended)XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Grippers closed, rotate both parts to orientation 2', st(10) + grippers('Closed') + 'XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Both at orientation 2, open the grippers', st(13) + bothAt(2) + 'XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Grippers open, retract the flipper slide', st(16) + grippers('Opened') + 'XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: Slide retracted and camera 2 ready, trigger the camera', st(19) + 'XIC(FlipperSlideRetracted)XIC(CameraReady)XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Trigger acknowledged, wait for the results while the rotaries return to orientation 1', st(22) + 'XIC(CameraTriggerAck)XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Both parts judged, wait for the rotaries at orientation 1', st(25) + 'XIC(InspectionComplete)XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State ' + CC + ': Cycle Complete', st(28) + bothAt(1) + 'MOVE(' + CC + ',Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, rotaries to orientation 1 with the grippers as they are', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization open the grippers', st(100) + bothAt(1) + 'XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 106: Initialization retract the flipper slide', st(103) + grippers('Opened') + 'XIC(SS_OK)MOVE(106,Control.StateReg);'],
    ['State 124: Initialization complete', st(106) + 'XIC(FlipperSlideRetracted)MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const R03 = [
    ...C.r03Head('', ['A', 'B'], false),
    ['Handshake to the robot: fixture empty and at rest, nothing of the station or the pick and place in it', states([2, 3, 4]) + 'XIO(ResultA)XIO(ResultB)XIC(FlipperSlideRetracted)' + bothAt(1) + grippers('Opened') + 'XIC(PnpClear)OTE(q_FixtureReadyForLoad);'],
    ['Camera 2 trigger, held until the camera acknowledges it', st(22) + 'OTE(q_CameraTrigger);'],
    ['A fresh inspection: remember the total count at the trigger and drop the previous results', st(22) + 'ONS(ONS.5)MOVE(i_CameraTotalCount,CameraTotalCountPre);'],
    ['', st(22) + unlatchResults + ';'],
    ['Results: the total count has changed, each part passed or failed by its tool judgment', st(25) + 'NE(i_CameraTotalCount,CameraTotalCountPre)' +
      '[' + GR.map((g) => 'XIC(i_CameraPass' + g + ') OTL(p_VisionPassed' + g + ') ,XIO(i_CameraPass' + g + ') OTL(p_VisionFailed' + g + ')').join(' ,') + ' ];'],
    ['Results hold for the pick and place until its head has been in the fixture and is clear again', '[XIC(InspectionComplete) XIO(PnpClear) OTL(PnpInFixture) ,XIC(PnpInFixture) XIC(PnpClear) ' + unlatchResults + 'OTU(PnpInFixture) ];'],
    ['Consecutive failures: a cycle with a failed part adds, two passed parts clear', st(28) + 'ONS(ONS.6)[[XIC(p_VisionFailedA) ,XIC(p_VisionFailedB) ] ADD(ConsecFails.Count,1,ConsecFails.Count) ,XIC(p_VisionPassedA) XIC(p_VisionPassedB) MOVE(0,ConsecFails.Count) ];'],
    ['Flipper Slide Control: extended to grip the parts, retracted for the picture', outputRung('q_ExtendFlipperSlide', st(7), 'XIO(Status.State[19]) XIO(Status.State[106])', 0, 1)],
    ['', outputRung('q_RetractFlipperSlide', states([19, 106]), 'XIO(Status.State[7])', 1, 0)],
  ];
  GR.forEach((g, i) => {
    const b = 2 + 2 * i;
    R03.push(['Rotary ' + g + ' Control: orientation 2 for the picture, back to orientation 1 while the camera inspects', outputRung('q_' + rot(g, 2), st(13), 'XIO(Status.State[25]) XIO(Status.State[28]) XIO(Status.State[100])', b, b + 1)]);
    R03.push(['', outputRung('q_' + rot(g, 1), states([25, 28, 100]), 'XIO(Status.State[13])', b + 1, b)]);
  });
  GR.forEach((g, i) => {
    const b = 6 + 2 * i;
    R03.push(['Gripper ' + g + ' Control: closed to turn the part, open for the picture', outputRung('q_CloseGripper' + g, st(10), 'XIO(Status.State[16]) XIO(Status.State[103])', b, b + 1)]);
    R03.push(['', outputRung('q_OpenGripper' + g, states([16, 103]), 'XIO(Status.State[10])', b + 1, b)]);
  });

  const A = 'AlarmONS.';
  const R20 = [
    [alarms[0], warnAlarm(0, st(4) + '[XIO(RobotPartsLoaded) ,XIO(RobotClear) ]MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], H.deviceAlarm(1, 'Lockout', 'q_ExtendFlipperSlide', 'FlipperSlideExtended', 'AlarmTimerFlipperSlideExtended', A + 1)],
    [alarms[2], H.deviceAlarm(2, 'Lockout', 'q_RetractFlipperSlide', 'FlipperSlideRetracted', 'AlarmTimerFlipperSlideRetracted', A + 2)],
  ];
  GR.forEach((g, i) => {
    const b = 3 + 3 * i;
    R20.push([alarms[b], H.deviceAlarm(b, 'Lockout', 'q_' + rot(g, 2), rot(g, 2), 'AlarmTimer' + rot(g, 2), A + b)]);
    R20.push([alarms[b + 1], H.deviceAlarm(b + 1, 'Lockout', 'q_' + rot(g, 1), rot(g, 1), 'AlarmTimer' + rot(g, 1), A + (b + 1))]);
    R20.push([alarms[b + 2], H.misconfiguredAlarm(b + 2, 'Lockout', 'q_' + rot(g, 1), 'q_' + rot(g, 2), 'i_' + rot(g, 1), 'i_' + rot(g, 2), 'AlarmTimerFlipperRotary' + g + 'Misconfigured', A + (b + 2))]);
  });
  R20.push(
    [alarms[9], waitAlarm(9, [22], 2000, 'XIO(CameraReady) ', A + 9)],
    [alarms[10], waitAlarm(10, [22], 2000, 'XIC(CameraReady) XIO(CameraTriggerAck) ', A + 10)],
    [alarms[11], waitAlarm(11, [25], 5000, '', A + 11)],
    [alarms[12], H.sealedAlarm(12, 'GT(ConsecFails.Count,ConsecFails.Setpoint)', A + 12)],
    ['', 'XIC(Alarm[12].Active)MOVE(0,ConsecFails.Count);'],
    ...C.r20Tail(false),
  );
  return H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 }, { name: 'R20_Alarms', rungs: R20 }]);
}
module.exports = { PROG, CC, VIS, build };
