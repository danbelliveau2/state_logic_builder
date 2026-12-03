#!/usr/bin/env node
'use strict';
/**
 * apply1163_v0192.cjs — 1163 v0.19.2 on the 0.19.1 stamp (Jason's 0.19 return): TC_PalletPlace and TC_PalletReturn regenerated with his
 * three rulings of 2026-12-03 folded into the generators - photoeyes as On / Off pairs off the debounce (his edit), a state that verifies
 * the belt's high level off before the shift X pushes, a sealed fault when a belt is commanded to run and is not Active (3 s, the
 * Dereeler payout-not-running form). The unload handshake inputs stay until TC_UnloadPNP is written (build 3 replaces them with direct
 * references to its parameters). Nothing else in the file changes: TC_PalletPick stays as he returned it.
 *
 *   node scripts/apply1163_v0192.cjs [--dry]
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, programBody, countOf } = H;
const PLACE = require('./lib/tc/palletPlace.cjs');
const RET = require('./lib/tc/palletReturn.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const BASE = H_ + '/1163_Haemonetics_v0.19.1_2026-12-03.L5X';
const M = '1163_Haemonetics', JOB = '1163', SHORT = 'Dec 3', VERSION = '0.19.2';
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const STA = 11, PREFIX = 'L2S11 Macaroni Load: ';
const log = [];
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const DER = programBody(x, 'L2_S01_DereelerUpstream') || fail('L2_S01_DereelerUpstream');
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };

// ═══ 1. the two programs, regenerated ════════════════════════════════════════
const progs = [[PLACE.PROG, PLACE.build({ S01, DER, PREFIX, STA })], [RET.PROG, RET.build({ S01, DER, PREFIX, STA })]];
fs.mkdirSync(PROGDIR, { recursive: true });
for (const [name, xml] of progs) {
  must(programBody(x, name), name + ' present in the 0.19.1 stamp');
  must(!/\bDL_|Spike|Soft ?Cap|Funnel|Payout|PickLift|PickQueue|PalletAtPick/.test(xml), name + ' carries no other station words');
  const oldParams = (programBody(x, name).match(/<Tag Name="(i_|q_|p_)[^"]+"[^>]*Usage="(Input|Output|Public)"/g) || []).sort().join('\n');
  const newParams = (xml.match(/<Tag Name="(i_|q_|p_)[^"]+"[^>]*Usage="(Input|Output|Public)"/g) || []).sort().join('\n');
  must(oldParams === newParams, name + ': parameters unchanged, every connection still valid');
  replaceProgram(name, xml);
  fs.writeFileSync(path.join(PROGDIR, name + '.xml'), xml);
  log.push('program ' + name + ': ' + rungList(xml).length + ' rungs, ' + (xml.match(/<Tag Name=/g) || []).length + ' tags, ' + (xml.match(/OT[LU]\(/g) || []).length + ' latches');
}
{
  const p = progs[0][1], r = progs[1][1];
  for (const b of [p, r]) {
    must(!/OTE\((PalletAtEscapement|PalletAtProcessPosition|InfeedHighLevel|OutfeedHighLevel)\)/.test(b) && !/XI[CO]\((PalletAtEscapement|PalletAtProcessPosition|InfeedHighLevel|OutfeedHighLevel)\)/.test(b), 'photoeyes are On / Off pairs only');
    must(/Debounce\.Off\) OTE\(\w+Off\) \];/.test(b), 'debounce Off bit');
    must(countOf(b, 'XIC(CycleRunning) ]XIC(SafetyOK)OTE(Run') === 1, 'belt runs while the cycle runs');
    must(/XIC\(Run\w+Conveyor\) XIO\(i_\w+Conveyor\.Active\) TON\(AlarmTimer\w+NotRunning,\?,\?\)/.test(b), 'belt not running fault');
  }
  must(p.includes('XIC(Status.State[31])XIC(InfeedHighLevelOff)XIC(SS_OK)MOVE(34,Control.StateReg);') && r.includes('XIC(Status.State[19])XIC(OutfeedHighLevelOff)XIC(SS_OK)MOVE(22,Control.StateReg);'), 'high level verified off before the push');
  must(p.includes('[[XIC(Status.State[10]) XIC(PalletAtEscapementOff) ,XIC(Status.State[7]) ] ,XIC(Status.State[4]) XIC(PalletShiftXRetracted) XIC(PalletShiftYRetracted) XIC(PlacePalletLiftRetracted) XIO(PalletLowered) ]XIC(PalletAtProcessPositionOn)XIC(SS_OK)MOVE(13,Control.StateReg);'), 'place state 13 as Jason wrote it');
  must(p.includes('XIC(Status.State[4])XIC(PalletShiftXRetracted)XIC(PalletShiftYRetracted)XIC(PlacePalletLiftRetracted)XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(7,Control.StateReg);') && r.includes('XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(7,Control.StateReg);'), 'state 7 on the Off bit');
  must(p.includes('XIC(Status.State[37])TON(PalletShiftXDwell,?,?)XIC(PalletShiftXDwell.DN)XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(40,Control.StateReg);') && r.includes('XIC(Status.State[25])TON(PalletShiftXDwell,?,?)XIC(PalletShiftXDwell.DN)XIC(PalletAtProcessPositionOff)XIC(SS_OK)MOVE(28,Control.StateReg);'), 'dwell exits on the Off bit');
  must(p.includes('[XIC(PalletAtProcessPositionOff) ,XIO(DownstreamEscapementRetracted) ]'), 'place release fault as Jason wrote it');
  must(countOf(p, 'OTU(PalletLowered)') === 1 && p.includes('[XIC(Status.State[7]) ,XIC(Status.State[40]) ] OTU(PalletLowered)') && r.includes('[XIC(Status.State[7]) ,XIC(Status.State[28]) ] OTU(PalletRaised)'), 'memories cleared at the new return-X states');
  must(countOf(p, 'XIO(FaultReset)') === 12 && countOf(r, 'XIO(FaultReset)') === 8, 'sealed fault counts');
  must([...p.matchAll(/MOVE\(1,Alarm\[(\d+)\]\.Severity\)/g)].map((m) => +m[1]).join() === '0,7,13' && [...r.matchAll(/MOVE\(1,Alarm\[(\d+)\]\.Severity\)/g)].map((m) => +m[1]).join() === '0,8', 'warnings: supply waits and belt full only');
  for (const [b, n] of [[p, 15], [r, 10]]) { for (let i = 0; i < n; i++) must(countOf(b, 'OTE(Alarm[' + i + '].Active)') === 1 && countOf(b, 'ONS(AlarmONS.' + i + ')') === 1, 'alarm ' + i + ' wired once'); must(!b.includes('Alarm[' + n + ']'), 'no alarm ' + n); }
  must(!/AlarmTimer(Downstream|PostPick)Escapement/.test(p + r), 'no fault on the sensorless escapements');
}

// ═══ 2. proof: everything else as returned ═══════════════════════════════════
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  const NEW = new Set(progs.map(([n]) => n));
  for (const n of names) if (!NEW.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  must(programBody(x, 'TC_PalletPick') === programBody(base, 'TC_PalletPick'), 'TC_PalletPick as Jason returned it');
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the two programs changed');
  log.push('untouched: ' + (names.length - 2) + ' programs, modules, tags, connections and schedule byte-identical to 0.19.1');
}

// ═══ 3. write + gates ════════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...progs.map(([n]) => path.join(PROGDIR, n + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS') + '\n' + lint.out.trim().split('\n').slice(-12).map((l) => '    ' + l).join('\n'));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine + template AOIs: ' + eng.out.trim().split('\n').slice(-2).join(' | '));
must(eng.code === 0, 'applyStateEngine');
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict) || /NEW vs baseline: .*[1-9]\d* warnings/.test(vres.out)) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW|warn|Exitless|READABILITY/i.test(l)).slice(0, 40).join('\n'));
const g = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (g.code === 0 ? 'pass' : 'FAIL') + ' - ' + g.out.trim().split('\n').pop());
must(lint.code === 0 && /PASS/.test(verdict) && g.code === 0, 'a gate failed; nothing delivered');
if (DRY) { console.log('--dry: nothing delivered'); process.exit(0); }

// ═══ 4. deliver + stamp ══════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ 5. cover note ═══════════════════════════════════════════════════════════
{
  const rep = (s, a, b, what) => { must(s.split(a).length === 2, 'anchor not found once: ' + what); return s.replace(a, () => b); };
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', frontF = OUT + '/' + JOB + '_CoverNote_front.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>TC_PalletPlace and TC_PalletReturn with Jason&rsquo;s three 0.19 rulings</b>, regenerated on his returned file (TC_PalletPick and all else as he sent it). (1) A new state before each push verifies the belt&rsquo;s high level off: TC_PalletPlace 31 Wait For Infeed Conveyor Clear (push 34, dwell 37, return 40, complete 43), TC_PalletReturn 19 Wait For Outfeed Conveyor Clear (push 22, dwell 25, return 28, complete 31); the full-belt warnings stay. (2) A sealed fault per belt, Infeed / Outfeed Conveyor Not Running: the run bit on and the drive not reporting Active for 3 s. (3) His On / Off photoeye pairs and the state-13 escapement-off exit are now the generator&rsquo;s form, so the regenerated programs carry them; the high-level photoeyes take the same pair. The unload handshake inputs stay as declared until TC_UnloadPNP is written, when they become direct references to its parameters. Shape checker 0, import simulation PASS, regression pass.</td><td>Jason, ' + SHORT + ': &ldquo;TC_PalletPlace/Return - need state added to verify highlevel off before shift x pushes onto respective conveyor. Both programs need faults added that are set if conveyor is commanded to run but is not.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'head row');
  }
  meta[PLACE.PROG] = {
    title: 'TC_PalletPlace &ndash; Transfer conveyor place end (downstream escapement, pallet shift Y / X, place pallet lift, infeed belt)',
    does: 'Feeds one empty pallet at a time to the unload pick and place and sends it loaded down the infeed belt. With the shifts and lift home and the process position clear it waits for a pallet at the Downstream Escapement, retracts the escapement to release it, extends the escapement once the pallet is off the escapement beam and at the process position, Shift Y carries the pallet down to the bottom seat and returns, the Place Pallet Lift raises it (p_PalletReadyForPlace / p_PlaceSafeForPnp), the pick and place loads it (i_PalletLoaded) and clears (i_PnpClearOfPlace), the lift lowers, the program waits for the infeed belt&rsquo;s high level to clear, Shift X pushes the pallet onto the belt, dwells 500 ms until the process position reads clear, and returns. The infeed belt runs while the cycle runs. Runs on its own, no nest tracking.',
    devices: 'Downstream Escapement &ndash; VB8 valve 1, no sensors, 300 ms each way &middot; Pallet Shift Y &ndash; valve 7, extended / retracted sensors (IN 1 CH4 / CH5) &middot; Place Pallet Lift &ndash; valve 8, lowered sensor (IN 1 CH6), 300 ms raise &middot; Pallet Shift X &ndash; valve 6, retracted sensor (IN 1 CH3), 300 ms extend, 500 ms dwell &middot; Downstream Pallet At Escapement &ndash; IN 1 CH0, debounced On / Off &middot; Downstream Pallet At Process Position &ndash; IN 1 CH7, debounced On / Off (sees the top and the bottom seat) &middot; Infeed High Level &ndash; IN 2 CH0, debounced On / Off &middot; Infeed Conveyor &ndash; Oriental 7IK200VES3T2-10S on PowerFlex 525 25B-A2P5N104 (fd09_TCInfeedConveyor, 10.68.167.58) as i_ / q_InfeedConveyor, HMI_InfeedConveyorSpeed 60 Hz',
    notes: 'StaNum 11 for the OpStatus reads and the alarm prefix; Lockout = both L2S11 sides locked out. Every photoeye is an On and an Off bit off its debounce: exits that wait for a sensor to clear use the Off bit. The one process-position sensor cannot tell the top seat from the bottom one, so two memories carry what it cannot: PalletLowered (set when Shift Y has carried the pallet down) and PalletLoaded (set when the pick and place reports the load), both cleared at state 7 (no pallet) and once the pallet is pushed out (state 40). State 4 re-enters by them: process position clear &rarr; 7; pallet, not lowered &rarr; 13; lowered, not loaded &rarr; 22; lift up, not loaded &rarr; 25; lift up and loaded &rarr; 28 (needs the pick and place clear); lowered and loaded &rarr; 31. Initialization returns the shifts, lowers an empty lift and holds one that is up with a pallet, then extends the escapement. Manual moves: shifts need the lift lowered, the lift needs Shift Y returned and the pick and place clear. Waiting for a pallet at the escapement (30 s) and for the pick and place to load (30 s) are warnings, as is a full infeed belt (nothing stops; state 31 waits for it to clear); everything else is a sealed fault &ndash; pallet not at the process position after the release (30 s, pallet still at the sensor or escapement not retracted), shift and lift moves 5 s (TubeFeed form, Shift Y also misconfigured), pick and place clear 30 s, pallet not shifted 5 s after the dwell, drive faulted 1 s, drive commanded to run and not running 3 s. The sensorless escapement has no fault of its own.',
    extra: { Form: 'TC_PalletPick (L2_S04_SpikeEscapement pneumatic half, restart by situation) + L2_S01 Dereeler PowerFlex 525 form for the belt, by scripts/lib/tc/palletPlace.cjs', Logic: '6 &ndash; Jason&rsquo;s Dec 2 answers (asks 8&ndash;10, 16) and his Dec 3 return and rulings as given; the belt run condition, the pallet memories and the motor parameters are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (TC build 2 section), TC2_readiness_2026-12-03.md, TC_PalletPlace_plan.json, DL_TransferConveyor_L2S11_proposal_2026-12-02.md, intake_v0.19.1.md', Ask: '71, 72, 73, 74, 75, 76' },
  };
  meta[RET.PROG] = {
    title: 'TC_PalletReturn &ndash; Transfer conveyor return end (post pick escapement, pallet shift Y / X, outfeed belt)',
    does: 'Returns emptied pallets to the top belt, the mirror of the place end without a lift. With the shifts home and the upstream process position clear the Post Pick Escapement stands open and the program waits for a pallet from the picks; once the pallet is at the process position the escapement extends behind it, Shift Y carries the pallet up to the top seat and returns, the program waits for the outfeed belt&rsquo;s high level to clear, Shift X pushes the pallet onto the belt, dwells 500 ms until the process position reads clear, and returns. The outfeed belt runs while the cycle runs. Runs on its own, no nest tracking.',
    devices: 'Post Pick Escapement &ndash; VB8 valve 12 (&ldquo;Upstream Pallet Shift Queue Escapement&rdquo; on the DL Layout), no sensors, 300 ms each way &middot; Pallet Shift Y &ndash; valve 14, extended / retracted sensors (IN 2 CH3 / CH4) &middot; Pallet Shift X &ndash; valve 13, retracted sensor (IN 2 CH2), 300 ms extend, 500 ms dwell &middot; Upstream Pallet At Process Position &ndash; IN 3 CH3, debounced On / Off, shared with TC_PalletPick (taken to see both seats) &middot; Outfeed High Level &ndash; IN 3 CH4, debounced On / Off &middot; Outfeed Conveyor &ndash; Oriental 7IK200VES3T2-10S on PowerFlex 525 25B-A2P5N104 (fd10_TCOutfeedConveyor, 10.68.167.59) as i_ / q_OutfeedConveyor, HMI_OutfeedConveyorSpeed 60 Hz',
    notes: 'StaNum 11 for the OpStatus reads and the alarm prefix; Lockout = both L2S11 sides locked out. Every photoeye is an On and an Off bit off its debounce. One memory, PalletRaised (set when Shift Y has carried the pallet up, cleared at state 7 and once the pallet is pushed out at state 28), tells the top seat from the bottom one for the state-4 re-entry: process position clear &rarr; 7; pallet, not raised &rarr; 10; raised &rarr; 19. TC_PalletPick holds its pallet release while this process position is occupied. Initialization returns the shifts and puts the escapement where the sensor calls for (open when empty, closed on a pallet). Manual moves: Shift Y needs Shift X returned and the reverse. Waiting for a pallet (30 s) and a full outfeed belt (state 19 waits for it to clear) are warnings; shift moves 5 s (TubeFeed form, Shift Y also misconfigured), pallet not shifted 5 s after the dwell, drive faulted 1 s and drive commanded to run and not running 3 s are sealed faults.',
    extra: { Form: 'TC_PalletPick / TC_PalletPlace (escapement rules, restart by situation) + L2_S01 Dereeler PowerFlex 525 form for the belt, by scripts/lib/tc/palletReturn.cjs', Logic: '6 &ndash; the proposal&rsquo;s mirror as Jason confirmed (ask 15) and his Dec 3 rulings; the belt run condition, the pallet memory, the escapement name and the motor parameters are assumptions', Referenced: 'NAMES_CONTRACT_L2S01_EA.md (TC build 2 section), TC2_readiness_2026-12-03.md, TC_PalletReturn_plan.json, DL_TransferConveyor_L2S11_proposal_2026-12-02.md, intake_v0.19.1.md', Ask: '71, 73, 74, 75, 76' },
  };
  must(/<tr><td>75<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk) && !bk.includes('<tr><td>76</td>'), 'ask 75 is the last row');
  bk = bk.replace(/(<tr><td>75<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n<tr><td>76</td><td>Belt Not Running fault: trips when the run bit is on and the drive does not report Active (<code>i_InfeedConveyor.Active</code> / <code>i_OutfeedConveyor.Active</code>) for 3 s, the Dereeler payout-not-running time. The high-level wait states (TC_PalletPlace 31, TC_PalletReturn 19) have no timeout of their own; the full-belt warning covers them. Say if a timed fault is wanted there.</td><td>Jason</td></tr>\n</table>');
  fs.writeFileSync(headF, h); fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const cfg = JSON.parse(fs.readFileSync(B + '/intake.json', 'utf8'));
  const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
  const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', frontF, '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
  console.log(s.out.trim().split('\n').slice(-1).join('\n')); must(s.code === 0, 'sequenceOfOperation');
  const docx = D + '/' + M + '_CoverNote.docx';
  const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8' });
  const wout = (w.stdout || '') + (w.stderr || '');
  console.log(wout.trim().split('\n').slice(-2).join('\n'));
  must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
  fs.copyFileSync(docx, H_ + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note stamped _v' + VERSION + '_' + ISO);
}

// ═══ 6. plan files ═══════════════════════════════════════════════════════════
{
  for (const [f, steps, mem] of [
    ['TC_PalletPlace_plan.json', '4 start (re-entry by the process position and the memories), 7 wait pallet at escapement (shifts and lift home, process position clear), 10 retract escapement (release) until the pallet is off the escapement and at the process position, 13 extend escapement, 16 shift Y extend, 19 shift Y retract, 22 lift raise (PalletReadyForPlace / PlaceSafeForPnp), 25 wait PalletLoaded + PNP clear, 28 lift lower, 31 wait infeed high level off, 34 shift X extend, 37 dwell 500 ms + process position off, 40 shift X retract, 43 complete; init 100 shifts home + lift lowered unless on a pallet, 103 escapement extended, 124', ['PalletLowered (OTL state 19, OTU 7 / 40)', 'PalletLoaded (OTL state 25 on i_PalletLoaded, OTU 7 / 40)']],
    ['TC_PalletReturn_plan.json', '4 start (re-entry by the process position and PalletRaised), 7 wait pallet at the process position (shifts home, escapement open), 10 extend escapement, 13 shift Y extend, 16 shift Y retract, 19 wait outfeed high level off, 22 shift X extend, 25 dwell 500 ms + process position off, 28 shift X retract, 31 complete; init 100 shifts home, 103 escapement where the sensor calls for, 124', ['PalletRaised (OTL state 16, OTU 7 / 28)']],
  ]) { const pf = PLAN + '/' + f, j = JSON.parse(fs.readFileSync(pf, 'utf8')); j.steps = steps; j.memories = mem; j.questions = [...j.questions.filter((q) => !/ask 76/.test(q)), 'belt not running 3 s, high-level wait untimed (ask 76)']; fs.writeFileSync(pf, JSON.stringify(j, null, 2) + '\n'); }
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('(0.19.2')) {
    nc = nc.trimEnd() + '\n\n### 0.19.1 / 0.19.2 (Jason\'s 0.19 return and rulings, 2026-12-03)\n| Item | Name |\n|---|---|\n' +
      '| Photoeyes | `{X}On` / `{X}Off` off one AOI_Debounce (PalletAtEscapement, PalletAtProcessPosition, InfeedHighLevel; PalletAtProcessPosition, OutfeedHighLevel; TC_PalletPick\'s four pallet / part eyes as he returned them) |\n' +
      '| New states | Place 31 Wait For Infeed Conveyor Clear (34 push, 37 dwell, 40 return, 43 complete) · Return 19 Wait For Outfeed Conveyor Clear (22 push, 25 dwell, 28 return, 31 complete) |\n' +
      '| Memories | Place OTU at 7 / 40 · Return OTU at 7 / 28 |\n' +
      '| Belt faults | `AlarmTimer{Belt}NotRunning` 3 s on Run{Belt} AND NOT i_{Belt}.Active, sealed; Place alarm 14, Return alarm 9 |\n' +
      '| Handshake | `i_PalletLoaded` / `i_PnpClearOfPlace` are replaced by direct references to TC_UnloadPNP\'s parameters when it is written (build 3) |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| 0.19.1 | ' + ISO + ' | Jason\'s 0.19 return taken in (On / Off photoeyes, state-13 escapement-off exit), lessons, cover note | same session as 0.19 | 0.00 | none |\n| ' + VERSION + ' | ' + ISO + ' | TC_PalletPlace / TC_PalletReturn regenerated with his rulings (high-level wait state, belt not running fault), cover note; no review | same session | 0.00 | none |\n');
  console.log('plan files: TC_PalletPlace_plan.json, TC_PalletReturn_plan.json, NAMES_CONTRACT (0.19.2 note), cost_ledger.md\ndone: v' + VERSION);
}
