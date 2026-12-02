#!/usr/bin/env node
'use strict';
/**
 * coverNote1163TC1r1.cjs — 1163 v0.18.1 cover note inputs: the L2S11 and TC_PalletPick station headers (meta) and the asks (back)
 * after Jason's 0.18 review. The revision row is added by returnIntake.cjs (--row / --quote); the document regenerates from the L5X.
 *
 *   node scripts/coverNote1163TC1r1.cjs
 */
const fs = require('fs');
const OUT = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163/build-inputs/out';
const must = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exit(1); } };

// ── station headers ──
const metaF = OUT + '/1163_CoverNote_meta.json';
const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
const s11 = meta.L2_S11_MacaroniLoadPNP, tc = meta.TC_PalletPick;
must(s11 && tc, 'meta entries');
s11.does = 'Picks the macaroni out of the pallets on the transfer conveyor and sets them into the nests. Both heads work at once: the Upstream head serves nest A from the far (Upstream) pallet, the Downstream head nest B from the near pallet. One cycle picks one pallet row (Pick A or Pick B), rotates to the place orientation, carries to Place and lowers into the nests; the nest opener on each head opens the nest for the part. A nest whose pallet has no part fails 111 and its head stays up; once every side is picked the heads tell the conveyor (p_PartsPicked).';
s11.notes = 'StaNum 11, StaNumPre 10; nest A (Upstream) and nest B (Downstream) tracked per side as L2S10; Attempt at state 7, Success at 34 (grippers opened on the nests), Lockout on a locked-out side at the index, Failure 111 (no pallet part, state 7). Consecutive failures count the 111s (ConsecFails, setpoint 3, sealed alarm, the S04 form). Work per head: CycleStationA at state 4 with a pallet ready, sealed to cycle complete, and an attempt without a result after a restart (the form on S04 / S10 / S14 too). PickPassB: next pick is Pick B while a pallet still shows parts, Pick A once the pallets leave, after a fault or at initialization. State 7 needs the index complete, no part held, a pallet ready for a working head, the lifts up (p_PickSafeForPnp) and X at the pass pick. q_ActuatorsSafe = both Z retracted or X at Pick A / Pick B; p_PnpClearOfPick = both Z retracted or X at Place. Initialized (S04 form): empty heads all home at Pick A, or a held part with its gripper closed. Initialization runs only with no part held: Z up and grippers open, openers retracted, rotaries to pick, X to Pick A. A part held through a stop keeps its gripper closed and state 4 re-enters by position (Z down at the pick &rarr; 16, rotaries at pick &rarr; 19, X not at Place &rarr; 22, at Place &rarr; 25, Z down at Place &rarr; 28 / 31) and the place finishes in the sequence (Jason, Dec 2). Fault times 5 s (openers 1 s); waiting for pallets and nest idle are warnings; no gripper alarms (as L2S10).';
s11.extra.Logic = '6 &ndash; the proposal&rsquo;s sequence as answered, Jason&rsquo;s Dec 2 review applied; IN 2 CH3, the X positions, the pass memory after a fault and the beams read while raised are assumptions';
s11.extra.Ask = '60, 63, 64, 67, 68';
tc.does = 'Meters two pallets to the pick seats under the L2S11 heads and releases them once picked. Idle: the far (Upstream) escapement extended, the near (Downstream) and the queue retracted, pallets run through to the far seat. A pallet at the far seat extends the near escapement; a pallet at the near seat extends the queue behind it. The lifts raise both pallets, the heads pick them (p_PartsPicked), the lifts lower, the parts beams and the upstream process position are read, the pick escapements retract, and once both seats are empty the far escapement extends again (Jason, Dec 2). Raised pallets stay until the heads have picked them. Runs on its own, no nest tracking.';
tc.devices = 'Pick Queue Escapement &ndash; VB8 valve 9, no sensors, 300 ms each way &middot; Pick Downstream (near) / Upstream (far) Escapement &ndash; VB8 valves 10 / 11, no sensors, 300 ms &middot; Pick Downstream / Upstream Lift &ndash; VB8 valves 15 / 16, lowered sensor (IN 2 CH5 / CH6), 300 ms raise &middot; Pallet At Pick Downstream / Upstream &ndash; IN 2 CH7 / IN 3 CH0, debounced &middot; Parts In Pallet Downstream / Upstream &ndash; IN 3 CH1 / CH2, debounced &middot; Upstream Pallet At Process Position &ndash; IN 3 CH3, debounced (shared with TC_PalletReturn)';
tc.notes = 'StaNum 11 for the OpStatus reads and the alarm prefix. State 4 re-enters by the sensors: lifts down and no far pallet &rarr; 7, far pallet only &rarr; 10, both pallets &rarr; 13, lifts up &rarr; 19 (whatever the pallet sensors say), one lift up &rarr; 16. Raising and lowering the lifts need p_PnpClearOfPick. p_PalletReady{Side} = lift raised and parts beam on, at state 19; p_PickSafeForPnp = both lifts raised at state 19; the pallet sensors are not read while the lifts are up. The lifts lower on p_PartsPicked from L2S11, never on a pallet sensor dropping out; the beams are read after lowering (a side locked out or dry running counts as empty) together with the upstream process position. Initialization lowers a lift without a pallet, holds one with a pallet, and puts the escapements where the pallet sensors call for. Waiting for a pallet (30 s), parts picked (60 s), pallets empty / process position (30 s), pallets leaving (30 s) and PNP clear are warnings; lift faults 5 s.';
tc.extra.Logic = '6 &ndash; Jason&rsquo;s Dec 2 escapement rules as given; the VB8 sizes and the raised-pallet sensors are assumptions';
tc.extra.Ask = '61, 67, 68, 69';
fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');

// ── asks ──
const backF = OUT + '/1163_CoverNote_back.html';
let b = fs.readFileSync(backF, 'utf8');
const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
const setRow = (n, text, who) => { const re = new RegExp('<tr><td>' + n + '</td><td>[\\s\\S]*?</td><td>[^<]*</td></tr>'); must(re.test(b), 'ask ' + n + ' row'); b = b.replace(re, row(n, text, who)); };
setRow(62, 'Answered Dec 2: the queue never releases blind. Idle = far escapement extended, near and queue retracted; a pallet at the far seat extends the near escapement, a pallet at the near seat extends the queue; the pick escapements retract once the pallets are picked, lowered, read empty and the upstream process position is clear; the far escapement extends again when both seats are empty.', 'Jason');
setRow(65, 'Answered Dec 2: a nest whose pallet has no part fails 111 at state 7 and idles while the other head works. The lifts lower on p_PartsPicked from L2S11, and the parts beams are read after lowering (a side locked out or dry running counts as empty).', 'Jason');
setRow(66, 'Answered Dec 2: a part held through a stop keeps its gripper closed, the station is initialized as it stands (the S04 form) and state 4 re-enters the sequence by the head position; initialization runs only with no part held and parks X at Pick A. No nest is failed at initialization.', 'Jason');
const add = [
  row(67, 'Do the Pallet At Pick Downstream / Upstream sensors see a pallet on a raised lift? Initialization holds a lift whose sensor shows a pallet and lowers one that does not; the raised-pallet logic (states 19 to 22) reads no pallet sensor. If they do not see a raised pallet, a power cycle with pallets up lowers them.', 'Jason'),
  row(68, 'L2S11 reads the Parts In Pallet beams while the lifts are up (through p_PalletReady) to choose the next pass (Pick B while a beam still shows parts) and to report p_PartsPicked (every side beam off, locked out, dry running or without a nest). The conveyor confirms the beams after lowering. Say if the beams only read with the lifts down.', 'Jason'),
  row(69, 'At state 25 a conveyor side locked out or dry running counts as empty, so its pallet is released with whatever it holds; otherwise a pallet with parts on a locked-out side would hold the release for good. Say if a locked-out side should hold instead.', 'Jason'),
];
must(!b.includes('<tr><td>67</td>'), 'asks 67+ not yet present');
must(/<tr><td>66<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(b), 'ask 66 is the last row');
b = b.replace(/(<tr><td>66<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n' + add.join('\n') + '\n</table>');
fs.writeFileSync(backF, b);
console.log('cover note inputs updated: L2S11 / TC headers, asks 62 / 65 / 66 answered, 67-69 added');
