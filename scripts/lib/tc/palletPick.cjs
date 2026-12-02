'use strict';
// TC_PalletPick — the transfer conveyor's pick positions: two pallets are metered to the pick seats (far = Upstream, near = Downstream)
// by the pick queue escapement and the two pick escapements, the lifts raise them for the L2S11 heads, and the pallets are released
// once the heads have picked them and the beams confirm them empty.
// Escapement rules (Jason 2026-12-02): "If there are no pallets detected at upstream or downstream, then upstream must be extended,
// downstream and queue retracted. Once a pallet is detected at upstream, downstream escapement extends. Once a pallet is detected at
// downstream, queue extends. Once PNP picks all parts and pallet lifts retract, AND Transfer Conveyor Upstream Pallet At Process Position
// is off, upstream and downstream escapements can retract. When upstream / downstream pallet sensors turn off (debounced) upstream
// escapement extends, and process restarts." Raised pallets stay until the PNP has picked them ("If the pallets lift successfully, the
// process must continue"); the beams are read after the lifts lower.
// Form: L2_S04_SpikeEscapement pneumatic half (no tracking writes, no CycleStation, no q_StationComplete) + S03_PartLoad one-sensor
// lifts, sensorless escapements by delay, L2_S01 photoeye debounce. Restart by situation: state 4 re-enters by the pallet and lift sensors.
const H = require('../l5xBuild.cjs');
const C = require('../s4/common.cjs');
const { st, states, outputRung, warnAlarm } = H;

const PROG = 'TC_PalletPick', PNP = '\\L2_S11_MacaroniLoadPNP.';
const SIDES = ['Upstream', 'Downstream'];
const liftsDown = 'XIC(PickLiftUpstreamRetracted)XIC(PickLiftDownstreamRetracted)';
const liftsUp = 'XIC(PickLiftUpstreamExtended)XIC(PickLiftDownstreamExtended)';
const pallets = 'XIC(PalletAtPickUpstream)XIC(PalletAtPickDownstream)';
const noPallet = '[XIO(PalletAtPickUpstream) ,XIO(PalletAtPickDownstream) ]';
const CC = 34;

function build({ S01, PREFIX, STA }) {
  const stateComments = { ...C.baseStates,
    4: 'Start Of Sequence', 7: 'Wait For Pallet At Far Pick', 10: 'Extend Near Escapement', 13: 'Extend Pick Queue Escapement', 16: 'Raise The Lifts', 19: 'Wait For Parts Picked', 22: 'Lower The Lifts',
    25: 'Confirm Pallets Empty', 28: 'Release The Pallets', 31: 'Extend Far Escapement', [CC]: 'Cycle Complete', 100: 'Initialization Lifts', 103: 'Initialization Escapements' };
  const alarms = ['Waiting For Pallet At Far Pick', 'Waiting For Pallet At Near Pick', 'Waiting For Lift Upstream To Raise', 'Waiting For Lift Downstream To Raise', 'Waiting For Lift Upstream To Lower', 'Waiting For Lift Downstream To Lower',
    'Waiting For Parts To Be Picked', 'Parts Still In Pallet Or Process Position Occupied', 'Waiting For Pallets To Leave', 'Waiting For PNP Clear Of The Pick'];

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, []),
    ...SIDES.flatMap((s) => [H.boolTag('i_PickLift' + s + 'Retracted', { usage: 'Input', desc: 'Pick Lift ' + s + ' Lowered' }), H.boolTag('i_PalletAtPick' + s, { usage: 'Input', desc: 'Pallet At Pick ' + s }),
      H.boolTag('i_PartsInPallet' + s, { usage: 'Input', desc: 'Parts In Pallet ' + s })]),
    H.boolTag('i_PalletAtProcessPositionUpstream', { usage: 'Input', desc: 'Pallet At Process Position' }),
    H.boolTag('q_ExtendPickQueueEscapement', { usage: 'Output', desc: 'Extend Pick Queue Escapement' }), H.boolTag('q_RetractPickQueueEscapement', { usage: 'Output', desc: 'Retract Pick Queue Escapement' }),
    ...SIDES.flatMap((s) => [H.boolTag('q_ExtendPickEscapement' + s, { usage: 'Output', desc: 'Extend Escapement ' + s }), H.boolTag('q_RetractPickEscapement' + s, { usage: 'Output', desc: 'Retract Escapement ' + s }),
      H.boolTag('q_ExtendPickLift' + s, { usage: 'Output', desc: 'Raise Pick Lift ' + s }), H.boolTag('q_RetractPickLift' + s, { usage: 'Output', desc: 'Lower Pick Lift ' + s })]),
    ...SIDES.map((s) => H.boolTag('p_PalletReady' + s, { usage: 'Public', desc: 'Pallet ' + s + ' Ready' })), H.boolTag('p_PickSafeForPnp', { usage: 'Public', desc: 'Safe For PNP To Pick' }),
    H.boolTag('PickQueueEscapementExtended'), H.boolTag('PickQueueEscapementRetracted'), H.timerTag('PickQueueEscapementExtendedDelay', 300, 'Pick Queue Extend Delay'), H.timerTag('PickQueueEscapementRetractedDelay', 300, 'Pick Queue Retract Delay'),
    ...SIDES.flatMap((s) => [H.boolTag('PickEscapement' + s + 'Extended'), H.boolTag('PickEscapement' + s + 'Retracted'), H.timerTag('PickEscapement' + s + 'ExtendedDelay', 300, 'Escapement ' + s + ' Extend'), H.timerTag('PickEscapement' + s + 'RetractedDelay', 300, 'Escapement ' + s + ' Retract'),
      H.boolTag('PickLift' + s + 'Retracted'), H.boolTag('PickLift' + s + 'Extended'), H.timerTag('PickLift' + s + 'ExtendedDelay', 300, 'Lift ' + s + ' Raise Delay'),
      H.alarmTimerTag('AlarmTimerPickLift' + s + 'Extended'), H.alarmTimerTag('AlarmTimerPickLift' + s + 'Retracted'),
      H.copyTag(S01, 'TubeALoadedDebounce', 'PalletAtPick' + s + 'Debounce', 'Pallet At Pick ' + s), H.boolTag('PalletAtPick' + s), H.copyTag(S01, 'TubeALoadedDebounce', 'PartsInPallet' + s + 'Debounce', 'Parts In Pallet ' + s), H.boolTag('PartsInPallet' + s),
      H.boolTag('Lockout' + s), H.boolTag('DryRun' + s)]),
    H.copyTag(S01, 'TubeALoadedDebounce', 'PalletAtProcessPositionUpstreamDebounce', 'Pallet At Process Position'), H.boolTag('PalletAtProcessPositionUpstream'),
    H.boolTag('PnpClear'), H.boolTag('PartsPicked'),
    H.dintCommentTag('HMI_Momentary', [[0, 'Extend Pick Queue Escapement'], [1, 'Retract Pick Queue Escapement'], [2, 'Extend Pick Escapement Upstream'], [3, 'Retract Pick Escapement Upstream'], [4, 'Extend Pick Escapement Downstream'], [5, 'Retract Pick Escapement Downstream'],
      [6, 'Raise Pick Lift Upstream'], [7, 'Lower Pick Lift Upstream'], [8, 'Raise Pick Lift Downstream'], [9, 'Lower Pick Lift Downstream']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Station Number', 'MOVE(' + STA + ',StaNum);'],
    ['Pick and place clear of the pick positions, pallets picked', 'XIC(' + PNP + 'p_PnpClearOfPick)OTE(PnpClear);'],
    ['', 'XIC(' + PNP + 'p_PartsPicked)OTE(PartsPicked);'],
  ];
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Pallet and part sensors' : '', 'AOI_Debounce(PalletAtPick' + s + 'Debounce,i_PalletAtPick' + s + ',100,100)XIC(PalletAtPick' + s + 'Debounce.On)OTE(PalletAtPick' + s + ');']);
    R01.push(['', 'AOI_Debounce(PartsInPallet' + s + 'Debounce,i_PartsInPallet' + s + ',100,100)XIC(PartsInPallet' + s + 'Debounce.On)OTE(PartsInPallet' + s + ');']);
  });
  R01.push(['Pallet at the upstream process position (the shift queue after the picks)', 'AOI_Debounce(PalletAtProcessPositionUpstreamDebounce,i_PalletAtProcessPositionUpstream,100,100)XIC(PalletAtProcessPositionUpstreamDebounce.On)OTE(PalletAtProcessPositionUpstream);']);
  R01.push(['Pick queue escapement: no sensors, both ways by delay', 'XIC(q_ExtendPickQueueEscapement)XIO(q_RetractPickQueueEscapement)TON(PickQueueEscapementExtendedDelay,?,?)XIC(PickQueueEscapementExtendedDelay.DN)OTE(PickQueueEscapementExtended);']);
  R01.push(['', 'XIC(q_RetractPickQueueEscapement)XIO(q_ExtendPickQueueEscapement)TON(PickQueueEscapementRetractedDelay,?,?)XIC(PickQueueEscapementRetractedDelay.DN)OTE(PickQueueEscapementRetracted);']);
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Pick escapements: no sensors, both ways by delay' : '', 'XIC(q_ExtendPickEscapement' + s + ')XIO(q_RetractPickEscapement' + s + ')TON(PickEscapement' + s + 'ExtendedDelay,?,?)XIC(PickEscapement' + s + 'ExtendedDelay.DN)OTE(PickEscapement' + s + 'Extended);']);
    R01.push(['', 'XIC(q_RetractPickEscapement' + s + ')XIO(q_ExtendPickEscapement' + s + ')TON(PickEscapement' + s + 'RetractedDelay,?,?)XIC(PickEscapement' + s + 'RetractedDelay.DN)OTE(PickEscapement' + s + 'Retracted);']);
  });
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Pick lifts: lowered sensor, raised by delay' : '', 'XIC(i_PickLift' + s + 'Retracted)XIC(q_RetractPickLift' + s + ')XIO(q_ExtendPickLift' + s + ')OTE(PickLift' + s + 'Retracted);']);
    R01.push(['', 'XIO(i_PickLift' + s + 'Retracted)XIC(q_ExtendPickLift' + s + ')XIO(q_RetractPickLift' + s + ')TON(PickLift' + s + 'ExtendedDelay,?,?)XIC(PickLift' + s + 'ExtendedDelay.DN)OTE(PickLift' + s + 'Extended);']);
  });
  // escapements at the position the pallet sensors call for: far extended; near extended once a pallet is at the far seat; queue extended once both seats are full
  const escapementsSet = 'XIC(PickEscapementUpstreamExtended)[XIC(PalletAtPickUpstream) XIC(PickEscapementDownstreamExtended) ,XIO(PalletAtPickUpstream) XIC(PickEscapementDownstreamRetracted) ][' + pallets + ' XIC(PickQueueEscapementExtended) ,' + noPallet + ' XIC(PickQueueEscapementRetracted) ]';
  const liftsSet = SIDES.map((s) => '[XIC(PickLift' + s + 'Retracted) ,XIC(PickLift' + s + 'Extended) XIC(PalletAtPick' + s + ') ]').join('');
  R01.push(...C.logicInputs({
    sides: ['A', 'B'], dial: false,
    initialized: escapementsSet + liftsSet,
    lockoutRungs: [['Lockout per side, station lockout when both', 'XIC(' + C.OP + 'LockoutA)XIO(ManualMode)OTE(LockoutUpstream);'], ['', 'XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(LockoutDownstream);'], ['', 'XIC(LockoutUpstream)XIC(LockoutDownstream)OTE(Lockout);']],
    dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) ,XIC(g_HMI_DryRun) ]OTE(DryRunUpstream);'], ['', '[XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRunDownstream);']],
  }));
  R01.push(...C.clearMomentary());

  const emptied = (s) => '[XIO(PartsInPallet' + s + ') ,XIC(Lockout' + s + ') ,XIC(DryRun' + s + ') ]';
  const liftsMixed = '[XIO(PickLiftUpstreamRetracted) ,XIO(PickLiftDownstreamRetracted) ][XIO(PickLiftUpstreamExtended) ,XIO(PickLiftDownstreamExtended) ]';
  const R02 = [
    ...C.r02Head([7, 10, 19, 25, 28]),
    ['State 4: Start of sequence, re-enters the sequence by where the pallets and lifts are', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[' + CC + ']) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: No pallet at the far pick: far escapement extended, near and queue retracted, wait for a pallet at the far seat', st(4) + liftsDown + 'XIO(PalletAtPickUpstream)XIC(SS_OK)MOVE(7,Control.StateReg);'],
    ['State 10: Pallet at the far pick, extend the near escapement and wait for the second pallet', '[' + st(7) + ' XIC(PalletAtPickUpstream) ,' + st(4) + ' ' + liftsDown + ' XIC(PalletAtPickUpstream) XIO(PalletAtPickDownstream) ]XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Pallet at the near pick, extend the queue escapement behind it', '[' + st(10) + ' XIC(PickEscapementDownstreamExtended) XIC(PalletAtPickDownstream) ,' + st(4) + ' ' + liftsDown + ' ' + pallets + ' ]XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Both pallets held at the picks, raise the lifts once the pick and place is clear', '[' + st(13) + ' XIC(PickQueueEscapementExtended) XIC(PnpClear) ,' + st(4) + ' ' + liftsMixed + ' XIC(PnpClear) ]XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Pallets presented, wait for the pick and place to pick them; raised pallets stay until they are picked', '[' + st(16) + ' ,' + st(4) + ' ]' + liftsUp + 'XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: Parts picked, lower the lifts once the pick and place is clear', st(19) + 'XIC(PartsPicked)XIC(PnpClear)XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Lifts down, confirm the pallets empty and the process position clear', st(22) + liftsDown + 'XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Both beams off and the process position clear, retract the pick escapements to release the pallets', st(25) + emptied('Upstream') + emptied('Downstream') + 'XIO(PalletAtProcessPositionUpstream)XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State 31: Both pallets gone from the picks, extend the far escapement for the next pallets', st(28) + 'XIC(PickEscapementUpstreamRetracted)XIC(PickEscapementDownstreamRetracted)XIO(PalletAtPickUpstream)XIO(PalletAtPickDownstream)XIC(SS_OK)MOVE(31,Control.StateReg);'],
    ['State ' + CC + ': Cycle Complete', st(31) + 'XIC(PickEscapementUpstreamExtended)MOVE(' + CC + ',Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, lower the lifts that hold no pallet, hold the lifts that do', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization escapements to the position the pallet sensors call for', st(100) + liftsSet + 'XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 124: Initialization complete', st(103) + escapementsSet + 'MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const R03 = [
    ...C.r03Head('XIC(SafetyOK)', ['A', 'B'], false),
    ['Handshake to the pick and place: a pallet with parts on a raised lift', st(19) + 'XIC(PickLiftUpstreamExtended)XIC(PartsInPalletUpstream)OTE(p_PalletReadyUpstream);'],
    ['', st(19) + 'XIC(PickLiftDownstreamExtended)XIC(PartsInPalletDownstream)OTE(p_PalletReadyDownstream);'],
    ['', st(19) + liftsUp + 'OTE(p_PickSafeForPnp);'],
    ['Pick Queue Escapement Control: retracted until the near seat is filled, extended behind the second pallet', outputRung('q_RetractPickQueueEscapement', '[' + states([7, 10]) + ' ,' + st(103) + ' ' + noPallet + ' ]', 'XIO(Status.State[13]) [XIO(Status.State[103]) ,' + noPallet + ' ]', 1, 0)],
    ['', outputRung('q_ExtendPickQueueEscapement', '[' + st(13) + ' ,' + st(103) + ' ' + pallets + ' ]', 'XIO(Status.State[7]) XIO(Status.State[10]) [XIO(Status.State[103]) ,' + pallets + ' ]', 0, 1)],
    ['Pick Escapement Upstream Control: the far stop, retracted only to release the pallets', outputRung('q_RetractPickEscapementUpstream', st(28), 'XIO(Status.State[31]) XIO(Status.State[103])', 3, 2)],
    ['', outputRung('q_ExtendPickEscapementUpstream', states([31, 103]), 'XIO(Status.State[28])', 2, 3)],
    ['Pick Escapement Downstream Control: the near stop, retracted until a pallet is at the far seat and to release', outputRung('q_RetractPickEscapementDownstream', '[' + states([7, 28]) + ' ,' + st(103) + ' XIO(PalletAtPickUpstream) ]', 'XIO(Status.State[10]) [XIO(Status.State[103]) ,XIO(PalletAtPickUpstream) ]', 5, 4)],
    ['', outputRung('q_ExtendPickEscapementDownstream', '[' + st(10) + ' ,' + st(103) + ' XIC(PalletAtPickUpstream) ]', 'XIO(Status.State[7]) XIO(Status.State[28]) [XIO(Status.State[103]) ,XIC(PalletAtPickUpstream) ]', 4, 5)],
  ];
  // lifts: manual moves need the pick and place clear (the S04 rotary form); the auto seal is not gated, the raised status is delay-derived off the command
  const liftRung = (out, onStates, sealOff, momOn, momOff) =>
    '[XIO(Status.State[1]) [' + onStates + ' ,XIC(' + out + ') ' + sealOff + ' ] ,XIC(Status.State[1]) XIC(PnpClear) [XIC(HMI_Momentary.' + momOn + ') ,XIC(' + out + ') XIO(HMI_Momentary.' + momOff + ') ] ]OTE(' + out + ');';
  SIDES.forEach((s, i) => {
    const b = 6 + i * 2;
    R03.push(['Pick Lift ' + s + ' Control: raised while the pallets are picked, lowered to release them, held at initialization with a pallet on it',
      liftRung('q_ExtendPickLift' + s, '[' + st(16) + ' ,' + st(100) + ' XIC(PalletAtPick' + s + ') ]', 'XIO(Status.State[22]) [XIO(Status.State[100]) ,XIC(PalletAtPick' + s + ') ]', b, b + 1)]);
    R03.push(['', liftRung('q_RetractPickLift' + s, '[' + st(22) + ' ,' + st(100) + ' XIO(PalletAtPick' + s + ') ]', 'XIO(Status.State[16]) [XIO(Status.State[100]) ,XIO(PalletAtPick' + s + ') ]', b + 1, b)]);
  });

  const A = 'AlarmONS.';
  const R20 = [
    [alarms[0], warnAlarm(0, st(7) + 'MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], warnAlarm(1, st(10) + 'XIC(PickEscapementDownstreamExtended)XIO(PalletAtPickDownstream)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 1)],
    [alarms[2], H.deviceAlarm(2, 'LockoutUpstream', 'q_ExtendPickLiftUpstream', 'PickLiftUpstreamExtended', 'AlarmTimerPickLiftUpstreamExtended', A + 2)],
    [alarms[3], H.deviceAlarm(3, 'LockoutDownstream', 'q_ExtendPickLiftDownstream', 'PickLiftDownstreamExtended', 'AlarmTimerPickLiftDownstreamExtended', A + 3)],
    [alarms[4], H.deviceAlarm(4, 'LockoutUpstream', 'q_RetractPickLiftUpstream', 'PickLiftUpstreamRetracted', 'AlarmTimerPickLiftUpstreamRetracted', A + 4)],
    [alarms[5], H.deviceAlarm(5, 'LockoutDownstream', 'q_RetractPickLiftDownstream', 'PickLiftDownstreamRetracted', 'AlarmTimerPickLiftDownstreamRetracted', A + 5)],
    [alarms[6], warnAlarm(6, st(19) + 'XIO(PartsPicked)MOVE(60000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 6)],
    [alarms[7], warnAlarm(7, st(25) + 'MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 7)],
    [alarms[8], warnAlarm(8, st(28) + 'XIC(PickEscapementUpstreamRetracted)XIC(PickEscapementDownstreamRetracted)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 8)],
    [alarms[9], warnAlarm(9, '[' + st(13) + ' XIC(PickQueueEscapementExtended) ,' + st(19) + ' XIC(PartsPicked) ]XIO(PnpClear)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 9)],
    ...C.r20Tail(false),
  ];
  return H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 }, { name: 'R20_Alarms', rungs: R20 }]);
}
module.exports = { PROG, CC, build };
