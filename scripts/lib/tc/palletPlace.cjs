'use strict';
// TC_PalletPlace — the transfer conveyor's right end: an empty pallet is released from the queue on the top belt (Downstream Escapement),
// carried down to the bottom process position (Pallet Shift Y), lifted for the unload pick and place (Place Pallet Lift), lowered and
// pushed onto the infeed belt (Pallet Shift X) once the belt's high level is clear. The infeed belt runs while the cycle runs.
// Jason 2026-12-01 / 12-02 (proposal asks 8-10, 16): release = Y, X, lift retracted and the process position clear; Y by sensors, lift
// extend by delay / retract by sensor, X extend by delay with a 500 ms dwell, retract by sensor; the Downstream Pallet At Process Position
// sensor sees the pallet at the top AND the bottom seat, on from the release until Shift X pushes the pallet out (still on after the dwell
// = fault); belts run whenever auto, high level = warning, nothing stops.
// Jason 2026-12-03 (his 0.19 return): photoeyes are On / Off pairs off the debounce; the release exit also waits for the pallet to leave
// the escapement sensor; a state verifies the high level off before the shift X pushes; a belt commanded to run and not running faults.
// Form: TC_PalletPick (L2_S04_SpikeEscapement pneumatic half, restart by situation, one-sensor lifts, sensorless escapement by delay,
// L2_S01 photoeye debounce) + the L2_S01 Dereeler PowerFlex 525 form for the belt. Restart by situation: the one sensor cannot tell the
// top seat from the bottom one, so two memories (PalletLowered, PalletLoaded - the PickPassB form) carry what the sensor cannot.
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const B = require('./belt.cjs');
const { st, states, outputRung, warnAlarm } = H;

const PROG = 'TC_PalletPlace';
const BELT = 'InfeedConveyor', BELT_LABEL = 'Infeed Conveyor';
const CC = 43;
const idle = 'XIC(PalletShiftXRetracted)XIC(PalletShiftYRetracted)XIC(PlacePalletLiftRetracted)';
const idle_ = 'XIC(PalletShiftXRetracted) XIC(PalletShiftYRetracted) XIC(PlacePalletLiftRetracted)';
const liftSet = '[XIC(PlacePalletLiftRetracted) ,XIC(PlacePalletLiftExtended) XIC(PalletAtProcessPositionOn) ]';
const holdLift = 'XIC(PalletAtProcessPositionOn) XIO(PlacePalletLiftRetracted)';
const dropLift = '[XIO(PalletAtProcessPositionOn) ,XIC(PlacePalletLiftRetracted) ]';

// UNLOAD: '\\TC_UnloadPNP.' once the unload pick and place exists - its p_PalletLoaded / p_PnpClearOfPlace are read as direct references
// in R01 (the TC_PalletPick form, Jason 2026-12-03) and the two input parameters go; undefined = the 0.19 form with the inputs declared.
function build({ S01, DER, PREFIX, STA, UNLOAD }) {
  const stateComments = { ...C.baseStates,
    4: 'Start Of Sequence', 7: 'Wait For Pallet At Escapement', 10: 'Release The Pallet', 13: 'Extend The Escapement', 16: 'Lower The Pallet', 19: 'Return The Shift Y', 22: 'Raise The Place Lift',
    25: 'Wait For Pallet Loaded', 28: 'Lower The Place Lift', 31: 'Wait For Infeed Conveyor Clear', 34: 'Push The Pallet Out', 37: 'Shift X Dwell', 40: 'Return The Shift X', [CC]: 'Cycle Complete',
    100: 'Initialization Shifts And Lift', 103: 'Initialization Escapement' };
  const alarms = ['Waiting For Pallet At Escapement', 'Waiting For Pallet At Process Position', 'Waiting For Pallet Shift Y To Extend', 'Waiting For Pallet Shift Y To Retract', 'Pallet Shift Y Sensors/Outputs Misconfigured',
    'Waiting For Place Lift To Raise', 'Waiting For Place Lift To Lower', 'Waiting For Pallet To Be Loaded', 'Waiting For PNP Clear Of The Place', 'Waiting For Pallet Shift X To Extend', 'Waiting For Pallet Shift X To Retract',
    'Pallet Not Shifted Onto The Infeed Conveyor', 'Infeed Conveyor Drive Is Faulted', 'Infeed Conveyor Full', 'Infeed Conveyor Not Running'];

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, []),
    H.boolTag('i_PalletAtEscapement', { usage: 'Input', desc: 'Pallet At Escapement' }), H.boolTag('i_PalletAtProcessPosition', { usage: 'Input', desc: 'Pallet At Process Position' }),
    H.boolTag('i_PalletShiftXRetracted', { usage: 'Input', desc: 'Pallet Shift X Retracted' }), H.boolTag('i_PalletShiftYExtended', { usage: 'Input', desc: 'Pallet Shift Y Extended' }), H.boolTag('i_PalletShiftYRetracted', { usage: 'Input', desc: 'Pallet Shift Y Retracted' }),
    H.boolTag('i_PlacePalletLiftRetracted', { usage: 'Input', desc: 'Place Pallet Lift Lowered' }), H.boolTag('i_InfeedHighLevel', { usage: 'Input', desc: 'Infeed Conveyor High Level' }),
    ...(UNLOAD ? [] : [H.boolTag('i_PalletLoaded', { usage: 'Input', desc: 'Pallet Loaded By The PNP' }), H.boolTag('i_PnpClearOfPlace', { usage: 'Input', desc: 'PNP Clear Of The Place' })]),
    H.boolTag('q_ExtendDownstreamEscapement', { usage: 'Output', desc: 'Extend Downstream Escapement' }), H.boolTag('q_RetractDownstreamEscapement', { usage: 'Output', desc: 'Retract Downstream Escapement' }),
    H.boolTag('q_ExtendPalletShiftX', { usage: 'Output', desc: 'Extend Pallet Shift X' }), H.boolTag('q_RetractPalletShiftX', { usage: 'Output', desc: 'Retract Pallet Shift X' }),
    H.boolTag('q_ExtendPalletShiftY', { usage: 'Output', desc: 'Extend Pallet Shift Y' }), H.boolTag('q_RetractPalletShiftY', { usage: 'Output', desc: 'Retract Pallet Shift Y' }),
    H.boolTag('q_ExtendPlacePalletLift', { usage: 'Output', desc: 'Raise Place Pallet Lift' }), H.boolTag('q_RetractPlacePalletLift', { usage: 'Output', desc: 'Lower Place Pallet Lift' }),
    H.boolTag('p_PalletReadyForPlace', { usage: 'Public', desc: 'Pallet Ready For Place' }), H.boolTag('p_PlaceSafeForPnp', { usage: 'Public', desc: 'Safe For PNP To Place' }),
    H.boolTag('DownstreamEscapementExtended'), H.boolTag('DownstreamEscapementRetracted'), H.timerTag('DownstreamEscapementExtendedDelay', 300, 'Escapement Extend Delay'), H.timerTag('DownstreamEscapementRetractedDelay', 300, 'Escapement Retract Delay'),
    H.boolTag('PalletShiftXRetracted'), H.boolTag('PalletShiftXExtended'), H.timerTag('PalletShiftXExtendedDelay', 300, 'Shift X Extend Delay'), H.timerTag('PalletShiftXDwell', 500, 'Shift X Dwell'),
    H.boolTag('PalletShiftYExtended'), H.boolTag('PalletShiftYRetracted'),
    H.boolTag('PlacePalletLiftRetracted'), H.boolTag('PlacePalletLiftExtended'), H.timerTag('PlacePalletLiftExtendedDelay', 300, 'Lift Raise Delay'),
    H.alarmTimerTag('AlarmTimerPalletShiftXExtended'), H.alarmTimerTag('AlarmTimerPalletShiftXRetracted'), H.alarmTimerTag('AlarmTimerPalletShiftYExtended'), H.alarmTimerTag('AlarmTimerPalletShiftYRetracted'), H.alarmTimerTag('AlarmTimerPalletShiftYMisconfigured'),
    H.alarmTimerTag('AlarmTimerPlacePalletLiftExtended'), H.alarmTimerTag('AlarmTimerPlacePalletLiftRetracted'),
    ...B.debounceTags(S01, 'PalletAtEscapement', 'Pallet At Escapement'), ...B.debounceTags(S01, 'PalletAtProcessPosition', 'Pallet At Process Position'), ...B.debounceTags(S01, 'InfeedHighLevel', 'Infeed Conveyor High Level'),
    H.boolTag('PnpPalletLoaded'), H.boolTag('PnpClear'), H.boolTag('PalletLowered', { desc: 'Pallet At The Bottom Seat' }), H.boolTag('PalletLoaded', { desc: 'Pallet Loaded, Held' }),
    H.boolTag('DryRun'),
    ...B.beltTags(DER, S01, BELT, BELT_LABEL, 60),
    H.dintCommentTag('HMI_Momentary', [[0, 'Extend Downstream Escapement'], [1, 'Retract Downstream Escapement'], [2, 'Extend Pallet Shift Y'], [3, 'Retract Pallet Shift Y'], [4, 'Extend Pallet Shift X'], [5, 'Retract Pallet Shift X'],
      [6, 'Raise Place Pallet Lift'], [7, 'Lower Place Pallet Lift'], [8, 'Run Infeed Conveyor'], [9, 'Stop Infeed Conveyor']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Station Number', 'MOVE(' + STA + ',StaNum);'],
    ['Unload pick and place: pallet loaded, head clear of the place', 'XIC(' + (UNLOAD ? UNLOAD + 'p_PalletLoaded' : 'i_PalletLoaded') + ')OTE(PnpPalletLoaded);'],
    ['', 'XIC(' + (UNLOAD ? UNLOAD + 'p_PnpClearOfPlace' : 'i_PnpClearOfPlace') + ')OTE(PnpClear);'],
    ['Pallet and belt sensors', B.debounce('PalletAtEscapement')],
    ['', B.debounce('PalletAtProcessPosition')],
    ['', B.debounce('InfeedHighLevel')],
    ['Downstream escapement: no sensors, both ways by delay', B.noSensor('DownstreamEscapement', 'Extended')],
    ['', B.noSensor('DownstreamEscapement', 'Retracted')],
    ['Pallet shift Y: two sensors', B.twoSensor('PalletShiftY', 'Extended', 'Retracted')],
    ['', B.twoSensor('PalletShiftY', 'Retracted', 'Extended')],
    ['Place pallet lift: lowered sensor, raised by delay', B.oneSensorNear('PlacePalletLift')],
    ['', B.oneSensorFar('PlacePalletLift')],
    ['Pallet shift X: retracted sensor, extended by delay', B.oneSensorNear('PalletShiftX')],
    ['', B.oneSensorFar('PalletShiftX')],
    ...C.logicInputs({
      sides: ['A', 'B'], dial: false,
      initialized: 'XIC(PalletShiftXRetracted)XIC(PalletShiftYRetracted)XIC(DownstreamEscapementExtended)' + liftSet,
      lockoutRungs: [['Lockout', 'XIC(' + C.OP + 'LockoutA)XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(Lockout);']],
      dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRun);']],
    }),
    ...C.clearMomentary(),
  ];

  const R02 = [
    ...C.r02Head([7, 10, 25, 31]),
    ['State 4: Start of sequence, re-enters the sequence by where the pallet is', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[' + CC + ']) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Shifts and lift home, process position clear, wait for a pallet at the escapement', st(4) + idle + 'XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(7,Control.StateReg);'],
    ['State 10: Pallet at the escapement, retract it to release the pallet', st(7) + 'XIC(PalletAtEscapementOn)XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Pallet off the escapement and at the process position, extend the escapement behind it', '[[' + st(10) + ' XIC(PalletAtEscapementOff) ,' + st(7) + ' ] ,' + st(4) + ' ' + idle_ + ' XIO(PalletLowered) ]XIC(PalletAtProcessPositionOn)XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Escapement extended, shift Y carries the pallet down to the bottom seat', st(13) + 'XIC(DownstreamEscapementExtended)XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Pallet at the bottom seat, return the shift Y', st(16) + 'XIC(PalletShiftYExtended)XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: Shift Y returned, raise the place lift', '[' + st(19) + ' XIC(PalletShiftYRetracted) ,' + st(4) + ' ' + idle_ + ' XIC(PalletAtProcessPositionOn) XIC(PalletLowered) XIO(PalletLoaded) ]XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Pallet presented, wait for the unload pick and place to load it', '[' + st(22) + ' ,' + st(4) + ' XIC(PalletAtProcessPositionOn) XIO(PalletLoaded) ]XIC(PlacePalletLiftExtended)XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Pallet loaded and the head clear, lower the place lift', '[' + st(25) + ' XIC(PnpPalletLoaded) ,' + st(4) + ' XIC(PlacePalletLiftExtended) XIC(PalletLoaded) ]XIC(PnpClear)XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State 31: Lift lowered, wait for the infeed conveyor high level to clear', '[' + st(28) + ' XIC(PlacePalletLiftRetracted) ,' + st(4) + ' ' + idle_ + ' XIC(PalletAtProcessPositionOn) XIC(PalletLowered) XIC(PalletLoaded) ]XIC(SS_OK)MOVE(31,Control.StateReg);'],
    ['State 34: Infeed conveyor clear, shift X pushes the pallet onto it', st(31) + 'XIC(InfeedHighLevelOff)XIC(SS_OK)MOVE(34,Control.StateReg);'],
    ['State 37: Shift X extended, dwell', st(34) + 'XIC(PalletShiftXExtended)XIC(SS_OK)MOVE(37,Control.StateReg);'],
    ['State 40: Dwell done and the process position clear, return the shift X', st(37) + 'TON(PalletShiftXDwell,?,?)XIC(PalletShiftXDwell.DN)XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(40,Control.StateReg);'],
    ['State ' + CC + ': Cycle Complete', st(40) + 'XIC(PalletShiftXRetracted)MOVE(' + CC + ',Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, return the shifts, lower the lift unless it holds a pallet', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization escapement extended', st(100) + 'XIC(PalletShiftXRetracted)XIC(PalletShiftYRetracted)' + liftSet + 'XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 124: Initialization complete', st(103) + 'XIC(DownstreamEscapementExtended)MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const R03 = [
    ...C.r03Head('XIC(SafetyOK)XIC(i_' + BELT + '.Ready)', ['A', 'B'], false),
    ['Handshake to the unload pick and place: a pallet on the raised lift', st(25) + 'XIC(PlacePalletLiftExtended)XIC(PalletAtProcessPositionOn)OTE(p_PalletReadyForPlace);'],
    ['', st(25) + 'XIC(PlacePalletLiftExtended)OTE(p_PlaceSafeForPnp);'],
    ['Pallet memories: lowered to the bottom seat, loaded by the pick and place; cleared at state 7 and once the pallet is pushed out', '[' + st(19) + ' OTL(PalletLowered) ,' + states([7, 40]) + ' OTU(PalletLowered) ];'],
    ['', '[' + st(25) + ' XIC(PnpPalletLoaded) OTL(PalletLoaded) ,' + states([7, 40]) + ' OTU(PalletLoaded) ];'],
    ['Downstream Escapement Control: retracted to release one pallet, extended behind it', outputRung('q_RetractDownstreamEscapement', st(10), 'XIO(Status.State[13]) XIO(Status.State[103])', 1, 0)],
    ['', outputRung('q_ExtendDownstreamEscapement', states([13, 103]), 'XIO(Status.State[10])', 0, 1)],
    ['Pallet Shift Y Control: carries the pallet from the top seat down to the bottom seat; manual moves need the lift lowered', B.devRung('q_ExtendPalletShiftY', st(16), 'XIO(Status.State[19]) XIO(Status.State[100])', 2, 3, 'XIC(PlacePalletLiftRetracted) ')],
    ['', B.devRung('q_RetractPalletShiftY', states([19, 100]), 'XIO(Status.State[16])', 3, 2, 'XIC(PlacePalletLiftRetracted) ')],
    ['Place Pallet Lift Control: raised for the load, lowered to push the pallet out; manual moves need the shift Y returned and the pick and place clear',
      B.devRung('q_ExtendPlacePalletLift', '[' + st(22) + ' ,' + st(100) + ' ' + holdLift + ' ]', 'XIO(Status.State[28]) [XIO(Status.State[100]) ,' + holdLift + ' ]', 6, 7, 'XIC(PalletShiftYRetracted) XIC(PnpClear) ')],
    ['', B.devRung('q_RetractPlacePalletLift', '[' + st(28) + ' ,' + st(100) + ' ' + dropLift + ' ]', 'XIO(Status.State[22]) [XIO(Status.State[100]) ,' + dropLift + ' ]', 7, 6, 'XIC(PalletShiftYRetracted) XIC(PnpClear) ')],
    ['Pallet Shift X Control: pushes the loaded pallet onto the infeed conveyor; manual moves need the lift lowered', B.devRung('q_ExtendPalletShiftX', st(34), 'XIO(Status.State[40]) XIO(Status.State[100])', 4, 5, 'XIC(PlacePalletLiftRetracted) ')],
    ['', B.devRung('q_RetractPalletShiftX', states([40, 100]), 'XIO(Status.State[34])', 5, 4, 'XIC(PlacePalletLiftRetracted) ')],
    ...B.beltRungs(BELT, BELT_LABEL, 8, 9),
  ];

  const A = 'AlarmONS.';
  const R20 = [
    [alarms[0], warnAlarm(0, st(7) + 'MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], H.waitAlarm(1, [10], 30000, '[XIC(PalletAtProcessPositionOff) ,XIO(DownstreamEscapementRetracted) ] ', A + 1)],
    [alarms[2], H.deviceAlarm(2, 'Lockout', 'q_ExtendPalletShiftY', 'PalletShiftYExtended', 'AlarmTimerPalletShiftYExtended', A + 2)],
    [alarms[3], H.deviceAlarm(3, 'Lockout', 'q_RetractPalletShiftY', 'PalletShiftYRetracted', 'AlarmTimerPalletShiftYRetracted', A + 3)],
    [alarms[4], H.misconfiguredAlarm(4, 'Lockout', 'q_ExtendPalletShiftY', 'q_RetractPalletShiftY', 'i_PalletShiftYExtended', 'i_PalletShiftYRetracted', 'AlarmTimerPalletShiftYMisconfigured', A + 4)],
    [alarms[5], H.deviceAlarm(5, 'Lockout', 'q_ExtendPlacePalletLift', 'PlacePalletLiftExtended', 'AlarmTimerPlacePalletLiftExtended', A + 5)],
    [alarms[6], H.deviceAlarm(6, 'Lockout', 'q_RetractPlacePalletLift', 'PlacePalletLiftRetracted', 'AlarmTimerPlacePalletLiftRetracted', A + 6)],
    [alarms[7], warnAlarm(7, st(25) + 'XIO(PnpPalletLoaded)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 7)],
    [alarms[8], H.sealedAlarm(8, st(25) + ' XIC(PnpPalletLoaded) MOVE(30000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(PnpClear)', A + 8)],
    [alarms[9], H.deviceAlarm(9, 'Lockout', 'q_ExtendPalletShiftX', 'PalletShiftXExtended', 'AlarmTimerPalletShiftXExtended', A + 9)],
    [alarms[10], H.deviceAlarm(10, 'Lockout', 'q_RetractPalletShiftX', 'PalletShiftXRetracted', 'AlarmTimerPalletShiftXRetracted', A + 10)],
    [alarms[11], H.waitAlarm(11, [37], 5000, 'XIC(PalletAtProcessPositionOn) ', A + 11)],
    [alarms[12], B.beltFaultAlarm(12, BELT, A + 12)],
    [alarms[13], B.beltFullAlarm(13, 'InfeedHighLevel', A + 13)],
    [alarms[14], B.beltNotRunningAlarm(14, BELT, A + 14)],
    ...C.r20Tail(false),
  ];
  return H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 }, { name: 'R20_Alarms', rungs: R20 }]);
}
module.exports = { PROG, CC, BELT, build };
