'use strict';
// L2_S04_SpikePNP — the indexed station: X / Z / R (spindle) servo PNP with two spike grippers, two load cells, two funnel grippers.
// Form: 1163 L2_S10 (Jason-corrected servo PNP with per-side tracking) + S05_ServoPNP + L2_S01 TubeFeed pass / fail (ConsecFails).
// Permissives (Jason 2026-11-06): Z lowers to pick only with the escapement safe; the escapement reads p_PnpClearOfEscapement.
// v0.10 / 0.10.1 (Jason 2026-11-06): pneumatic faults in the TubeFeed device form; X / Z permissives by interference zone;
// restart by situation - HoldingPart{Side} latches survive every stop, Work{Side} returns from the nest record,
// state 4 re-enters the state the head position and the latches call for; funnel grippers have opened sensors.
// v0.25: the solvent dip moved to L2S03 - no dispense positions, dwell or dispenser handshake; after the release Z lifts to Retract,
// then X to pre-insert. Carried from Jason's returns: Work drops at 127, the held-part latch clears when the gripper opens.
const H = require('../l5xBuild.cjs');
const C = require('./common.cjs');
const V = require('./servo.cjs');
const { st, states, outputRung, waitAlarm, warnAlarm, sealedAlarm } = H;

const PROG = 'L2_S04_SpikePNP', ESC = '\\L2_S04_SpikeEscapement.';
const SIDES = ['Upstream', 'Downstream'], AB = { Upstream: 'A', Downstream: 'B' };
const NEST = (s) => '\\L2_Tracking.p_Data.Nest[NestNumCurrent' + s + ']';
const trk = (s, bit) => NEST(s) + '.PartStatus.Station[StaNum].' + bit;
const working = (s, cond) => '[XIO(Work' + s + ') ,' + cond + ' ]';
const everyHead = (fn) => SIDES.map((s) => working(s, fn(s))).join('');

function build({ S01, S05, TRK, IDXB, PREFIX, STA, STAPRE }) {
  const stateComments = { ...C.baseStates,
    4: 'Wait For Index And Parts', 7: 'Close Funnel Grippers', 10: 'Z Axis To Pick', 13: 'Close Spike Grippers', 16: 'Wait For Escapement Release', 19: 'Z Axis Retract From Pick', 22: 'X Axis To Pre-Insert', 25: 'Z Axis To Place',
    28: 'Oscillate, X Axis To Funnel Open', 31: 'Open Funnel Grippers', 34: 'X Axis To Insert', 37: 'Seat Jog', 40: 'Judge Insertion, Spindle Home', 43: 'Open Spike Grippers', 46: 'Z Axis Retract From Place', 49: 'X Axis To Pick', 52: 'Cycle Complete',
    100: 'Initialization Open Spike Grippers', 103: 'Initialization Retract Z Axis', 106: 'Initialization Spindle Home', 109: 'Initialization Open Funnel Grippers', 112: 'Initialization X Axis To Pick' };
  const alarms = ['Waiting For Parts From The Escapement', 'Waiting For Z Axis To Pick', 'Waiting For Escapement To Release', 'Waiting For Z Axis To Retract',
    'Waiting For X Axis To Pre-Insert', 'Waiting For Z Axis To Place', 'Waiting For X Axis To Funnel Open', 'Waiting For X Axis To Insert', 'Waiting For Spike To Seat', 'Waiting For Spindle To Home', 'Waiting For X Axis To Return To Pick',
    'Spike Upstream Not Engaged', 'Spike Downstream Not Engaged', 'Insertion Force High Upstream', 'Insertion Force High Downstream', 'Spike Upstream Seated Early', 'Spike Downstream Seated Early',
    'Spike Upstream Not Seated', 'Spike Downstream Not Seated', 'Spike Upstream Released, Nest Failed', 'Spike Downstream Released, Nest Failed', 'Consecutive Insertion Failures', 'Waiting For Escapement Safe To Pick',
    'Waiting For Funnel Upstream To Open', 'Waiting For Funnel Downstream To Open', 'Waiting For Funnel Upstream To Close', 'Waiting For Funnel Downstream To Close'];
  const AX = [['XAxis', 'X Axis'], ['ZAxis', 'Z Axis'], ['RAxis', 'Spindle Axis']];
  const servo = V.servoAlarms(AX);
  const xr = [['XAxisPick', 0, 5, 'At Pick Position'], ['XAxisPreInsert', 1, 5, 'At Pre-Insert Position'], ['XAxisFunnelOpen', 2, 5, 'At Funnel Open Position'], ['XAxisInsert', 3, 5, 'At Insert Position'], ['XAxisSeatLimit', 4, 5, 'At Seat Jog Limit']];
  const zr = [['ZAxisPick', 0, 10, 'At Pick Height'], ['ZAxisPlace', 1, 10, 'At Place Height'], ['ZAxisRetract', 2, 10, 'At Retract Height']];
  const rr = [['RAxisHome', 0, 5, 'Spindle At Home']];
  const XP = 'HMI_XAxis.Parameters.Positions', XA = 'iq_XAxis.ActualPosition';

  const tags = [
    ...C.engineTags(S01, PREFIX, stateComments, alarms, servo.list),
    ...V.servoTags(S01, S05, 'XAxis', { label: 'X Axis', ranges: xr, extraMotion: ['Seat_MAJ', 'Seat_MAS'] }),
    ...V.servoTags(S01, S05, 'ZAxis', { label: 'Z Axis', ranges: zr }),
    ...V.servoTags(S01, S05, 'RAxis', { label: 'Spindle Axis', positions: [0, 30, -30], homeSelect: 0, ranges: rr }),
    ...SIDES.flatMap((s) => [H.sintTag('i_LoadCell' + s + 'Byte0', 0, { usage: 'Input', desc: 'Load Cell ' + s + ' Byte 0' }), H.sintTag('i_LoadCell' + s + 'Byte1', 0, { usage: 'Input', desc: 'Load Cell ' + s + ' Byte 1' })]),
    ...SIDES.map((s) => H.boolTag('i_FunnelGripper' + s + 'Opened', { usage: 'Input', desc: 'Funnel ' + s + ' Opened' })),
    H.dintTag('i_DisableSeatJog', 0, { usage: 'Input', constant: true, desc: 'Disable The Seat Jog' }),
    ...SIDES.flatMap((s) => [H.boolTag('q_CloseSpikeGripper' + s, { usage: 'Output', desc: 'Close Spike Gripper ' + s }), H.boolTag('q_OpenSpikeGripper' + s, { usage: 'Output', desc: 'Open Spike Gripper ' + s }),
      H.boolTag('q_CloseFunnelGripper' + s, { usage: 'Output', desc: 'Close Funnel ' + s }), H.boolTag('q_OpenFunnelGripper' + s, { usage: 'Output', desc: 'Open Funnel ' + s })]),
    H.boolTag('q_ActuatorsSafe', { usage: 'Output', desc: 'Actuators Safe For Index' }), H.boolTag('q_StationComplete', { usage: 'Output' }), H.boolTag('q_Pause', { usage: 'Output' }),
    H.boolTag('p_PartsPicked', { usage: 'Public', desc: 'Spikes Taken From Escapement' }), H.boolTag('p_PnpClearOfEscapement', { usage: 'Public', desc: 'Clear Of The Escapement' }),
    // tracking per nest side (S10 form)
    H.boolTag('SingleCycle'), H.boolTag('SingleDisableTracking'), H.dintTag('StaNumPre', 0), H.copyTag(TRK, 'ZeroPartAssyStat', 'ZeroPartAssyStat'),
    ...SIDES.flatMap((s) => [H.dintTag('NestNumCurrent' + s, 0), H.dintTag('NestNumIncoming' + s, 0), H.boolTag('CycleStationA' + s), H.boolTag('CycleStationB' + s), H.boolTag('Lockout' + s), H.boolTag('DryRun' + s),
      H.boolTag('Work' + s), H.boolTag('HoldingPart' + s), H.copyTag(S05, 'SingleResetDelay', 'SingleResetDelay' + s), H.copyTag(S05, 'StationPerformance', 'StationPerformance' + s)]),
    H.boolTag('Holding'),
    // escapement handshake
    H.boolTag('PartsPresented'), H.boolTag('EscapementGrippersOpen'), H.boolTag('EscapementSafeForPick'), H.boolTag('EscapementClear'), ...SIDES.map((s) => H.boolTag('PartLoaded' + s)),
    // head position zones (restart and permissives)
    ...SIDES.flatMap((s) => [H.alarmTimerTag('AlarmTimerFunnelGripper' + s + 'Opened'), H.alarmTimerTag('AlarmTimerFunnelGripper' + s + 'Closed')]),
    H.boolTag('ZAtHeight'), H.boolTag('XInInsertZone'), H.boolTag('XBeyondPreInsert'),
    // grippers
    ...SIDES.flatMap((s) => [H.boolTag('SpikeGripper' + s + 'Closed'), H.boolTag('SpikeGripper' + s + 'Opened'), H.copyTag(S05, 'CloseGripperDelay', 'CloseSpikeGripper' + s + 'Delay', 'Spike ' + s + ' Close Delay'), H.copyTag(S05, 'OpenGripperDelay', 'OpenSpikeGripper' + s + 'Delay', 'Spike ' + s + ' Open Delay'),
      H.boolTag('FunnelGripper' + s + 'Closed'), H.boolTag('FunnelGripper' + s + 'Opened'), H.copyTag(S05, 'CloseGripperDelay', 'CloseFunnelGripper' + s + 'Delay', 'Funnel ' + s + ' Close Delay')]),
    // force
    ...SIDES.flatMap((s) => [H.dintTag('LoadCell' + s + 'Counts', 0, { desc: 'Load Cell ' + s + ' Counts' }), H.realTag('Force' + s, 0, { desc: 'Insertion Force ' + s + ' lb' }), H.copyTag(IDXB, 'MovingAverageA', 'ForceFilter' + s, ''),
      H.boolTag('Engaged' + s), H.boolTag('OverForce' + s), H.boolTag('Seated' + s), H.boolTag('SeatedEarly' + s)]),
    H.realTag('HMI_EngageForce', 0.3, { desc: 'Tube Engaged Force lb' }), H.realTag('HMI_ForceMax', 4.0, { desc: 'Insertion Force Limit lb' }),
    H.realTag('HMI_SeatForce', 2.0, { desc: 'Seated Force lb' }), H.realTag('HMI_SeatWindow', 1.5, { desc: 'Seat Position Window mm' }), H.boolTag('DisableSeatJog'), H.boolTag('SeatJogDone'), H.boolTag('Oscillating'), H.dintTag('OscillateDirection', 0),
    H.copyTag(S01, 'ConsecFails', 'ConsecFails'),
    H.dintCommentTag('HMI_Momentary', [[0, 'Close Spike Gripper Upstream'], [1, 'Open Spike Gripper Upstream'], [2, 'Close Spike Gripper Downstream'], [3, 'Open Spike Gripper Downstream'], [4, 'Close Funnel Gripper Upstream'], [5, 'Open Funnel Gripper Upstream'], [6, 'Close Funnel Gripper Downstream'], [7, 'Open Funnel Gripper Downstream']]),
  ];

  const R00 = [['Subroutine Calls', 'JSR(R01_Inputs,0);'], ['', 'JSR(R02_StateTransitions,0);'], ['', 'JSR(R03_StateLogic,0);'], ['', 'JSR(R04_XAxisServo,0);'], ['', 'JSR(R05_ZAxisServo,0);'], ['', 'JSR(R06_RAxisServo,0);'], ['', 'JSR(R20_Alarms,0);']];
  const R01 = [
    ['Nest & Station Numbers', '[MOVE(' + STA + ',StaNum) MOVE(' + STAPRE + ',StaNumPre) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNumA,NestNumCurrentUpstream) MOVE(\\L2_Tracking.p_Data.Station[StaNumPre].NestNumA,NestNumIncomingUpstream) ,MOVE(\\L2_Tracking.p_Data.Station[StaNum].NestNumB,NestNumCurrentDownstream) MOVE(\\L2_Tracking.p_Data.Station[StaNumPre].NestNumB,NestNumIncomingDownstream) ];'],
  ];
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Load cells: two EX600-AXA bytes to counts, counts to pounds, filtered' : '', 'MUL(i_LoadCell' + s + 'Byte1,256,LoadCell' + s + 'Counts)ADD(LoadCell' + s + 'Counts,i_LoadCell' + s + 'Byte0,LoadCell' + s + 'Counts);']);
    R01.push(['', 'LT(i_LoadCell' + s + 'Byte0,0)ADD(LoadCell' + s + 'Counts,256,LoadCell' + s + 'Counts);']);
    // scaling in the ladder, no HMI zero / span (Jason, 2026-12-10): 12 mA = 2048 counts = 0 lb, a push drives the IN-UVI toward 4 mA = 5 lb
    R01.push(['Force lb: a push drives 12 mA toward 4 mA, 2048 counts = 0 lb, 0.00244 lb per count (5 lb at 4 mA)', 'CPT(Force' + s + ',(2048-LoadCell' + s + 'Counts)*0.00244);']);
    R01.push(['', 'MovingAverage(ForceFilter' + s + ',Force' + s + ',10);']);
  });
  R01.push(['Escapement handshakes', 'XIC(' + ESC + 'p_PartsPresented)OTE(PartsPresented);'], ['', 'XIC(' + ESC + 'p_EscapementGrippersOpen)OTE(EscapementGrippersOpen);'], ['', 'XIC(' + ESC + 'p_EscapementSafeForPick)OTE(EscapementSafeForPick);'], ['', 'XIC(' + ESC + 'p_RotariesReturned)OTE(EscapementClear);']);
  for (const s of SIDES) R01.push(['', 'XIC(' + ESC + 'p_PartLoaded' + s + ')OTE(PartLoaded' + s + ');']);
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Spike grippers: commanded state plus delay' : '', 'XIC(q_CloseSpikeGripper' + s + ')XIO(q_OpenSpikeGripper' + s + ')TON(CloseSpikeGripper' + s + 'Delay,?,?)XIC(CloseSpikeGripper' + s + 'Delay.DN)OTE(SpikeGripper' + s + 'Closed);']);
    R01.push(['', 'XIC(q_OpenSpikeGripper' + s + ')XIO(q_CloseSpikeGripper' + s + ')TON(OpenSpikeGripper' + s + 'Delay,?,?)XIC(OpenSpikeGripper' + s + 'Delay.DN)OTE(SpikeGripper' + s + 'Opened);']);
  });
  SIDES.forEach((s, i) => {
    R01.push([i === 0 ? 'Funnel grippers: opened sensor, closed by delay' : '', 'XIO(i_FunnelGripper' + s + 'Opened)XIC(q_CloseFunnelGripper' + s + ')XIO(q_OpenFunnelGripper' + s + ')TON(CloseFunnelGripper' + s + 'Delay,?,?)XIC(CloseFunnelGripper' + s + 'Delay.DN)OTE(FunnelGripper' + s + 'Closed);']);
    R01.push(['', 'XIC(i_FunnelGripper' + s + 'Opened)XIC(q_OpenFunnelGripper' + s + ')XIO(q_CloseFunnelGripper' + s + ')OTE(FunnelGripper' + s + 'Opened);']);
  });
  R01.push(['Head position zones: Z at a defined height, X in the insert zone', '[XIC(ZAxisPick.InPos) ,XIC(ZAxisPlace.InPos) ,XIC(ZAxisRetract.InPos) ]OTE(ZAtHeight);']);
  R01.push(['', 'CMP(' + XA + ' >= ' + XP + '[1] - 1.0)CMP(' + XA + ' <= ' + XP + '[4] + 1.0)OTE(XInInsertZone);']);
  R01.push(['', 'CMP(' + XA + ' > ' + XP + '[1] + 1.0)OTE(XBeyondPreInsert);']);
  R01.push(['Holding spikes on either side', '[XIC(HoldingPartUpstream) ,XIC(HoldingPartDownstream) ]OTE(Holding);']);
  R01.push(['Disable The Seat Jog - If Required By Application', 'EQ(i_DisableSeatJog,1)OTE(DisableSeatJog);']);
  R01.push(...C.logicInputs({
    sides: ['A', 'B'], dial: true, nestSides: SIDES.map((s) => ({ name: s, ab: AB[s] })),
    initialized: AX.map(([a]) => 'XIC(iq_' + a + '.AxisHomedStatus)').join('') + '[XIO(Holding) XIC(XAxisPick.InPos) XIC(ZAxisRetract.InPos) XIC(RAxisHome.InPos) XIC(SpikeGripperUpstreamOpened) XIC(SpikeGripperDownstreamOpened) XIC(FunnelGripperUpstreamOpened) XIC(FunnelGripperDownstreamOpened) ,XIC(Holding) [XIO(HoldingPartUpstream) ,XIC(SpikeGripperUpstreamClosed) ] [XIO(HoldingPartDownstream) ,XIC(SpikeGripperDownstreamClosed) ] ]',
    lockoutRungs: [['Lockout per nest side, station lockout when both', 'XIC(' + C.OP + 'LockoutA)XIO(ManualMode)OTE(LockoutUpstream);'], ['', 'XIC(' + C.OP + 'LockoutB)XIO(ManualMode)OTE(LockoutDownstream);'], ['', 'XIC(LockoutUpstream)XIC(LockoutDownstream)OTE(Lockout);']],
    dryRunRungs: [['Dry run logic (can add supervisor dry run condition if needed as parallel branch)', '[XIC(' + C.OP + 'DryRunA) ,XIC(g_HMI_DryRun) ]OTE(DryRunUpstream);'], ['', '[XIC(' + C.OP + 'DryRunB) ,XIC(g_HMI_DryRun) ]OTE(DryRunDownstream);']],
  }));
  const cycleStation = (s) => '[XIC(' + NEST(s) + '.PartStatus.PartLoaded) [XIC(' + NEST(s) + '.PartStatus.Station[StaNumPre].Success) ,XIC(' + NEST(s) + '.PartStatus.Station[StaNumPre].Lockout) ] ,XIC(DryRun' + s + ') ][XIO(' + trk(s, 'Attempt') + ') OTE(CycleStationA' + s + ') ,OTE(CycleStationB' + s + ') ];';
  R01.push(['Cycle Station per nest side', cycleStation('Upstream')], ['', cycleStation('Downstream')], ...C.clearMomentary());

  const atX = (n) => 'XIC(XAxis_MAM.PC)XIC(' + n + '.InPos)', atZ = (n) => 'XIC(ZAxis_MAM.PC)XIC(' + n + '.InPos)';
  const resume = st(4) + ' XIC(Holding)';
  const R02 = [
    ...C.r02Head([]),
    ['State 4: Start of sequence, wait for the index with the head at pick; holding spikes it re-enters by the head position', '[XIC(Status.State[3]) XIC(Initialized) ,XIC(Status.State[52]) ,XIC(Status.State[124]) ]XIC(CycleRunning)XIO(Lockout)MOVE(4,Control.StateReg);'],
    ['State 7: Nests on station and spikes presented, close the funnel grippers on the tubes', st(4) + 'XIO(Holding)XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(WorkUpstream) ,XIC(WorkDownstream) ]XIC(PartsPresented)XIC(SS_OK)MOVE(7,Control.StateReg)XIO(SingleDisableTracking)[XIC(WorkUpstream) OTL(' + trk('Upstream', 'Attempt') + ') ,XIC(WorkDownstream) OTL(' + trk('Downstream', 'Attempt') + ') ];'],
    ['State 10: Lower the Z axis to pick while the escapement holds still', st(7) + 'XIC(FunnelGripperUpstreamClosed)XIC(FunnelGripperDownstreamClosed)XIC(EscapementSafeForPick)XIC(SS_OK)MOVE(10,Control.StateReg);'],
    ['State 13: Close the spike grippers', st(10) + atZ('ZAxisPick') + 'XIC(SS_OK)MOVE(13,Control.StateReg);'],
    ['State 16: Wait for the escapement to release the spikes', '[' + st(13) + ' ' + everyHead((s) => 'XIC(SpikeGripper' + s + 'Closed)') + ' ,' + resume + ' XIC(XAxisPick.InPos) XIC(ZAxisPick.InPos) ]XIC(SS_OK)MOVE(16,Control.StateReg);'],
    ['State 19: Spikes released, lift the Z axis clear of the escapement', '[' + st(16) + ' XIC(EscapementGrippersOpen) ,' + resume + ' XIC(XAxisPick.InPos) XIO(ZAtHeight) ]XIC(SS_OK)MOVE(19,Control.StateReg);'],
    ['State 22: X axis to the pre-insert position', '[' + st(19) + ' ' + atZ('ZAxisRetract') + ' ,' + resume + ' XIC(ZAxisRetract.InPos) XIO(XAxisPreInsert.InPos) ]XIC(SS_OK)MOVE(22,Control.StateReg);'],
    ['State 25: Lower the spikes to the tube height', '[' + st(22) + ' ' + atX('XAxisPreInsert') + ' ,' + resume + ' XIC(XAxisPreInsert.InPos) [XIC(ZAxisRetract.InPos) ,XIO(ZAtHeight) ] ]XIC(SS_OK)MOVE(25,Control.StateReg);'],
    ['State 28: Start the oscillation and push the spikes into the funnels', '[' + st(25) + ' ' + atZ('ZAxisPlace') + ' ,' + resume + ' XIC(ZAxisPlace.InPos) XIC(XAxisPreInsert.InPos) ]XIC(SS_OK)MOVE(28,Control.StateReg);'],
    ['State 31: X at funnel open and the spindle oscillating, open the funnel grippers', st(28) + atX('XAxisFunnelOpen') + 'XIC(RAxis_MAM.IP)XIC(SS_OK)MOVE(31,Control.StateReg);'],
    ['State 34: Push the spikes home on the tubes', st(31) + everyHead((s) => 'XIC(FunnelGripper' + s + 'Opened)') + 'XIC(SS_OK)MOVE(34,Control.StateReg);'],
    ['State 37: Jog on until the seating force is seen', st(34) + atX('XAxisInsert') + 'XIO(DisableSeatJog)XIC(SS_OK)MOVE(37,Control.StateReg);'],
    ['State 40: Judge the insertion and home the spindle; a stop mid-insertion is judged as it stands', '[' + st(34) + ' ' + atX('XAxisInsert') + ' XIC(DisableSeatJog) ,' + st(37) + ' XIC(SeatJogDone) XIO(XAxisSeat_MAJ.IP) ,' + resume + ' XIC(XBeyondPreInsert) [XIC(ZAxisPlace.InPos) ,XIO(ZAtHeight) ] ]XIC(SS_OK)MOVE(40,Control.StateReg);'],
    ['State 43: Open the spike grippers', st(40) + 'XIC(RAxis_MAM.PC)XIC(RAxisHome.InPos)XIC(SS_OK)MOVE(43,Control.StateReg);'],
    ['State 46: Lift the Z axis clear of the tubes', st(43) + everyHead((s) => 'XIC(SpikeGripper' + s + 'Opened)') + 'XIC(SS_OK)MOVE(46,Control.StateReg);'],
    ['State 49: X axis back to pick', st(46) + atZ('ZAxisRetract') + 'XIC(SS_OK)MOVE(49,Control.StateReg);'],
    ['State 52: Cycle Complete', st(49) + atX('XAxisPick') + 'MOVE(52,Control.StateReg);'],
    ...C.r02Tail(),
    ['State 100:Start of initialization sequence, open the spike grippers', 'XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);'],
    ['State 103: Initialization retract the Z axis', st(100) + 'XIC(SpikeGripperUpstreamOpened)XIC(SpikeGripperDownstreamOpened)XIC(SS_OK)MOVE(103,Control.StateReg);'],
    ['State 106: Initialization spindle home', st(103) + atZ('ZAxisRetract') + 'XIC(SS_OK)MOVE(106,Control.StateReg);'],
    ['State 109: Initialization open the funnel grippers', st(106) + 'XIC(RAxis_MAM.PC)XIC(RAxisHome.InPos)XIC(SS_OK)MOVE(109,Control.StateReg);'],
    ['State 112: Initialization X axis to pick', st(109) + 'XIC(FunnelGripperUpstreamOpened)XIC(FunnelGripperDownstreamOpened)XIC(SS_OK)MOVE(112,Control.StateReg);'],
    ['State 124: Initialization complete', st(112) + atX('XAxisPick') + 'MOVE(124,Control.StateReg);'],
    ...C.r02End(),
  ];

  const F = (s) => 'ForceFilter' + s + '.Average';
  const perf = (s) => 'XIC(g_MachineBasic.AlwaysOn)StationPerformance(StationPerformance' + s + ',' + trk(s, 'Attempt') + ',' + trk(s, 'Success') + ',g_PresetStationPerformLow,g_PresetStationPerformHigh,\\L2_Tracking.p_Data.Station[StaNum].PerformData.Attempts' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Successes' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Failures' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.Efficiency' + AB[s] + ',\\L2_Tracking.p_Data.Station[StaNum].PerformData.HMIColorStatus' + AB[s] + ');';
  const inWindow = 'CMP(' + XA + ' <= ' + XP + '[3] + HMI_SeatWindow)';
  const work = (s) => '[XIC(Status.State[4]) XIC(CycleStationA' + s + ') XIO(Lockout' + s + ') XIC(PartLoaded' + s + ') ,XIC(Work' + s + ') XIO(Status.State[1]) XIO(Status.State[2]) XIO(Status.State[3]) XIO(Status.State[52]) XIO(Status.State[127]) ,XIC(' + trk(s, 'Attempt') + ') XIO(' + trk(s, 'Success') + ') XIO(' + trk(s, 'Failure') + ') XIO(' + trk(s, 'Lockout') + ') XIO(Status.State[52]) ]OTE(Work' + s + ');';
  const R03 = [
    ...C.r03Head(AX.map(([a]) => 'XIC(iq_' + a + '.ServoActionStatus)XIC(iq_' + a + '.AxisHomedStatus)').join(''), ['A', 'B'], true),
    ['Actuators Safe For Index: funnels open and the head away from the tubes', 'XIC(FunnelGripperUpstreamOpened)XIC(FunnelGripperDownstreamOpened)[XIC(iq_XAxis.AxisHomedStatus) XIC(XAxisPick.InPos) ,XIC(iq_ZAxis.AxisHomedStatus) XIC(ZAxisRetract.InPos) ]OTE(q_ActuatorsSafe);'],
    ['Pause Request To Indexer: starved of spikes', 'XIC(Alarm[0].Active)OTE(q_Pause);'],
    ['Heads working this cycle: a nest with a part, not locked out, a spike presented for it; an attempt without a result (restart) counts', work('Upstream')],
    ['', work('Downstream')],
    ['Spike released at initialization fails its nest', 'XIC(Status.State[100])ONS(ONS.5)XIO(SingleDisableTracking)[XIC(HoldingPartUpstream) OTL(' + trk('Upstream', 'Failure') + ') MOVE(45,' + NEST('Upstream') + '.PartStatus.FailureType) ,XIC(HoldingPartDownstream) OTL(' + trk('Downstream', 'Failure') + ') MOVE(45,' + NEST('Downstream') + '.PartStatus.FailureType) ];'],
    ['Holding a spike from the pick until it is released on the tube or the gripper opens (kept through every stop)', '[' + st(16) + ' XIC(WorkUpstream) OTL(HoldingPartUpstream) ,[' + st(43) + ' ,XIC(SpikeGripperUpstreamOpened) ] OTU(HoldingPartUpstream) ];'],
    ['', '[' + st(16) + ' XIC(WorkDownstream) OTL(HoldingPartDownstream) ,[' + st(43) + ' ,XIC(SpikeGripperDownstreamOpened) ] OTU(HoldingPartDownstream) ];'],
    ['Set Part Tracking If Station Or Side Is Locked Out', 'XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(Status.State[99]) ,XIC(LockoutUpstream) ]XIC(' + NEST('Upstream') + '.PartStatus.PartLoaded)OTL(' + trk('Upstream', 'Lockout') + ');'],
    ['', 'XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(Status.State[99]) ,XIC(LockoutDownstream) ]XIC(' + NEST('Downstream') + '.PartStatus.PartLoaded)OTL(' + trk('Downstream', 'Lockout') + ');'],
    ['Station Complete', 'XIC(' + C.IDX + 'q_WaitStationsComplete)' + SIDES.map((s) => '[XIC(CycleStationB' + s + ') [XIC(' + trk(s, 'Success') + ') ,XIC(' + trk(s, 'Failure') + ') ,XIC(' + trk(s, 'Lockout') + ') ] ,XIO(CycleStationB' + s + ') ]').join('') + 'OTE(q_StationComplete);'],
    ['Oscillate the spindle while inserting', states([28, 31, 34, 37]) + 'OTE(Oscillating);'],
  ];
  SIDES.forEach((s, i) => {
    R03.push([i === 0 ? 'Force watch while inserting: engaged, over force (until seated), seated early, seated' : '', states([28, 31, 34, 37]) + 'XIC(Work' + s + ')GE(' + F(s) + ',HMI_EngageForce)OTL(Engaged' + s + ');']);
    R03.push(['', '[' + states([28, 31, 34]) + ' ,' + st(37) + ' XIO(Seated' + s + ') ]XIC(Work' + s + ')GT(' + F(s) + ',HMI_ForceMax)OTL(OverForce' + s + ');']);
    R03.push(['', states([28, 31, 34]) + 'XIC(Work' + s + ')GE(' + F(s) + ',HMI_SeatForce)CMP(' + XA + ' < ' + XP + '[3] - HMI_SeatWindow)OTL(SeatedEarly' + s + ');']);
    R03.push(['', st(37) + 'XIC(Work' + s + ')GE(' + F(s) + ',HMI_SeatForce)OTL(Seated' + s + ');']);
  });
  R03.push(['', st(4) + SIDES.map((s) => 'OTU(Engaged' + s + ')OTU(OverForce' + s + ')OTU(Seated' + s + ')OTU(SeatedEarly' + s + ')').join('') + ';']);
  R03.push(['Seat jog done: every working side seated, or the jog limit reached', st(37) + '[' + everyHead((s) => 'XIC(Seated' + s + ')') + ' ,GE(' + XA + ',' + XP + '[4]) ]OTE(SeatJogDone);']);
  SIDES.forEach((s, i) => {
    const FT = NEST(s) + '.PartStatus.FailureType';
    R03.push([i === 0 ? 'Judge each insertion once at state 40' : '',
      st(40) + 'ONS(ONS.' + (6 + i) + ')XIC(Work' + s + ')XIO(SingleDisableTracking)XIC(Engaged' + s + ')XIO(OverForce' + s + ')XIO(SeatedEarly' + s + ')[XIC(DisableSeatJog) ,XIC(Seated' + s + ') ' + inWindow + ' ]OTL(' + trk(s, 'Success') + ')MOVE(0,ConsecFails.Count);']);
    R03.push(['', st(40) + 'ONS(ONS.' + (8 + i) + ')XIC(Work' + s + ')XIO(SingleDisableTracking)[XIO(Engaged' + s + ') MOVE(41,' + FT + ') ,XIC(Engaged' + s + ') XIC(OverForce' + s + ') MOVE(42,' + FT + ') ,XIC(Engaged' + s + ') XIO(OverForce' + s + ') XIC(SeatedEarly' + s + ') MOVE(43,' + FT + ') ,XIC(Engaged' + s + ') XIO(OverForce' + s + ') XIO(SeatedEarly' + s + ') XIO(DisableSeatJog) [XIO(Seated' + s + ') ,CMP(' + XA + ' > ' + XP + '[3] + HMI_SeatWindow) ] MOVE(44,' + FT + ') ]OTL(' + trk(s, 'Failure') + ')ADD(ConsecFails.Count,1,ConsecFails.Count);']);
  });
  R03.push(['Handshake to the escapement', 'LIMIT(16,Control.StateReg,49)OTE(p_PartsPicked);']);
  R03.push(['', '[XIC(iq_ZAxis.AxisHomedStatus) XIC(ZAxisRetract.InPos) ,XIC(iq_XAxis.AxisHomedStatus) XIO(XAxisPick.InPos) ]OTE(p_PnpClearOfEscapement);']);
  SIDES.forEach((s, i) => {
    const b = i * 2, f = 4 + i * 2;
    R03.push(['Spike Gripper ' + s + ' Control: closed at pick and while it holds a spike, opened once seated on the tube', outputRung('q_CloseSpikeGripper' + s, '[' + st(13) + ' XIC(Work' + s + ') ,XIC(HoldingPart' + s + ') XIO(Status.State[100]) ]', 'XIO(Status.State[43]) XIO(Status.State[100])', b, b + 1)]);
    R03.push(['', outputRung('q_OpenSpikeGripper' + s, states([43, 100]), '[XIO(Status.State[13]) ,XIO(Work' + s + ') ]', b + 1, b)]);
    R03.push(['Funnel Gripper ' + s + ' Control: closed on the tube from the index until the spike starts on', outputRung('q_CloseFunnelGripper' + s, 'LIMIT(7,Control.StateReg,28)', 'XIO(Status.State[31]) XIO(Status.State[40]) XIO(Status.State[109])', f, f + 1)]);
    R03.push(['', outputRung('q_OpenFunnelGripper' + s, states([31, 40, 109]), 'XIO(Status.State[7])', f + 1, f)]);
  });
  R03.push(['Station Performance per nest side', perf('Upstream')], ['', perf('Downstream')]);

  const R04 = V.servoRoutine('XAxis', {
    permissive: 'XIC(iq_ZAxis.AxisHomedStatus)[XIC(ZAxisRetract.InPos) ,XIC(ZAxisPlace.InPos) CMP(' + XA + ' >= ' + XP + '[1] - 1.0) ]',
    manual: ['Pick', 'PreInsert', 'FunnelOpen', 'Insert', 'SeatLimit'],
    autoComment: 'Auto Mode - 0 pick, 1 pre-insert, 2 funnel open, 3 insert (AutoSpeed[1])', speedStates: [28, 34],
    auto: [V.autoBranch('XAxis', [22], 1), V.autoBranch('XAxis', [28], 2, 1), V.autoBranch('XAxis', [34], 3, 1), V.autoBranch('XAxis', [49, 112], 0)].join(' ,'),
    mamGate: states([22, 28, 34, 49, 112]), ranges: xr,
    extra: [
      ['Auto Jog Axis: seat the spike until the force rises or the jog limit is reached', 'XIO(Status.State[1])XIC(Status.State[37])XIO(SeatJogDone)XIC(XAxisPermissive)XIC(iq_XAxis.ServoActionStatus)XIO(iq_XAxis.JogStatus)XIO(iq_XAxis.MoveStatus)MAJ(iq_XAxis,XAxisSeat_MAJ,0,HMI_XAxis.Parameters.AutoSpeed[1],Units per sec,HMI_XAxis.Parameters.Accel[0],Units per sec2,HMI_XAxis.Parameters.Decel[0],Units per sec2,Trapezoidal,0,0,Units per sec3,Disabled,0,0,None);'],
      ['', '[XIC(SeatJogDone) ,XIO(Status.State[37]) ]XIC(XAxisSeat_MAJ.IP)MAS(iq_XAxis,XAxisSeat_MAS,Jog,Yes,HMI_XAxis.Parameters.Decel[0],Units per sec2,No,0,Units per sec3);'],
    ],
  });
  const R05 = V.servoRoutine('ZAxis', {
    permissive: 'XIC(iq_XAxis.AxisHomedStatus)[XIC(XAxisPick.InPos) [XIC(EscapementSafeForPick) ,XIC(EscapementClear) ] ,XIC(XInInsertZone) ]',
    manual: ['Pick', 'Place', 'Retract'], manualGate: { 0: 'XIC(EscapementSafeForPick) ' },
    autoComment: 'Auto Mode - 0 pick, 1 place, 2 retract',
    auto: [V.autoBranch('ZAxis', [10], 0), V.autoBranch('ZAxis', [25], 1), V.autoBranch('ZAxis', [19, 46, 103], 2)].join(' ,'),
    mamGate: '[' + st(10) + ' XIC(EscapementSafeForPick) ,' + states([19, 25, 46, 103]) + ' ]', ranges: zr,
  });
  const R06 = V.servoRoutine('RAxis', {
    permissive: 'XIC(g_MachineBasic.AlwaysOn)', manual: ['Home', 'OscillatePositive', 'OscillateNegative'], homeDirection: 0,
    before: [['Oscillation: swap the target each time a swing completes', 'XIC(Oscillating)XIC(RAxis_MAM.PC)ONS(RAxisONS.7)SUB(1,OscillateDirection,OscillateDirection);'],
      ['', 'XIO(Oscillating)MOVE(0,OscillateDirection);']],
    autoComment: 'Auto Mode - 0 home, 1 and 2 the oscillation swings while inserting',
    auto: [V.autoBranch('RAxis', [40, 106], 0), 'XIC(Oscillating) EQ(OscillateDirection,0) MOVE(HMI_RAxis.Parameters.Positions[1],RAxisMotionParameters.Position)', 'XIC(Oscillating) EQ(OscillateDirection,1) MOVE(HMI_RAxis.Parameters.Positions[2],RAxisMotionParameters.Position)'].join(' ,'),
    mamGate: '[' + states([40, 106]) + ' ,XIC(Oscillating) ]XIO(RAxis_MAM.IP)', ranges: rr,
  });

  const A = 'AlarmONS.';
  const failWarn = (i, s, code) => warnAlarm(i, st(43) + 'XIC(Work' + s + ')EQ(' + NEST(s) + '.PartStatus.FailureType,' + code + ')', A + i);
  const R20 = [
    ...servo.rungs,
    [alarms[0], warnAlarm(0, st(4) + 'XIO(Holding)XIC(' + C.IDX + 'q_WaitStationsComplete)[XIC(CycleStationAUpstream) ,XIC(CycleStationADownstream) ]XIO(PartsPresented)MOVE(30000,Control.FaultTime)XIC(Status.TimeoutFlt)', A + 0)],
    [alarms[1], waitAlarm(1, [10], 3000, 'XIO(ZAxisPick.InPos) ', A + 1)],
    [alarms[2], waitAlarm(2, [16], 5000, 'XIO(EscapementGrippersOpen) ', A + 2)],
    [alarms[3], waitAlarm(3, [19, 46, 103], 3000, 'XIO(ZAxisRetract.InPos) ', A + 3)],
    [alarms[4], waitAlarm(4, [22], 5000, 'XIO(XAxisPreInsert.InPos) ', A + 4)],
    [alarms[5], waitAlarm(5, [25], 3000, 'XIO(ZAxisPlace.InPos) ', A + 5)],
    [alarms[6], waitAlarm(6, [28], 3000, 'XIO(XAxisFunnelOpen.InPos) ', A + 6)],
    [alarms[7], waitAlarm(7, [34], 3000, 'XIO(XAxisInsert.InPos) ', A + 7)],
    [alarms[8], waitAlarm(8, [37], 5000, 'XIO(SeatJogDone) ', A + 8)],
    [alarms[9], waitAlarm(9, [40, 106], 5000, 'XIO(RAxisHome.InPos) ', A + 9)],
    [alarms[10], waitAlarm(10, [49, 112], 10000, 'XIO(XAxisPick.InPos) ', A + 10)],
    [alarms[11], failWarn(11, 'Upstream', 41)], [alarms[12], failWarn(12, 'Downstream', 41)],
    [alarms[13], failWarn(13, 'Upstream', 42)], [alarms[14], failWarn(14, 'Downstream', 42)],
    [alarms[15], failWarn(15, 'Upstream', 43)], [alarms[16], failWarn(16, 'Downstream', 43)],
    [alarms[17], failWarn(17, 'Upstream', 44)], [alarms[18], failWarn(18, 'Downstream', 44)],
    [alarms[19], warnAlarm(19, st(100) + 'XIC(HoldingPartUpstream)', A + 19)], [alarms[20], warnAlarm(20, st(100) + 'XIC(HoldingPartDownstream)', A + 20)],
    [alarms[21], sealedAlarm(21, 'GT(ConsecFails.Count,ConsecFails.Setpoint)', A + 21)],
    ['', 'XIC(Alarm[21].Active)MOVE(0,ConsecFails.Count);'],
    [alarms[22], waitAlarm(22, [7], 5000, 'XIO(EscapementSafeForPick) ', A + 22)],
    [alarms[23], H.deviceAlarm(23, 'LockoutUpstream', 'q_OpenFunnelGripperUpstream', 'FunnelGripperUpstreamOpened', 'AlarmTimerFunnelGripperUpstreamOpened', A + 23)],
    [alarms[24], H.deviceAlarm(24, 'LockoutDownstream', 'q_OpenFunnelGripperDownstream', 'FunnelGripperDownstreamOpened', 'AlarmTimerFunnelGripperDownstreamOpened', A + 24)],
    [alarms[25], H.deviceAlarm(25, 'LockoutUpstream', 'q_CloseFunnelGripperUpstream', 'FunnelGripperUpstreamClosed', 'AlarmTimerFunnelGripperUpstreamClosed', A + 25)],
    [alarms[26], H.deviceAlarm(26, 'LockoutDownstream', 'q_CloseFunnelGripperDownstream', 'FunnelGripperDownstreamClosed', 'AlarmTimerFunnelGripperDownstreamClosed', A + 26)],
    ...C.r20Tail(true),
  ];
  return H.programXml(PROG, tags, [{ name: 'R00_Main', rungs: R00 }, { name: 'R01_Inputs', rungs: R01 }, { name: 'R02_StateTransitions', rungs: R02 }, { name: 'R03_StateLogic', rungs: R03 },
    { name: 'R04_XAxisServo', rungs: R04 }, { name: 'R05_ZAxisServo', rungs: R05 }, { name: 'R06_RAxisServo', rungs: R06 }, { name: 'R20_Alarms', rungs: R20 }]);
}
module.exports = { PROG, build };
