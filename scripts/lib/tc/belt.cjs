'use strict';
// Transfer conveyor belt (PowerFlex 525, the L2_S01 Dereeler payout form from job 1146) and the one-rung-two-modes device form
// with a manual-only permissive (the TC_PalletPick lift form, Jason 2026-12-02: interlocks on the manual bracket only).
const H = require('../l5xBuild.cjs');
const { st } = H;

// belt tags: drive parameters cloned from the Dereeler payout, speed setpoint, frequency, manual latch, run bit, fault timers, high-level photoeye
function beltTags(DER, S01, name, label, hz) {
  return [
    H.copyTag(DER, 'i_PayoutA', 'i_' + name, label + ' VFD'), H.copyTag(DER, 'q_PayoutA', 'q_' + name, label + ' VFD'),
    H.dintTag('HMI_' + name + 'Speed', hz, { desc: label + ' Speed Hz' }), H.dintTag(name + 'Frequency', 0, { desc: label + ' Freq 0.01 Hz' }),
    H.boolTag(name + 'ManLatch'), H.boolTag('Run' + name), H.timerTag('AlarmTimer' + name + 'Fault', 1000, 'Alarm Timer'), H.timerTag('AlarmTimer' + name + 'NotRunning', 3000, 'Alarm Timer'),
  ];
}
// R03: forward + frequency, fault clear, manual run latch, run while the cycle runs, start / stop
function beltRungs(name, label, momRun, momStop) {
  return [
    [label + ' VFD Control: runs while the cycle runs', 'XIC(g_MachineBasic.AlwaysOn)[OTE(q_' + name + '.Forward) ,LIMIT(0,HMI_' + name + 'Speed,60) CPT(' + name + 'Frequency,HMI_' + name + 'Speed*100) MOVE(' + name + 'Frequency,q_' + name + '.FreqCommand) ];'],
    ['', 'XIC(i_' + name + '.Faulted)XIC(FaultReset)OTE(q_' + name + '.ClearFaults);'],
    ['', 'XIC(Status.State[1])XIC(HMI_Momentary.' + momRun + ')OTL(' + name + 'ManLatch);'],
    ['', 'XIC(' + name + 'ManLatch)[XIC(HMI_Momentary.' + momStop + ') ,XIO(Status.State[1]) ]OTU(' + name + 'ManLatch);'],
    ['', '[XIC(Status.State[1]) XIC(' + name + 'ManLatch) ,XIO(Status.State[1]) XIC(CycleRunning) ]XIC(SafetyOK)OTE(Run' + name + ');'],
    ['', 'XIC(Run' + name + ')OTE(q_' + name + '.Start);'],
    ['', 'XIO(Run' + name + ')OTE(q_' + name + '.Stop);'],
  ];
}
// R20: drive faulted (sealed, 1 s), commanded to run and not running (sealed, 3 s - Jason 2026-12-03), belt full (warning on the high-level photoeye)
const beltFaultAlarm = (i, name, ons) => H.sealedAlarm(i, 'XIC(SafetyOK) XIC(i_' + name + '.Faulted) TON(AlarmTimer' + name + 'Fault,?,?) XIC(AlarmTimer' + name + 'Fault.DN)', ons);
const beltNotRunningAlarm = (i, name, ons) => H.sealedAlarm(i, 'XIC(Run' + name + ') XIO(i_' + name + '.Active) TON(AlarmTimer' + name + 'NotRunning,?,?) XIC(AlarmTimer' + name + 'NotRunning.DN)', ons);
const beltFullAlarm = (i, highLevel, ons) => H.warnAlarm(i, 'XIC(' + highLevel + 'On)', ons);

// device output rung: auto seal-in bracket, manual momentary bracket with its own permissive
const devRung = (out, onStates, sealOff, momOn, momOff, manualPerm = '') =>
  '[XIO(Status.State[1]) [' + onStates + ' ,XIC(' + out + ') ' + sealOff + ' ] ,XIC(Status.State[1]) ' + manualPerm + '[XIC(HMI_Momentary.' + momOn + ') ,XIC(' + out + ') XIO(HMI_Momentary.' + momOff + ') ] ]OTE(' + out + ');';

// derived device states (Jason 2026-09-01, four forms)
const twoSensor = (dev, dir, opp) => 'XIC(i_' + dev + dir + ')XIO(i_' + dev + opp + ')XIC(q_' + (dir === 'Extended' ? 'Extend' : 'Retract') + dev + ')XIO(q_' + (dir === 'Extended' ? 'Retract' : 'Extend') + dev + ')OTE(' + dev + dir + ');';
const oneSensorNear = (dev) => 'XIC(i_' + dev + 'Retracted)XIC(q_Retract' + dev + ')XIO(q_Extend' + dev + ')OTE(' + dev + 'Retracted);';
const oneSensorFar = (dev) => 'XIO(i_' + dev + 'Retracted)XIC(q_Extend' + dev + ')XIO(q_Retract' + dev + ')TON(' + dev + 'ExtendedDelay,?,?)XIC(' + dev + 'ExtendedDelay.DN)OTE(' + dev + 'Extended);';
const noSensor = (dev, dir) => { const c = dir === 'Extended' ? 'Extend' : 'Retract', o = dir === 'Extended' ? 'Retract' : 'Extend'; return 'XIC(q_' + c + dev + ')XIO(q_' + o + dev + ')TON(' + dev + dir + 'Delay,?,?)XIC(' + dev + dir + 'Delay.DN)OTE(' + dev + dir + ');'; };
// a debounced photoeye is two bits, On and Off, off one AOI_Debounce (Jason 2026-12-03, his 0.19 return): waits for clear use XIC(XOff), presence XIC(XOn)
const debounce = (name) => 'AOI_Debounce(' + name + 'Debounce,i_' + name + ',100,100)[XIC(' + name + 'Debounce.On) OTE(' + name + 'On) ,XIC(' + name + 'Debounce.Off) OTE(' + name + 'Off) ];';
const debounceTags = (S01, name, desc) => [H.copyTag(S01, 'TubeALoadedDebounce', name + 'Debounce', desc), H.boolTag(name + 'On'), H.boolTag(name + 'Off')];

module.exports = { beltTags, beltRungs, beltFaultAlarm, beltNotRunningAlarm, beltFullAlarm, devRung, twoSensor, oneSensorNear, oneSensorFar, noSensor, debounce, debounceTags, st };
