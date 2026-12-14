#!/usr/bin/env node
'use strict';
/**
 * doc1163_s10_recovery.cjs — the recovery document for 1163 L2_S10 / L2_S14 (v0.26, Jason 2026-12-11):
 * how a coil in progress is recovered, and what changed against the v0.25 L2_S10 program (Jason's Dec 11 export + the recovery).
 *   node scripts/doc1163_s10_recovery.cjs   -> Deliveries/1163/1163_L2S10_CoilRecovery.docx (+ _history stamp), html in build-inputs/out
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', B = D + '/build-inputs', O = B + '/out', H_ = D + '/_history';
const ISO = new Date().toISOString().slice(0, 10), VERSION = '0.29';
const NAME = '1163_L2S10_CoilRecovery';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const c = (s) => '<code>' + esc(s) + '</code>';
const table = (head, rows, widths) => '<table>' + (widths ? '<colgroup>' + widths.map((w) => '<col style="width:' + w + '">').join('') + '</colgroup>' : '') +
  '<tr>' + head.map((h) => '<th>' + h + '</th>').join('') + '</tr>' + rows.map((r) => '<tr>' + r.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('\n') + '</table>';

const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>1163 L2S10 / L2S14 Tube Coiler - Coil Recovery (v0.29)</title>
<style>
@page { size: 8.5in 11in; margin: 0.5in 0.55in; }
body { font-family: Calibri, sans-serif; font-size: 9pt; color: #000; }
h1 { font-size: 14pt; margin: 0 0 3pt 0; }
h2 { font-size: 11pt; margin: 12pt 0 4pt 0; border-bottom: 1pt solid #666; padding-bottom: 1pt; }
h3 { font-size: 9.5pt; margin: 8pt 0 3pt 0; }
table { border-collapse: collapse; width: 100%; margin-bottom: 7pt; }
td, th { border: 0.5pt solid #999; padding: 2pt 4pt; vertical-align: top; font-size: 8.5pt; text-align: left; }
th { background: #E8E8E8; font-weight: bold; }
code { font-family: Consolas, monospace; font-size: 8pt; }
.sub { font-size: 9pt; margin: 0 0 8pt 0; color: #333; }
p { margin: 0 0 5pt 0; }
</style></head><body>
<h1>1163 Haemonetics &ndash; L2S10 Blue Tube Coiler / L2S14 Clear Tube Coiler: coil recovery</h1>
<p class="sub">v0.29, Dec 14 2026 &middot; programs L2_S10_BlueTubeCoiler and L2_S14_ClearTubeCoiler (same logic, own devices) &middot; base: Jason&rsquo;s Dec 11 program export of L2_S10 on the v0.25 project &middot; file 1163_Haemonetics.L5X</p>

<h2>1. The rule</h2>
<p>A tube held by the spike gripper is never released by initialization. Whatever stopped the station (fault, safety stop, manual, lockout, power cycle), the cycle picks up where the coil is and finishes it. State 100 runs only when nothing is held.</p>
${table(['Stop', 'What the heads do', 'On reset and Cycle Start'], [
  ['Safety stop (category 0)', 'STO drops every axis. Nothing is commanded: no MAS. Cams stay programmed in the controller (' + c('PositionCamStatus') + ' survives the drive disable).', 'State 0 &rarr; 2 &rarr; by situation (section 2).'],
  ['X drive fault mid coil', 'X stops on the drive. Z and R stay cammed to the X command; the X command re-reads the actual on enable (ask 116).', '2 &rarr; 121: the cammed heads are left alone, 25 &rarr; 28 (nothing to lock) &rarr; 31 moves X to place and the heads follow the profile to the coil end.'],
  ['Z or R drive fault mid coil', 'The faulted head drops its cam. X stops: ' + c('MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,HMI_XAxis.Parameters.Decel[0],...)') + ' in state 127 at Decel[0] (ask 118).', '2 &rarr; 121: the un-cammed head moves to the profile position for where X stands, 28 locks it there, 31 finishes the coil.'],
  ['Any other fault (gripper, nest, timeout)', 'X stops as above if a move is in progress. Cams stay.', '2 &rarr; by situation.'],
  ['Manual mode mid coil', 'Auto cams released (' + c('MAS Position Cam') + ' on state 1 and not CamJog). The tube stays held; the manual cam jog form of 0.7.6 is unchanged.', 'Back to auto: 2 &rarr; by situation. A tube released by hand in manual: 100 fails that nest (Failure 101 / 141, Coil Interrupted warning).'],
  ['Power cycle', c('CoilStarted{Side}') + ' is an OTL/OTU latch, so it survives prescan.', '2 &rarr; by situation.'],
], ['110pt', '', ''])}

<h2>2. Re-entry from state 2 by situation</h2>
<p>One destination per rung; the resume branches sit on the destination rungs in the S05_ServoPNP form. Every branch needs ${c('XIO(Initialized)')}, ${c('CycleRunning')} and ${c('SS_OK')}.</p>
${table(['Situation', 'Test (held sides)', 'Goes to', 'Then'], [
  ['A &ndash; nothing held', c('XIO(CoilStartedUpstream) XIO(CoilStartedDownstream)'), '100', 'Normal initialization 100 &rarr; 103 &rarr; 106 &rarr; 109 &rarr; 112 &rarr; 124 &rarr; 127.'],
  ['B &ndash; held, tube still down in the nest', 'a held side with ' + c('ZAxis{Side}Pick.InPos'), '13', 'Coil grippers open to the coil diameter, 16 &rarr; 19 pretension, 22 Z to coil start, 25 nests close, 28 lock, 31 coil.'],
  ['D &ndash; coil finished, still held at place', c('XAxisPlace.InPos') + ', every held side ' + c('RAxis{Side}Coil.InPos') + ' and not at pick', '34', 'Heads released from X, 37 Z to place, 40 coil grippers close, 43 spike grippers open (latch clears), 46 &rarr; 55.'],
  ['C &ndash; anywhere else mid coil', 'held, no held side at pick, and (X not at place or a held side not at the coil end)', '121', 'Heads back onto the profile (section 3) &rarr; 25 &rarr; 28 &rarr; 31.'],
], ['120pt', '', '36pt', ''])}
<p>Precedence: B over D over C (the rung conditions are exclusive). A side that is not held is ignored by every test; a working side without a tube (stopped before 13) simply restarts from 100 with the others.</p>

<h2>3. State 121: heads back onto the profile</h2>
<p>The slave cam is incremental from the lock point, so a head must stand on the profile before it locks. m is the master position: 0 with X at place, CoilTravel (= coil start &minus; place) with X at coil start. R and Z were unchanged in their meaning; only the lock position moved.</p>
${table(['Value', 'Computed as', 'Rung'], [
  [c('CamLockPosition'), 'X actual &minus; ' + c('HMI_XAxis.Parameters.Positions[1]') + ', clamped 0..CoilTravel; CoilTravel when ' + c('XAxisCoilStart.InPos') + ' (the unchanged normal cycle)', 'R03, states 121 and 28'],
  [c('RotaryProfileOffset'), 'RotaryCoilTravel &times; (CoilTravel &minus; m) / CoilTravel &nbsp;(the rotary profile is one straight segment)', 'R03, states 121 and 28'],
  [c('ZProfileOffset'), 'linear inside the ZCam segment that contains m: ZCam[k].Slave + (ZCam[k+1].Slave &minus; ZCam[k].Slave) &times; (m &minus; ZCam[k].Master) / (ZCam[k+1].Master &minus; ZCam[k].Master); segments beyond ' + c('ZCamLength') + ' ignored', 'R03, state 121'],
  ['R target', c('HMI_RAxis{Side}.Parameters.Positions[0]') + ' + RotaryProfileOffset at AutoSpeed[0], Accel[0] / Decel[0]', 'R07 / R08 staging, MAM at 121 with ' + c('XIO(PositionCamStatus)')],
  ['Z target', c('HMI_ZAxis{Side}.Parameters.Positions[3]') + ' + ZProfileOffset at AutoSpeed[0], Accel[0] / Decel[0]', 'R05 / R06 staging, MAM at 121 with ' + c('XIO(PositionCamStatus)')],
  ['121 &rarr; 25', 'each working side: cammed, or MAM.PC with R within 1.0 deg and Z within 0.2 mm of the target (literals, ask 112)', 'R02'],
  ['28 lock', c('MAPC(..., CoilStartPosition, CamLockPosition, New Cam, Command, Reverse Only)') + ' per axis, only with ' + c('PositionCamStatus') + ' off', 'R03'],
  ['Alarm 25 / 26', 'Waiting For Heads Upstream / Downstream To Profile: 5 s in 121 with a head off target', 'R20'],
], ['90pt', '', '120pt'])}
<p>Worked example (StepMethod, CoilTravel 737.5 as delivered, coil &Oslash; 76 pitch 4.2 &rarr; RotaryCoilTravel 1112.0 deg; m = X &minus; place): X stopped 500 past place &rarr; m 500, R home + 358.1 deg, Z coil start &minus; 7 mm (segment 400..600). X stopped 82 past place &rarr; R home + 988.4 deg, Z coil start &minus; 25.4 mm (segment 80..85).</p>

<h2>4. Changes against the v0.25 L2_S10 program</h2>
<h3>4a. Taken in from Jason&rsquo;s Dec 11 export (kept as sent)</h3>
${table(['Area', 'Change'], [
  ['Z coil profile', 'Three methods selected by program tag: ' + c('StepMethod') + ' (1, eight points: 0/&minus;35, 80/&minus;32, 85/&minus;15.5, 350/&minus;15.5, 400/&minus;7, 600/&minus;7, 625/0, CoilTravel/0), ' + c('OriginalMethod') + ' (two points, &minus;ZCoilTravel to 0), ' + c('SingleHeight') + ' (two points, flat). ZCam is CAM[15].'],
  ['Rotary coil end', c('RAxis{Side}Coil') + ' AOI_RangeCheck on RotaryCoilTravel (R07 / R08).'],
  ['Fault times', '5 s on the per-move waits (was 3 s); coil move 15 s, X return 10 s.'],
  ['Alarms 23 / 24', 'Waiting For Nest Opener Upstream / Downstream To Extend.'],
  ['R04 manual moves', 'X manual moves blocked while a cam jog is on (kept; the HRTEST.11 bypass removed).'],
  ['Auto cams', 'MAPC MasterDirection Reverse Only (manual jog stays Bi-Directional).'],
], ['90pt', ''])}
<h3>4b. Recovery (v0.26)</h3>
${table(['Routine', 'Rung', 'Was (export)', 'Now'], [
  ['R01', 'Initialized', c('InitializedA') + ' (all home, nothing held) and ' + c('InitializedB') + ' (coil done, held at place)', 'one ' + c('Initialized') + ' = the v0.25 rung (all home, grippers released, no cam jog)'],
  ['R01', 'Single step', c('XIC(HRTEST.1)') + ' branch on SingleCycleB', 'v0.25 form, no bypass'],
  ['R02', 'State 2 / 3 / 4', 'InitializedA / B', c('Initialized')],
  ['R02', 'State 13', 'from 10 only', '+ situation B branch'],
  ['R02', 'State 25', 'from 22 only', '+ from 121 with every working head on the profile'],
  ['R02', 'State 28', 'from 25 or 121 (nests not re-closed after 121)', 'from 25 only; 121 goes through 25 so the nests are closed'],
  ['R02', 'State 34', '+ from 3 with InitializedB', '+ situation D branch (from 2)'],
  ['R02', 'State 100', 'nothing held test by gripper and X position', c('XIO(CoilStartedUpstream) XIO(CoilStartedDownstream)')],
  ['R02', 'State 115, 118', 'held path: 115 engage grippers &rarr; 118 Z to coil start &rarr; 106 &rarr; 109 or 121', 'removed'],
  ['R02', 'State 103 / 106 / 109', 'branches for 115 / 118, 109 rung with two destinations (109 / 121)', 'v0.25 texts, one destination; 109 with the Debug.0 bypass'],
  ['R02', 'State 121', 'from 106 with a spike gripper closed', 'situation C from state 2 (new rung after 112)'],
  ['R03', 'Work{Side}', 'dropped in 1 / 2 / 3 / 55 / 127', '+ ' + c('XIC(CoilStarted{Side})') + ': a held side keeps working'],
  ['R03', 'CoilStarted{Side}', 'OTE sealed from 10, dropped at 46 / 103 / 127', c('OTL') + ' at 13 (spike gripper confirmed closed), ' + c('OTU') + ' on ' + c('SpikeGripper{Side}Opened') + ' alone (0.29; 0.26 had 43 in parallel)'],
  ['R03', 'Coil interrupted (ONS)', 'at 100 on CoilStarted', 'at 100 on ' + c('Station[StaNum].Attempt') + ' and not ' + c('Success') + ' (playbook 7b)'],
  ['R03', 'Spike gripper close', 'from 10 or 115', 'from 10, held while ' + c('CoilStarted{Side}') + ' and not 43'],
  ['R03', 'Spike open / coil grippers', '115 terms', 'v0.25 form'],
  ['R03', 'Profile rung', c('MCCP(ZCam_MCCP,ZCam,8,...)') + ' for every method', c('ZCamLength') + ' 8 / 2 set on the rung, MCCP length = ZCamLength (ask 118)'],
  ['R03', 'CamLockPosition, offsets', '&ndash;', 'two new rungs before the lock rungs (section 3)'],
  ['R03', 'Lock (28)', 'both MAPC at CoilTravel, unconditional', 'per axis with ' + c('XIO(PositionCamStatus)') + ', at CamLockPosition'],
  ['R03', 'Release (34)', 'at 34', '+ on state 1 and not CamJog while cammed'],
  ['R04', 'Fault stop', '&ndash;', c('XIC(Status.State[127]) XIC(XAxis_MAM.IP) MAS(...Move, HMI_XAxis.Parameters.Decel[0])')],
  ['R05 / R06', 'Z staging + MAM', '118 branch', '121 branch: Positions[3] + ZProfileOffset at AutoSpeed[0]; MAM at 121 only when not cammed'],
  ['R07 / R08', 'R staging + MAM', '&ndash;', '121 branch: Positions[0] + RotaryProfileOffset at AutoSpeed[0]; MAM at 121 only when not cammed'],
  ['R20', 'Test / slow bypasses', c('XIO(TestStationMode)') + ', ' + c('XIO(SlowMode)'), c('XIO(Debug.0)') + ', ' + c('XIO(Debug.1)')],
  ['R20', 'Alarms 19 / 20', 'on CoilStarted at 100', 'on Attempt without Success at 100'],
  ['R20', 'Alarms 25 / 26', '&ndash;', 'Waiting For Heads Upstream / Downstream To Profile (121, 5 s)'],
], ['50pt', '95pt', '', ''])}
<h3>4c. Tags</h3>
${table(['Added', 'Removed'], [
  [c('Initialized') + ' (v0.25), ' + c('Debug') + ' DINT (.0 Test Station Mode Toggle, .1 Slow Mode Toggle; 0), ' + c('CamLockPosition') + ', ' + c('RotaryProfileOffset') + ', ' + c('ZProfileOffset') + ' REAL, ' + c('ZCamLength') + ' DINT 8, ' + c('XAxis_MAS_Fault') + ' MOTION_INSTRUCTION; Alarm / AlarmList [27]; Status comment .STATE[121] Heads Back Onto The Profile',
    c('InitializedA') + ', ' + c('InitializedB') + ', ' + c('TestStationMode') + ', ' + c('SlowMode') + ', ' + c('HMI_Toggle') + ' (unused), ' + c('RotaryLimLow') + ' (unused); ' + c('HRTEST') + ' references (no such tag); Status comments .STATE[115] / [118]'],
])}
<p>0.29 (Jason, Dec 14): <code>CoilStarted{Side}</code> unlatches on <code>SpikeGripper{Side}Opened</code> alone; the state 43 branch is gone (one rung per side per coiler, nothing else moved). A held-part latch never unlatches on a state.</p>
<p>0.26.1 (Jason&rsquo;s answers on 0.26): the fault stop at Decel[0] and the 121 move at AutoSpeed[0], five rung swaps per coiler, nothing else moved. Rung count 276 (export) &rarr; 280; tags 309 &rarr; 310. L2_S14_ClearTubeCoiler is the same program with its name, alarm prefix, station numbers (14 / 13 / 12), FailureType 141 and its own tag values (176 carried from v0.25); 48 other programs and every module byte-identical to v0.25.</p>

<h2>5. Asks</h2>
${table(['#', 'Ask', 'Status'], [
  ['111', 'Computed resync (option 1): 121 moves each un-cammed head to the profile position, 28 locks it there.', 'Jason &ndash; answered'],
  ['112', 'On-profile tolerance R 1.0 deg, Z 0.2 mm, hardcoded.', 'Jason &ndash; answered'],
  ['113', 'Manual mid-coil releases the auto cams; 0.7.6 manual jog unchanged.', 'Jason &ndash; answered: default'],
  ['114', 'TestStationMode / SlowMode &rarr; Debug.0 / .1 delivered 0; HRTEST bypasses removed.', 'Jason &ndash; answered: default'],
  ['115', 'StepMethod / OriginalMethod / SingleHeight stay program tags, StepMethod 1.', 'Jason &ndash; answered: default'],
  ['116', 'After an X drive fault the X command re-reads the actual on enable; the coil move resumes from there.', 'Jason &ndash; answered: accept'],
  ['117', 'InitializedB and the 115 / 118 held path replaced by the situation re-entries.', 'Jason &ndash; answered: default'],
  ['118', 'A fault stops the X move at Decel[0] (0.26.1); the 121 move runs at AutoSpeed[0] like every auto move (0.26 had ManualSpeed). The export compiled eight ZCam points for the two-point methods; MCCP length now follows the method.', 'Jason &ndash; answered: Decel[0], auto speed'],
], ['24pt', '', '110pt'])}
</body></html>
`;
const htmlF = O + '/' + NAME + '.html';
fs.writeFileSync(htmlF, html);
const docx = D + '/' + NAME + '.docx';
const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', htmlF.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\')], { encoding: 'utf8' });
console.log((w.stdout || '') + (w.stderr || ''));
if (!fs.existsSync(docx)) throw new Error('docx not written');
fs.copyFileSync(docx, H_ + '/' + NAME + '_v' + VERSION + '_' + ISO + '.docx');
console.log('stamped ' + H_ + '/' + NAME + '_v' + VERSION + '_' + ISO + '.docx');
