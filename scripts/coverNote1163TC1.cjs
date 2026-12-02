'use strict';
// coverNote1163TC1.cjs — cover-note fragments, intake and the document for 1163 v0.18 (L2S11 Macaroni Load PNP + TC_PalletPick).
//   node scripts/coverNote1163TC1.cjs [--dry]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', B = D + '/build-inputs', OUT = B + '/out', H = D + '/_history';
const M = '1163_Haemonetics', JOB = '1163', VERSION = '0.18', SHORT = 'Dec 2';
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const fail = (m) => { console.error('  !! ' + m); process.exit(1); };
const must = (c, m) => { if (!c) fail(m); };
const rep = (s, a, b, what) => { must(s.split(a).length === 2, 'anchor not found once: ' + what); return s.replace(a, () => b); };
const PNP = 'L2_S11_MacaroniLoadPNP', TCP = 'TC_PalletPick';

const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', frontF = OUT + '/' + JOB + '_CoverNote_front.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
let h = fs.readFileSync(headF, 'utf8'), b = fs.readFileSync(backF, 'utf8'), f = fs.readFileSync(frontF, 'utf8');
const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
const l5x = fs.readFileSync(D + '/' + M + '.L5X', 'utf8');
must(l5x.includes('<Program Name="' + PNP + '"') && l5x.includes('<Program Name="' + TCP + '"') && l5x.includes('<Module Name="vb08_MainAssembly"'), 'delivered file carries L2S11 and TC_PalletPick');
const PCS = l5x.split('<ParameterConnection ').length - 1;
const addRow = (label, text) => { const re = new RegExp('(<tr><td>' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</td><td>[a-z]*</td><td>)([\\s\\S]*?)(</td></tr>)'); must(re.test(h), 'input row ' + label); h = h.replace(re, (m, a, body, c) => a + body + ' ' + text + c); };
const addCell = (doc, label, text) => { const re = new RegExp('(<tr><td class="k"><b>' + label + '</b></td><td>)([\\s\\S]*?)(</td></tr>)'); must(re.test(doc), 'machine row ' + label); return doc.replace(re, (m, a, body, c) => a + body + ' ' + text + c); };

// ── head ──
if (!h.includes('<tr><td>0.18</td>')) {
  h = h.replace(/<\/table>\r?\n<h2>What I was given<\/h2>/, '<tr><td>0.18</td><td>' + SHORT + '</td><td><b>L2S11 (DLC) Macaroni Load PNP + transfer conveyor pick positions</b>, build 1 of 3 for the transfer conveyor (proposal rev 3, asks 1&ndash;23 answered Dec 1&ndash;2). <code>' + PNP + '</code>: the L2S10 two-head form on one axis &ndash; Upstream head on nest A, Downstream on nest B, X axis <code>a15_L2S11Horizontal</code> / <code>sd15_L2S11Horizontal</code> .34 (a14 / sd14 cloned), pneumatic Z (retracted sensor), rotary (two sensors), nest opener (retracted sensor) and gripper per head on VB6 valves 9&ndash;16, inputs IN 1 CH4&ndash;7 and IN 2 CH0&ndash;3. Each cycle picks both pallets at Pick A or Pick B (<code>PickPassB</code> alternates while the pallets hold parts), rotates, places into the nests at Place; a nest whose pallet has no part fails 111 and idles; a part held through a stop is placed at initialization and its nest fails 112. StaNum 11, StaNumPre 10. <code>' + TCP + '</code>: the escapement form &ndash; queue escapement, near (Downstream) and far (Upstream) pick escapements, two lifts on <b>vb08_MainAssembly</b> .94 (EX600, generic SINT in 4 / out 4, cloned from VB6; valves 9, 10, 11, 15, 16; inputs IN 2 CH5&ndash;7, IN 3 CH0&ndash;2), feeds two pallets, raises them for the heads, lowers and releases them once both parts beams clear; reads Station[11].OpStatus, no tracking writes. Handshakes <code>p_PalletReadyUpstream / Downstream</code>, <code>p_PickSafeForPnp</code> &harr; <code>p_PnpClearOfPick</code>. S12 / S13 VB6 inputs re-pointed to IN 2 CH4&ndash;7 (Nov 30 workbook). Indexer stations-complete / actuators-safe / pause take L2S11 (reason 11), StationCompleteTimes[11]; Supervisor polls both, EIP nodes 40&ndash;41 (Alarm[42]&ndash;[43], array 44); Alarms roll-up; MapInputs / MapOutputs copy VB8; <code>g_L2StationList[11]</code>; ' + PCS + ' parameter connections. The 38 other programs are byte-identical to 0.17.1. Built by <code>scripts/build1163TC1.cjs</code>; shape checker 0, import simulation PASS, regression pass.</td><td>Jason, Dec 1&ndash;2: the 23 asks and 17a on the proposal (sensors only, pick / place orientation of the rotary, the nest opener rides the head, ActuatorsSafe = both Z retracted or X at Pick A / B, PickPassB cleared at 127, DL &rarr; TC). Master Electrical (Nov 30).</td></tr>\n</table>\n<h2>What I was given</h2>');
  must(h.includes('<tr><td>0.18</td>'), 'head row 0.18');
  addRow('1 Walkthrough transcript', 'L2S11 / TC: none; the 23 asks of the Dec 1 architecture session and Jason&rsquo;s answers (Dec 1&ndash;2).');
  addRow('2 Ballooned assembly drawings', 'Transfer conveyor: DL overall, DLC (two), DLD screenshots; 1163-DL-000.SLDASM not readable.');
  addRow('3 Station description sheet', 'Binder breakdown rows for DLC / DLD / DLF.');
  addRow('4 Controls BOM', 'L2S11 (Nov 30 workbook): 1542DR 2198-C1004-ERS + TLP-A070-040-DJA32A; VB8 HHB-186135 EX600, 3 I/O modules, 16 stations.');
  addRow('5 I/O list', 'Nov 30 I/O assignment: L2S11 on VB6 IN 1 CH4&ndash;7, IN 2 CH0&ndash;3 (CH3 taken as the Downstream nest opener), S12 / S13 moved to IN 2 CH4&ndash;7; VB8 IN 1&ndash;3 per channel; VB6 / VB8 valve orders.');
  addRow('6 Pneumatic drawings', 'Transfer conveyor: valve order files only; escapements and grippers have no sensors (BOM).');
  addRow('7 Timing diagram', 'L2S11 / TC: none; delays per ask 21 (Z 300 ms, grippers and openers 100 ms, escapements and lifts 300 ms).');
  addRow('8 Example per station', 'L2S11: the delivered L2S10 program (two heads, shared X) + S03 pneumatics; TC_PalletPick: the L2S04 escapement&rsquo;s pneumatic half.');
  addRow('9 Ethernet device list', 'IP tab Nov 30: L2S11 Horizontal device 21 .34 (a15), VB8 device 61 .94; TC horizontal .40 and the PF525s .58 / .59 are the next builds.');
  h = rep(h, 'L2_S14_ClearTubeCoiler</b>, Production', 'L2_S14_ClearTubeCoiler, ' + PNP + ', ' + TCP + '</b>, Production', 'head controller programs');
  h = rep(h, 'no valve bank yet;', 'no valve bank yet; <b>L2S11</b>: <b>sd15_L2S11Horizontal</b> .34 (sd14 cloned, single phase) on VB6 valves 9&ndash;16; <b>transfer conveyor</b>: <b>vb08_MainAssembly</b> .94 (EX600 generic SINT in 4 / out 4, cloned from VB6; three DXPC input bytes, 16 stations &times; 2 coils in bytes 0&ndash;3);', 'head hardware');
  h = addCell(h, 'Axes', '<b>L2S11</b>: <code>a15_L2S11Horizontal</code> (20 mm screw) on sd15: a14 cloned with its motor data and scaling, own AxisID; positions 0 Pick A, 1 Pick B, 2 Place seeded 0.');
  h = addCell(h, 'Platform', '<b>L2S11 (DLC)</b> loads the macaroni into the nests from pallets on the transfer conveyor: two pneumatic heads on a shared X axis pick both pallets twice (Pick A, Pick B), rotate and place; <b>TC_PalletPick</b> feeds, lifts and releases the pallets under the heads.');
  h = addCell(h, 'Modes', 'Macaroni load (S11): both heads work the nests that have a part and a pallet part; a side with no pallet part fails its nest and stays up. Pallet pick (TC): two pallets per pass pair, released when both beams clear or a side is locked out / dry running.');
  h = addCell(h, 'Logic', 'S11 / TC: 6 &ndash; the proposal&rsquo;s sequence as answered; IN 2 CH3, the VB8 assembly sizes, the queue escapement&rsquo;s one-pallet release and the X positions are in the Asks.');
}

// ── back ──
if (!b.includes('<tr><td>60</td>')) {
  b = addCell(b, 'L2_Tracking', 'L2S11 writes Station[11] on both nest sides (Attempt at 7, Success at 34, Lockout at the index, Failure 111 on a nest with no pallet part, 112 on a part placed at initialization) and gates on Station[10]; TC_PalletPick only reads Station[11].OpStatus.');
  b = rep(b, 'L2_S14_ClearTubeCoiler and the four L2S04 programs', 'L2_S14_ClearTubeCoiler, L2_S11_MacaroniLoadPNP, TC_PalletPick and the four L2S04 programs', 'back alarms');
  b = rep(b, '<code>[14]</code> = &ldquo;L2S14 Tube Coil: &rdquo;.</td></tr>', '<code>[14]</code> = &ldquo;L2S14 Tube Coil: &rdquo;; <code>[11]</code> = &ldquo;L2S11 Macaroni Load: &rdquo; (TC_PalletPick carries it too, StaNum 11).</td></tr>', 'back station list');
  b = rep(b, '339 parameter connections', PCS + ' parameter connections', 'back pcs');
  b = rep(b, 'Polls thirty-four state machines', 'Polls thirty-six state machines', 'back supervisor polls');
  b = rep(b, 'EIP monitor counts 40 nodes,', 'EIP monitor counts 42 nodes, Alarm[42]&ndash;[43] = the L2S11 drive and VB8 (nodes 40&ndash;41), the array grown to 44;', 'back supervisor nodes');
  const asks = [
    ['60', 'VB6 IN 2 CH3 is listed twice as &ldquo;L2S11 PNP Downstream Z Axis Retracted&rdquo; (CH5 already is); it is wired as the <b>Downstream nest opener retracted</b> (ask 23). Confirm or re-point.', 'Jason'],
    ['61', '<code>vb08_MainAssembly</code> is a generic ETHERNET-MODULE SINT, in 4 / out 4 (three DXPC input bytes + pad; 16 stations &times; 2 coils), instances 100 / 150 as VB6, IN n CHm = byte n&minus;1 bit m, valve n coils at bits 2n&minus;2 / 2n&minus;1 from byte 0. Confirm the assembly sizes and the station order against the EX600 configuration.', 'Jason'],
    ['62', 'The pick queue escapement has no sensor: one retract / extend (300 ms each) is taken to release exactly one pallet. If the pallets can run two through, the queue needs a pallet-present sensor or a longer dwell.', 'Vipin'],
    ['63', '<code>HMI_XAxis</code> positions Pick A / Pick B / Place are 0: set them in Studio. Pick A is the pallet row the first pass picks; the second pass picks Pick B; Place is over the nests.', 'Jason'],
    ['64', 'At state 40 the X axis moves to Pick B while either pallet still shows parts, otherwise to Pick A; <code>PickPassB</code> remembers the next pass and clears at 127, so the first pick after a fault is Pick A. A pallet left half full after a fault is picked at A again (empty row) &ndash; say if the pass should survive a fault instead.', 'Jason'],
    ['65', 'A nest with a part whose pallet has no part (beam off) fails 111 at state 7 and idles while the other head works (ask 20); a locked-out or dry-run side counts as emptied so the pallet loop keeps running. Lowering the lifts needs both pallets emptied.', 'Jason'],
    ['66', 'A part held through a stop is placed into its nest at initialization (Z up, opener extended, rotary to place, X to Place, Z down, opener retracted, gripper open) and the nest fails 112 (&ldquo;Part Released, Nest Failed&rdquo;), as L2S04 does. Say if the head should resume the cycle with the part instead.', 'Jason'],
  ].map(([n, t, w]) => '<tr><td>' + n + '</td><td>' + t + '</td><td>' + w + '</td></tr>').join('\n');
  b = b.replace(/<\/table>\r?\n<h2>Referenced<\/h2>/, asks + '\n</table>\n<h2>Referenced</h2>');
  must(b.includes('<tr><td>66</td>'), 'back asks');
  b = rep(b, '<code>scripts/apply1163_v0171.cjs</code>.</p>', '<code>scripts/apply1163_v0171.cjs</code>. <code>AI Inputs\\Transfer Conveyor\\</code>: <code>1163 Master Electrical.xlsm</code> (Nov 30), VB6 / VB8 layouts and valve orders, the DL / DLC / DLD screenshots; <code>plan\\DL_TransferConveyor_L2S11_proposal_2026-12-02.md</code> (rev 3), <code>TC1_readiness_2026-12-02.md</code>, <code>L2S11_plan.json</code>, <code>TC_PalletPick_plan.json</code>; <code>scripts/build1163TC1.cjs</code>, <code>scripts/coverNote1163TC1.cjs</code>.</p>', 'back referenced');
}

// ── front ──
if (!f.includes('Macaroni load')) {
  f = rep(f, '<tr><td class="k">Index</td>', '<tr><td class="k">Macaroni load</td><td><b>L2S11</b>: the transfer conveyor feeds two pallets to the pick positions and lifts them; the two heads pick a pallet row each (Pick A, then Pick B on the next cycle), rotate to the place orientation and set the macaroni into nests A and B at Place; once both pallets are empty the lifts drop and the pallets leave.</td></tr>\n<tr><td class="k">Index</td>', 'front macaroni load');
  f = rep(f, 'L2S10 and L2S14 (both Z retracted, nests closed)', 'L2S10 and L2S14 (both Z retracted, nests closed), L2S11 (both Z retracted or X over the pallets; pause while waiting for pallets)', 'front index');
}

// ── meta ──
meta[PNP] = {
  title: 'L2S11 &ndash; Macaroni load, two pneumatic heads on a shared X axis',
  does: 'Picks the macaroni out of the pallets on the transfer conveyor and sets them into the nests. Both heads work at once: the Upstream head serves nest A from the far (Upstream) pallet, the Downstream head nest B from the near pallet. One cycle picks one pallet row (Pick A or Pick B), rotates to the place orientation, carries to Place and lowers into the nests; the nest opener on each head opens the nest for the part. A nest whose pallet has no part fails 111 and its head stays up.',
  devices: 'X Axis &ndash; TLP-A070-040-DJA32A on 2198-C1004-ERS (sd15, .34), 20 mm screw, positions Pick A / Pick B / Place &middot; Z Axis Upstream / Downstream &ndash; VB6 valves 9 / 13, retracted sensor, 300 ms extend &middot; Rotary Upstream / Downstream &ndash; VB6 valves 10 / 14, two sensors (retracted = pick, extended = place) &middot; Nest Opener Upstream / Downstream &ndash; VB6 valves 11 / 15, retracted sensor, 100 ms extend &middot; Gripper Upstream / Downstream &ndash; VB6 valves 12 / 16, no sensors, 100 ms',
  notes: 'StaNum 11, StaNumPre 10; nest A (Upstream) and nest B (Downstream) tracked per side as L2S10; Attempt at state 7, Success at 34 (grippers opened on the nests), Lockout on a locked-out side at the index, Failure 111 (no pallet part, state 7) and 112 (part placed at initialization). PickPassB: next pick is Pick B while a pallet still shows parts, Pick A once both are empty or after a fault. State 7 needs the index complete, a pallet ready for a working head, the lifts up (p_PickSafeForPnp) and X at the pass pick. q_ActuatorsSafe = both Z retracted or X at Pick A / Pick B (Jason, Dec 2); p_PnpClearOfPick = both Z retracted or X at Place. Initialization: Z up, openers (extended on a head holding a part), rotaries, X to Place with a part held (Z down, opener retracted, gripper open, Z up, back to the rotaries) or to the pass pick. Fault times 5 s (openers 1 s); waiting for pallets, nest idle and part released are warnings; no gripper alarms (as L2S10).',
  extra: { Form: 'L2_S10_BlueTubeCoiler two-head form on one axis + S03_PartLoad pneumatics, by scripts/lib/s11/macaroniLoadPnp.cjs', Logic: '6 &ndash; the proposal&rsquo;s sequence as answered; IN 2 CH3, the X positions and the pass memory after a fault are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (L2S11 section), TC1_readiness_2026-12-02.md, L2S11_plan.json, DL_TransferConveyor_L2S11_proposal_2026-12-02.md', Ask: '60, 63, 64, 65, 66' },
};
meta[TCP] = {
  title: 'TC_PalletPick &ndash; Transfer conveyor pick positions (queue escapement, two pick escapements, two lifts)',
  does: 'Feeds two pallets from the pick queue to the pick positions under the L2S11 heads &ndash; the near escapement retracts, the queue releases one pallet that runs to the far stop, the near escapement extends and the queue releases the second &ndash; then raises both lifts and holds the pallets until both parts beams clear, lowers the lifts, retracts the pick escapements and lets the pallets go. Runs on its own, no nest tracking; a side locked out or dry running counts as emptied.',
  devices: 'Pick Queue Escapement &ndash; VB8 valve 9, no sensors, 300 ms each way &middot; Pick Downstream (near) / Upstream (far) Escapement &ndash; VB8 valves 10 / 11, no sensors, 300 ms &middot; Pick Downstream / Upstream Lift &ndash; VB8 valves 15 / 16, lowered sensor (IN 2 CH5 / CH6), 300 ms raise &middot; Pallet At Pick Downstream / Upstream &ndash; IN 2 CH7 / IN 3 CH0, debounced &middot; Parts In Pallet Downstream / Upstream &ndash; IN 3 CH1 / CH2, debounced',
  notes: 'StaNum 11 for the OpStatus reads and the alarm prefix. State 4 re-enters by the sensors: no far pallet &rarr; 7, far pallet only &rarr; 19, both pallets with the lifts down &rarr; 31, lifts up with both pallets &rarr; 34, a lift up with a pallet missing &rarr; 37. Raising and lowering the lifts and starting a feed need p_PnpClearOfPick. p_PalletReady{Side} = pallet at its stop, lift raised, parts beam on, at state 34; p_PickSafeForPnp = both lifts off their lowered sensors at state 34. Initialization lowers only a lift without a pallet, extends the queue and the pick escapements; pallets on raised lifts stay for the heads. Waiting for a pallet (30 s), parts picked (60 s), pallets leaving (30 s) and PNP clear are warnings; lift faults 5 s.',
  extra: { Form: 'L2_S04_SpikeEscapement pneumatic half (escapement rules, restart by situation), by scripts/lib/tc/palletPick.cjs', Logic: '6 &ndash; the proposal&rsquo;s pallet loop as answered; the VB8 sizes and the one-pallet release are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (L2S11 section), TC1_readiness_2026-12-02.md, TC_PalletPick_plan.json, DL_TransferConveyor_L2S11_proposal_2026-12-02.md', Ask: '61, 62, 65' },
};
if (meta.Supervisor) meta.Supervisor.does = 'Template form. Polls both indexers and the thirty-four station programs for auto, stopped and start-OK; horn override from either indexer&rsquo;s pause restart; forty-two EIP nodes monitored (L2 and L1 indexer drives; L2S01 and L2S02 each two feed drives, four payout VFDs, valve bank, micrometer; four S04 drives; five S10 drives, VB6; the four L2S6&ndash;L2S9 robots and VB5; the L2S12 / L2S13 robots; five S14 drives; the L2S11 drive and VB8).';
if (meta.L2_S00_IndexerNoSP) meta.L2_S00_IndexerNoSP.notes = meta.L2_S00_IndexerNoSP.notes + ' L2S11: in the stations-complete, actuators-safe and pause rungs (reason 11), StationCompleteTimes[11].';

// ── intake ──
const cfgF = B + '/intake.json';
const cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
cfg.programs = '^(L[12]_S00_|L2_S0[12469]_|L2_S1[01234]_|TC_|Supervisor$)'; cfg.shapeLintPrograms = '^(L2_S(01|02|04|06|07|08|09|10|11|12|13|14)_|TC_|L1_S00_|L1_Tracking$)';
cfg.title = '1163 Haemonetics - L1 Indexer and Tracking, L2 Indexer, L2S01 (EA) Blue Tube Load, L2S02 Clear Tube Load, L2S04 (EC) Spike and Cap Load, L2S6-L2S9 (EE / EH) Tube Insert, L2S10 (EJ) Blue Tube Coiler, L2S11 (DLC) Macaroni Load, L2S12 / L2S13 Y Site Insert, L2S14 (EL) Clear Tube Coiler, Transfer Conveyor Pick';
if (DRY) { console.log('--dry: fragments computed, nothing written (' + PCS + ' parameter connections)'); process.exit(0); }
fs.writeFileSync(headF, h); fs.writeFileSync(backF, b); fs.writeFileSync(frontF, f); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2));
fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 2) + '\n');
console.log('fragments, meta, intake updated');

// ── document ──
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', frontF, '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
console.log(s.out.trim().split('\n').slice(-3).join('\n')); must(s.code === 0, 'sequenceOfOperation');
const docx = D + '/' + M + '_CoverNote.docx';
const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8' });
const wout = (w.stdout || '') + (w.stderr || '');
console.log(wout.trim().split('\n').slice(-2).join('\n'));
must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
fs.copyFileSync(docx, H + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
console.log('cover note stamped _v' + VERSION + '_' + ISO);
