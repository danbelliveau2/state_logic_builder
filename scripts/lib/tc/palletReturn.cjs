'use strict';
// TC_PalletReturn — the transfer conveyor's left end, the mirror of the place end without a lift (Jason 2026-12-02, ask 15): emptied
// pallets leave the pick seats and run to the upstream process position; the Post Pick Escapement (VB8 valve 12, "Upstream Pallet Shift
// Queue Escapement" on the DL Layout) is open while the seat is empty and closes behind the pallet that reaches it; Pallet Shift Y carries
// the pallet up to the top seat, Pallet Shift X pushes it onto the outfeed belt once the belt's high level is clear; the belt runs while
// the cycle runs.
// The Upstream Pallet At Process Position sensor is taken to see both seats like the downstream one (proposal), so it stays on from the
// pallet's arrival until Shift X pushes it out; TC_PalletPick reads the same point and holds its release while it is on.
// Jason 2026-12-03 (his 0.19 return): photoeyes are On / Off pairs off the debounce; a state verifies the high level off before the
// shift X pushes; a belt commanded to run and not running faults.
// Form: TC_PalletPick / TC_PalletPlace (escapement rules, restart by situation, one-sensor shift X, two-sensor shift Y, sensorless
// escapement by delay, photoeye debounce) + the L2_S01 Dereeler PowerFlex 525 form for the belt. One memory, PalletRaised, carries what
// the one sensor cannot tell (top seat or bottom seat) for the state-4 re-entry.
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const B = require('./belt.cjs');
const { st, states, outputRung, warnAlarm } = H;

const PROG = 'TC_PalletReturn';
const BELT = 'OutfeedConveyor', BELT_LABEL = 'Outfeed Conveyor';
const CC = 31;
const idle = 'XIC(PalletShiftXRetracted)XIC(PalletShiftYRetracted)';
const idle_ = 'XIC(PalletShiftXRetracted) XIC(PalletShiftYRetracted)';
const escSet = '[XIC(PalletAtProcessPositionOn) XIC(PostPickEscapementExtended) ,XIO(PalletAtProcessPositionOn) XIC(PostPickEscapementRetracted) ]';

function build({ S01, DER, PREFIX, STA }) {
  const stateComments = { ...C.baseStates,
    4: 'Start Of Sequence', 7: 'Wait For Pallet At Process Position', 10: 'Extend The Escapement', 13: 'Raise The Pallet', 16: 'Return The Shift Y', 19: 'Wait For Outfeed Conveyor Clear', 22: 'Push The Pallet Out', 25: 'Shift X Dwell', 28: 'Return The Shift X',
    [CC]: 'Cycle Complete', 100: 'Initialization Shifts', 103: 'Initialization Escapement' };
  const alarms = ['Waiting For Pallet At Process Position', 'Waiting For Pallet Shift Y To Extend', 'Waiting For Pallet Shift Y To Retract', 'Pallet Shift Y Sensors/Outputs Misconfigured',
    'Waiting For Pallet Shift X To Extend', 'Waiting For Pallet Shift X To Retract', 'Pallet Not Shifted Onto The Outfeed Conveyor', 'Outfeed Conveyor Drive Is Faulted', 'Outfeed Conveyor Full', 'Outfeed Conveyor Not Running'];

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, []),
    H.boolTag('i_PalletAtProcessPosition', { usage: 'Input', desc: 'Pallet At Process Position' }),
    H.boolTag('i_PalletShiftXRetracted', { usage: 'Input', desc: 'Pallet Shift X Retracted' }), H.boolTag('i_PalletShiftYExtended', { usage: 'Input', desc: 'Pallet Shift Y Extended' }), H.boolTag('i_PalletShiftYRetracted', { usage: 'Input', desc: 'Pallet Shift Y Retracted' }),
    H.boolTag('i_OutfeedHighLevel', { usage: 'Input', desc: 'Outfeed Conveyor High Level' }),
    H.boolTag('q_ExtendPostPickEscapement', { usage: 'Output', desc: 'Extend Post Pick Escapement' }), H.boolTag('q_RetractPostPickEscapement', { usage: 'Output', desc: 'Retract Post Pick Escapement' }),
    H.boolTag('q_ExtendPalletShiftX', { usage: 'Output', desc: 'Extend Pallet Shift X' }), H.boolTag('q_RetractPalletShiftX', { usage: 'Output', desc: 'Retract Pallet Shift X' }),
    H.boolTag('q_ExtendPalletShiftY', { usage: 'Output', desc: 'Extend Pallet Shift Y' }), H.boolTag('q_RetractPalletShiftY', { usage: 'Output', desc: 'Retract Pallet Shift Y' }),
    H.boolTag('PostPickEscapementExtended'), H.boolTag('PostPickEscapementRetracted'), H.timerTag('PostPickEscapementExtendedDelay', 300, 'Escapement Extend Delay'), H.timerTag('PostPickEscapementRetractedDelay', 300, 'Escapement Retract Delay'),
    H.boolTag('PalletShiftXRetracted'), H.boolTag('PalletShiftXExtended'), H.timerTag('PalletShiftXExtendedDelay', 300, 'Shift X Extend Delay'), H.timerTag('PalletShiftXDwell', 500, 'Shift X Dwell'),
    H.boolTag('PalletShiftYExtended'), H.boolTag('PalletShiftYRetracted'),
    H.alarmTimerTag('AlarmTimerPalletShiftXExtended'), H.alarmTimerTag('AlarmTimerPalletShiftXRetracted'), H.alarmTimerTag('AlarmTimerPalletShiftYExtended'), H.alarmTimerTag('AlarmTimerPalletShiftYRetracted'), H.alarmTimerTag('AlarmTimerPalletShiftYMisconfigured'),
    ...B.debounceTags(S01, 'PalletAtProcessPosition', 'Pallet At Process Position'), ...B.debounceTags(S01, 'OutfeedHighLevel', 'Outfeed Conveyor High Level'),
    H.boolTag('PalletRaised', { desc: 'Pallet At The Top Seat' }), H.boolTag('DryRun'),
    ...B.beltTags(DER, S01, BELT, BELT_LABEL, 60),
    H.dintCommentTag('HMI_Momentary', [[0, 'Extend Post Pick Escapement'], [1, 'Retract Post Pick Escapement'], [2, 'Extend Pallet Shift Y'], [3, 'Retract Pallet Shift Y'], [4, 'Extend Pallet Shift X'], [5, 'Retract Pallet Shift X'],
      [6, 'Run Outfeed Conveyor'], [7, 'Stop Outfeed Conveyor']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Station Number', 'MOVE(' + STA + ',StaNum);'],
    ['Pallet and belt sensors', B.debounce('PalletAtProcessPosition')],
    ['', B.debounce('OutfeedHighLevel')],
    ['Post pick escapement: no sensors, both ways by delay', B.noSensor('PostPickEscapement', 'Extended')],
    ['', B.noSensor('PostPickEscapement', 'Retracted')],
    ['Pallet shift Y: two sensors', B.twoSensor('PalletShiftY', 'Extended', 'Retracted')],
    ['', B.twoSensor('PalletShiftY', 'Retracted', 'Extended')],
    ['Pallet shift X: retracted sensor, extended by delay', B.oneSensorNear('PalletShiftX')],
    ['', B.oneSensorFar('PalletShiftX')],
    ...C.logicInputs({
      sides: ['A', 'B'], dial: false,
      initialized: idle + escSet,
      lockoutRungs: [['Lockout', 'XIC(' + C.OP + 'LockoutA)XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(Lockout);']],
      dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRun);']],
    }),
    ...C.clearMomentary(),
  ];

  const R02 = [
    ...C.r02Head([7, 19]),
    ['State 4: Start of sequence, re-enters the sequence by where the pallet is', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[' + CC + ']) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Shifts home and the process position clear, escapement open, wait for a pallet from the picks', st(4) + idle + 'XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(7,Control.StateReg);'],
    ['State 10: Pallet at the process position, extend the escapement behind it', '[' + st(7) + ' ,' + st(4) + ' ' + idle_ + ' XIO(PalletRaised) ]XIC(PalletAtProcessPositionOn)XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Escapement extended, shift Y carries the pallet up to the top seat', st(10) + 'XIC(PostPickEscapementExtended)XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Pallet at the top seat, return the shift Y', st(13) + 'XIC(PalletShiftYExtended)XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Shift Y returned, wait for the outfeed conveyor high level to clear', '[' + st(16) + ' XIC(PalletShiftYRetracted) ,' + st(4) + ' ' + idle_ + ' XIC(PalletAtProcessPositionOn) XIC(PalletRaised) ]XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: Outfeed conveyor clear, shift X pushes the pallet onto it', st(19) + 'XIC(OutfeedHighLevelOff)XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Shift X extended, dwell', st(22) + 'XIC(PalletShiftXExtended)XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Dwell done and the process position clear, return the shift X', st(25) + 'TON(PalletShiftXDwell,?,?)XIC(PalletShiftXDwell.DN)XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State ' + CC + ': Cycle Complete', st(28) + 'XIC(PalletShiftXRetracted)MOVE(' + CC + ',Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, return the shifts', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization escapement to the position the pallet sensor calls for', st(100) + idle + 'XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 124: Initialization complete', st(103) + escSet + 'MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const R03 = [
    ...C.r03Head('XIC(SafetyOK)XIC(i_' + BELT + '.Ready)', ['A', 'B'], false),
    ['Pallet memory: at the top seat; cleared with no pallet at the process position and once the pallet is pushed out', '[' + st(16) + ' OTL(PalletRaised) ,' + states([7, 28]) + ' OTU(PalletRaised) ];'],
    ['Post Pick Escapement Control: open while the process position is empty, closed behind the pallet that reaches it', outputRung('q_RetractPostPickEscapement', '[' + st(7) + ' ,' + st(103) + ' XIO(PalletAtProcessPositionOn) ]', 'XIO(Status.State[10]) [XIO(Status.State[103]) ,XIO(PalletAtProcessPositionOn) ]', 1, 0)],
    ['', outputRung('q_ExtendPostPickEscapement', '[' + st(10) + ' ,' + st(103) + ' XIC(PalletAtProcessPositionOn) ]', 'XIO(Status.State[7]) [XIO(Status.State[103]) ,XIC(PalletAtProcessPositionOn) ]', 0, 1)],
    ['Pallet Shift Y Control: carries the pallet from the bottom seat up to the top seat; manual moves need the shift X returned', B.devRung('q_ExtendPalletShiftY', st(13), 'XIO(Status.State[16]) XIO(Status.State[100])', 2, 3, 'XIC(PalletShiftXRetracted) ')],
    ['', B.devRung('q_RetractPalletShiftY', states([16, 100]), 'XIO(Status.State[13])', 3, 2, 'XIC(PalletShiftXRetracted) ')],
    ['Pallet Shift X Control: pushes the pallet onto the outfeed conveyor; manual moves need the shift Y returned', B.devRung('q_ExtendPalletShiftX', st(22), 'XIO(Status.State[28]) XIO(Status.State[100])', 4, 5, 'XIC(PalletShiftYRetracted) ')],
    ['', B.devRung('q_RetractPalletShiftX', states([28, 100]), 'XIO(Status.State[22])', 5, 4, 'XIC(PalletShiftYRetracted) ')],
    ...B.beltRungs(BELT, BELT_LABEL, 6, 7),
  ];

  const A = 'AlarmONS.';
  const R20 = [
    [alarms[0], warnAlarm(0, st(7) + 'MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], H.deviceAlarm(1, 'Lockout', 'q_ExtendPalletShiftY', 'PalletShiftYExtended', 'AlarmTimerPalletShiftYExtended', A + 1)],
    [alarms[2], H.deviceAlarm(2, 'Lockout', 'q_RetractPalletShiftY', 'PalletShiftYRetracted', 'AlarmTimerPalletShiftYRetracted', A + 2)],
    [alarms[3], H.misconfiguredAlarm(3, 'Lockout', 'q_ExtendPalletShiftY', 'q_RetractPalletShiftY', 'i_PalletShiftYExtended', 'i_PalletShiftYRetracted', 'AlarmTimerPalletShiftYMisconfigured', A + 3)],
    [alarms[4], H.deviceAlarm(4, 'Lockout', 'q_ExtendPalletShiftX', 'PalletShiftXExtended', 'AlarmTimerPalletShiftXExtended', A + 4)],
    [alarms[5], H.deviceAlarm(5, 'Lockout', 'q_RetractPalletShiftX', 'PalletShiftXRetracted', 'AlarmTimerPalletShiftXRetracted', A + 5)],
    [alarms[6], H.waitAlarm(6, [25], 5000, 'XIC(PalletAtProcessPositionOn) ', A + 6)],
    [alarms[7], B.beltFaultAlarm(7, BELT, A + 7)],
    [alarms[8], B.beltFullAlarm(8, 'OutfeedHighLevel', A + 8)],
    [alarms[9], B.beltNotRunningAlarm(9, BELT, A + 9)],
    ...C.r20Tail(false),
  ];
  return H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 }, { name: 'R20_Alarms', rungs: R20 }]);
}
module.exports = { PROG, CC, BELT, build };
