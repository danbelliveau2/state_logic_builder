#!/usr/bin/env node
'use strict';
/**
 * shapeLint.cjs — "SAME LOOK AND FEEL AS THE EXAMPLES" checker (2026-09-18, Dan + Jason v1.1 review)
 *
 * Dan: "even if you don't have an example, you can't ever create something that doesn't look and feel like
 * the examples you do have … same theory and approach on every station." This script makes that a gate:
 *
 *   1. VOCABULARY   every instruction / AOI call in a program must appear somewhere in the example corpus.
 *                   The project file wins over Examples\ (Jason 2026-09-23).
 *   2. SHAPE BUDGET tags, rungs and non-tracking OTL/OTU per program may not exceed the closest example (+25 %).
 *   3. FORBIDDEN    platform-scoped (see JOB.platform): Single Step / Single Cycle / AutoIdle are forbidden on
 *                   the cam chassis and REQUIRED on the dial (Jason 2026-09-18, 2026-09-23); Chassis_CamPos_Check
 *                   is the mirror. Plus AIN1:/AOUT1: module-name addressing, bypass constants, PLC-5 mnemonics,
 *                   provenance narrative in comments.
 *   4. WORDING      rung comments = one sentence (Jason); tag descriptions <= 30 characters (Jason).
 *   5. ROUTINES     routine set must be one the examples use.
 *   6. AOI DATA     an AOI backing tag may carry a <Data> block only in a shape an example instance shows.
 *   7. SCHEDULE     MapInputs first in MainTask (Jason); heat programs in the 1 s periodic task (Jason).
 *
 * FOR A NEW JOB: edit the JOB block below and nothing else. Everything under it is platform- and
 * job-independent (Jason, 2026-09-23 — this replaces forking a per-job copy of the script).
 *
 * Run:  node scripts/shapeLint.cjs [file.xml ...]      (default: every program in JOB.progDir)
 *       node scripts/shapeLint.cjs --json               (machine-readable)
 * Exit: 0 clean, 1 findings.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

// ═══════════════════════════════════════════════════════════════════════════════
// JOB CONFIG — the only part that changes per job
// ═══════════════════════════════════════════════════════════════════════════════
const JOB = {
  id: '1163',

  // 'chassis-1up' cam chassis, one nest      ChassisStandard_1UP.L5X        (13 programs, single-sided)
  // 'chassis-2up' cam chassis, two-up        ChassisStandard_2UP_*.L5X      (19 programs, A/B twins)
  // 'dial'        indexing dial / ring       SoftwareStandardization.L5X (V5.3, 23 programs; replaced SoftwareStandardizationNew 2026-11-03)
  // 'standalone'  no indexer, no cams        1131 Tarkett (Dan 2026-09-28, D006): services from the standard project,
  //               stations self-actuated with p_ handshakes; single step is the StateMachine-skeleton HMI_Toggle form
  // 1163 L2 is the 2UP linear indexer (SoftwareStandardization2UP): single step is required, no cam positions.
  platform: 'dial',

  progDir: 'generated/1163/build/programs',
  tasks: 'generated/1163/build/controller/Tasks.xml',

  corpus: [
    // THE PROJECT FILE WINS: the job file (Jason's export) first, then the 2UP template it came from, V5.3 for the
    // servo / VFD / alarm forms (S05_ServoPNP, S10_FlexFeedConveyor, S03_PartLoad) and job 1146 for the PowerFlex 525 form.
    'X:/Electrical Dept/SDC Engineer/Deliveries/1163/_history/1163_Haemonetics_v0.2_returned_2026-10-29.L5X',
    'X:/Electrical Dept/SDC Engineer/Deliveries/2UP Linear Indexer/SoftwareStandardization2UP.L5X',
    'X:/Electrical Dept/SDC Engineer/Deliveries/SoftwareStandardization V5.3/SoftwareStandardization.L5X',
    'C:/1163 AI Code/AI Inputs/_1146_AlconNewRegisters.L5X',
    // the cam form (MCCP / MAPC / MAS Position Cam) for the L2S10 coiler comes from the chassis template Chassis program
    'plc-reference/training-material/SDC Standard Templates/ChassisStandard_2UP_2026-09-17.L5X',
    // State_Engine_128Max 5.1 backing image (8 values): v0.14, verified in Studio by Jason 2026-11-13; the older corpus files carry the 5.0 image
    'X:/Electrical Dept/SDC Engineer/Deliveries/1163/_history/1163_Haemonetics_v0.14_2026-11-13.L5X',
  ],

  // Instructions this job legitimately uses that the corpus cannot supply.
  vocabularyExtras: {
    // Banner Q4X IO-Link process-data decode, built from Jason's Schneider snippet (2026-10-30); called in the Dereeler programs.
    AOI_BannerQ4X_PD: 'Banner Q4X IO-Link decode AOI (Jason, 1163 v0.4)',
  },

  // closest example per program family: [maxTags, maxRungs, maxNonTrackingLatches, note]
  families: [
    [/^L2_S0[12]_TubeFeed(Upstream|Downstream)$/, [215, 170, 16, 'S05_ServoPNP one axis (~100 tags / 95 rungs) + S03_PartLoad pneumatics for cutter, selector, inserter, two grippers (~60 / 40) + S04_PartVerify result (~10 / 5) +25 %; +8 OTL/OTU for the loaded / released / last-tube memories (Jon, 2026-12-07, v0.22)']],
    [/^L2_S0[12]_Dereeler(Upstream|Downstream)$/, [120, 100, 8, 'S10_FlexFeedConveyor VFD half (~60 tags / 55 rungs, 4 manual-latch OTL/OTU) + 1146 fd01_FFConv rungs (~10 / 8) + dereeler state machine (~15 / 10) +25 %; +4 OTL/OTU for the two spool-empty memories']],
    [/^L2_S1[04]_(Blue|Clear)TubeCoiler$/, [360, 290, 12,'S05_ServoPNP (~136 tags / 95 rungs, 2 axes) scaled to 5 axes (+3 x ~45 tags / 23 rungs) + two heads of grippers and nest openers (S03 form, ~40 / 20) + chassis MCCP / MAPC cam rungs (~14 / 6) +25 %; latches: CamJog{Side} and CoilStarted{Side} in the S04 HoldingPart OTL/OTU form (Jason, 1163 0.26, 2026-12-11), SingleCycle; L2_S14 is the same program on its own devices']],
    // 1163 L1 (2026-11-06): the L2 indexer and tracking programs re-pointed - L2_S00 92 tags / 84 rungs + 4 StationCompleteTimes rungs; L2_Tracking 40 tags / 10 rungs + one position table
    [/^L1_S00_IndexerNoSP$/, [115, 110, 2, 'L2_S00_IndexerNoSP (template S00_IndexerNoSP, 92 tags / 84 rungs) + 4 StationCompleteTimes rungs +25 %']],
    [/^L1_Tracking$/, [52, 19, 0, 'L2_Tracking (template Tracking, 40 tags / 15 rungs) + p_StationPositionB +25 %']],
    // 1163 L2S04 (2026-11-06): escapement (one axis + blade, two rotaries, two grippers, blow-off, reject blocks), PNP (three axes, four grippers,
    // two load cells, pass / fail), dispensers (Dereeler-sized follower)
    [/^L2_S04_SpikeEscapement$/, [240, 200, 10, 'S05_ServoPNP one axis (~100 tags / 95 rungs) + S03 pneumatics for blade, two rotaries, two grippers, blow-off (~60 / 45) + two reject blocks and feeder (~15 / 15) +25 %; latches = part-held memories and feeder bowl']],
    [/^L2_S04_SpikePNP$/, [360, 260, 24, 'S05_ServoPNP (~136 tags / 95 rungs, 2 axes) + a third axis (~45 / 23) + four grippers (S03 form, ~40 / 20) + S04 pass / fail with two load cells (~40 / 25) +25 %; latches = force-watch memories per side (8) + tracking']],
    [/^L2_S04_Dispenser(Upstream|Downstream)$/, [90, 75, 2, 'S10_FlexFeedConveyor follower half (~60 tags / 55 rungs) + Dosaset handshake (~15 / 12) +25 %']],
    // 1163 L2S1 / L2S2 tube PNP (2026-12-18): one pneumatic head per nest side - template S01_PartLoad (90 tags / 77 rungs: two-switch X, Z, gripper by delay,
    // Attempt / PartLoaded / Success, 6 device alarms) + a top retainer and a nest opener in the S06 form (~12 / 8) + the S03 held-tube resume +25 %;
    // latches = HoldingTube (S03 form) and the p_TubeTaken feeder handshake; 0.39: every X, Z and nest opener cylinder has its own position bits and its own faults (Jason, 2026-12-18)
    [/^L2_S0[12]_TubePNP(Upstream|Downstream)$/, [130, 120, 4, 'S01_PartLoad (~90 tags / 77 rungs) + top retainer and nest opener (S06 form, ~12 / 8) + S03 held-tube resume + one bit and one fault per leading / trailing cylinder (+16 tags / +14 rungs, Jason 1163 0.39, 2026-12-18) +12 %; latches = HoldingTube, p_TubeTaken']],
    // 1163 L2S03 (2026-12-10): the solvent apply head - L2_S06_SoftCapGripper pneumatics for two heads (Z, X, dispenser slide, two nest openers, two grippers)
    // + L2_S04_SpikePNP tracking per nest side with the dip judge; the two dispensers are the L2_S04 programs moved
    [/^L2_S03_SolventGripper$/, [200, 185, 20, 'L2_S06_SoftCapGripper (~75 tags / 65 rungs) + a second head of nest opener and gripper and the X / dispenser slides (S03 form, ~35 / 25) + S04 tracking per nest side with the judge and ConsecFails (~40 / 30) + Z analog zones (~10 / 7) +25 %; latches = held-tube memories (2), Dipped, dip-complete per side (2), single step']],
    [/^L2_S03_Dispenser(Upstream|Downstream)$/, [90, 75, 2, 'L2_S04_Dispenser moved: S10_FlexFeedConveyor follower half (~60 tags / 55 rungs) + Dosaset handshake (~15 / 12) +25 %']],
    // 1163 L2S6-L2S9 (2026-11-12): Epson tube insert - robot (V5.3 S08 form + a one-sensor nest opener + S04 force judge), soft cap gripper
    // (three pneumatics, S03 form), dispenser (the S04 clone)
    [/^L2_S0[6-9]_InsertRobot$/, [140, 146, 12, 'Dipped latch rung in the S03 solvent-gripper form (+1, Jason 1163 0.36.1, 2026-12-18); consecutive failures once per cycle in the S03 form (3 rungs, Jason 1163 0.28, 2026-12-11); S08_EpsonRobotPNP (~66 tags / 88 rungs) + S03 one-sensor cylinder (~10 / 6) + S04 load cell judge and ConsecFails (~20 / 14) +25 %; latches = force-watch memories (3) + tracking']],
    [/^L2_S0[6-9]_SoftCapGripper$/, [92, 85, 2, 'S03_PartLoad pneumatics for a slide, a gripper and a nest opener (~45 tags / 40 rungs) + state engine block + the station-trigger single-step block (5 rungs / 2 tags, 1163 v0.31) +25 %; latch = the held-cap memory']],
    [/^L2_S0[6-9]_Dispenser$/, [90, 75, 2, 'L2_S04_Dispenser clone: S10_FlexFeedConveyor follower half (~60 tags / 55 rungs) + Dosaset handshake (~15 / 12) +25 %']],
    // 1163 L2S12 / L2S13 (2026-11-13): the L2S6 forms again - robot and dispenser unchanged, the gripper locate-only (a slide and a gripper, no nest opener, no held-part memory)
    [/^L2_S1[23]_InsertRobot$/, [140, 146, 12, 'Dipped latch rung in the S03 solvent-gripper form (+1, Jason 1163 0.36.1, 2026-12-18); consecutive failures once per cycle in the S03 form (3 rungs, Jason 1163 0.28, 2026-12-11); L2_S06_InsertRobot (Jason v0.13): S08_EpsonRobotPNP + S03 one-sensor cylinder + S04 load cell judge and ConsecFails +25 %; latches = force-watch memories (3) + tracking']],
    [/^L2_S1[23]_YSiteGripper$/, [77, 70, 0, 'L2_S06_SoftCapGripper less the nest opener and the held-cap memory: S03_PartLoad pneumatics for a slide and a gripper (~35 tags / 32 rungs) + state engine block + the station-trigger single-step block (5 rungs / 2 tags, 1163 v0.31) +25 %']],
    [/^L2_S1[23]_Dispenser$/, [90, 75, 2, 'L2_S06_Dispenser clone: S10_FlexFeedConveyor follower half (~60 tags / 55 rungs) + Dosaset handshake (~15 / 12) +25 %']],
    // 1163 L2S11 + transfer conveyor pick (2026-12-02): the L2S10 two-head form on one axis with pneumatic heads; the escapement form without a shuttle
    [/^L2_S11_MacaroniLoadPNP$/, [220, 200, 16, 'L2_S10 two-head tracked form on one axis (S05_ServoPNP one axis ~100 tags / 95 rungs) + S03 pneumatics for two heads of Z, rotary, nest opener, gripper (~70 / 50) + per-side tracking (~20 / 15) +25 %; latches = held-part memories, the pick-pass memory, single step']],
    [/^TC_PalletPick$/, [130, 110, 2, 'L2_S04_SpikeEscapement pneumatic half: S03 one-sensor lifts, sensorless escapements by delay (~45 tags / 35 rungs) + L2_S01 photoeye debounce (~8 / 4) + state engine block +25 %']],
    // 1163 transfer conveyor place / return ends (2026-12-03): the TC_PalletPick form + one PowerFlex 525 belt in the L2_S01 Dereeler form
    [/^TC_PalletPlace$/, [150, 120, 6, 'TC_PalletPick (~110 tags / 90 rungs) + L2_S01 Dereeler payout VFD (~8 tags / 7 rungs) +25 %; latches = PalletLowered / PalletLoaded seat memories (PickPassB form), the belt manual latch (Dereeler form)']],
    [/^TC_PalletReturn$/, [150, 120, 4, 'TC_PalletPlace without the lift; latches = PalletRaised seat memory, the belt manual latch']],
    // 1163 transfer conveyor unload pick and place (2026-12-03): the L2S11 head form with one head, five X positions and no tracking
    [/^TC_UnloadPNP$/, [190, 165, 16, 'L2_S11_MacaroniLoadPNP one head: S05_ServoPNP one axis (~100 tags / 95 rungs) + S03 pneumatics for Z, nest opener, two grippers (~35 / 25) + vision / robot / place handshakes (~15 / 10) +25 %; latches = held-part and failed-part memories per gripper, the storage gripper selector, the pallet-loaded handshake']],
    // 1163 DLD Macaroni Forming Verify (2026-12-07): S03 pneumatics for a one-sensor slide, two two-sensor rotaries, two sensorless grippers + S04_PartVerify ConsecFails + the S09 camera sequence on the CV-X PLC link
    [/^TC_MacaroniVerify$/, [140, 115, 16, 'S03_PartLoad pneumatics (~45 tags / 30 rungs) + S04_PartVerify pass / fail (~10 / 5) + camera ready / trigger / acknowledge / results (~15 / 12) + state engine block (~50 / 40) +25 %; latches = the four result publics and the PNP-in-fixture memory']],
  ],

  // Task schedule this job must satisfy. heatStationPrograms: [] when a job has no heaters.
  schedule: {
    heatTaskRateMs: 1000,
    heatTaskProgram: 'HeatControl',
    heatStationPrograms: [],
  },
};
// END JOB CONFIG — everything below is general
// ═══════════════════════════════════════════════════════════════════════════════

const PROG_DIR = path.join(ROOT, JOB.progDir);
const TASKS = path.join(ROOT, JOB.tasks);
const CORPUS = JOB.corpus.map((p) => path.resolve(ROOT, p));
const FAMILIES = JOB.families;
const IS_CHASSIS = JOB.platform.startsWith('chassis');

const ROUTINE_SETS = [
  "R00_Main,R01_Inputs,R02_Logic,R20_Alarms",
  "R00_Main,R01_Inputs,R02_StateTransitions,R03_StateLogic,R20_Alarms",
  "R00_Main,R01_Inputs,R02_StateTransitions,R03_StateLogic,R04_ZAxisServo,R20_Alarms",
];
// A station carries one per-axis servo routine per axis, R04_{Axis}Servo, R05_{Axis}Servo, ... (S05_ServoPNP form: R04_XAxisServo,R05_ZAxisServo;
// the 1163 L2S10 coiler has five: R04_XAxisServo .. R08_RotaryAxisRightServo).
const ROUTINE_SET_RE = /^R00_Main,R01_Inputs,R02_StateTransitions,R03_StateLogic(,R0[4-9]_[A-Z][A-Za-z]*Axis[A-Za-z]*Servo)*,R20_Alarms$/;
const FORBIDDEN = [
  // chassis only — the dial platform requires this block
  ...(IS_CHASSIS ? [
    [/\bSS_OK\b|\bSS\b(?=[",)\s])|SingleStep|SingleCycle|SingleTrigger|SingleClearTracking|SingleDisableTracking|LocalSSONS/, 'single-step', 'Single Step / Single Cycle is not used on SDC chassis stations (Jason 2026-09-18); the dial platform does use it'],
    [/\bAutoIdle\b/, 'auto-idle', 'AutoIdle is not required in any inputs routine on the chassis (Jason 2026-09-18); the dial platform does mirror it'],
  ] : []),
  // dial only — Chassis_CamPos_Check is a chassis AOI. Jason's first SoftwareStandardizationNew export
  // carried it by mistake and he re-exported without it the same day (2026-09-23), so the dial template
  // no longer even defines it; this rule stays as the guard, because a dial station that reached for a
  // cam-position window would be wrong whether or not the template happened to declare the AOI.
  ...(!IS_CHASSIS ? [
    [/\bChassis_CamPos_Check\b/, 'chassis-aoi-on-dial', 'Chassis_CamPos_Check is a chassis AOI (Jason 2026-09-23); a dial station leaves state 4 on \\S00_Indexer*.p_OnStation and CycleStation, not a cam-position window'],
    [/XIC\(SingleCycle\)\[XIO\(AutoIdle\)/, 'gated-single-cycle-unlatch', 'the SingleCycle unlatch rung is not gated by XIC(SingleCycle): gated, the State 4 one-shot fired the scan the latch was set and a single cycle ran as a single step (Jason 2026-12-16, 1163 0.34, template V5.3.4) - form: [XIO(AutoIdle) XIO(HMI_LocalManualOverride) ,XIO(SingleCycle{side}) ,XIC(q_AlarmActive) ,XIC(Status.State[4]) ONS(ONS.n) ]OTU(SingleCycle)'],
  ] : []),
  [/\bAIN1:[IOC]\b|\bAOUT1:[IOC]\b/, 'module-name-address', 'local modules are addressed Local:<slot>:I - the 5069-IY4 is Local:5:I.Ch0X.Data (Jason 2026-09-18); the 5069-OF8 is gone (feeders are digital on/off)'],
  [/\bSTUB\b|DECLARED EXTENSION|\[CTX\]|\[CALL\]|\[BOM\]|\[ELEC\]|question #|NAMES.CONTRACT|X_ServoPNP|X_FlexFeed|MidBaseLoad|ChassisStandard|S06_IV4Vision|\bJason\b|\bDan\b|\bMark\b|\bMarks\b|\bHailey\b|doctrine|2026-0\d-\d\d|\bv0\.\d\b|\bv1\.\d\b/i, 'provenance-narrative', 'comments and descriptions describe the machine, never the build history or its sources'],
  [/i_Disable[A-Za-z]*Check|Bypass[A-Za-z]*Constant|ApplicationConstant|DebugLatch\b(?![\s\S]*Chassis)/, 'bypass-constant', 'no bypass / application constants - the examples have none'],
  [/(?:^|[\[\s,;)\]])(EQU|NEQ|LES|GRT|LEQ|GEQ|LIM|MOV)\(/, 'legacy-mnemonic', 'PLC-5 / SLC form - Studio v37 uses EQ NE LT GT LE GE LIMIT MEQ CMP and MOVE (Jason 2026-09-21); LIM( is what failed the v1.4 import'],
];

function readText(f) { return fs.readFileSync(f, 'utf8'); }
function walk(p, out = []) {
  if (!fs.existsSync(p)) return out;
  const st = fs.statSync(p);
  if (st.isDirectory()) for (const f of fs.readdirSync(p)) walk(path.join(p, f), out);
  else if (/\.(xml|L5X|l5x)$/i.test(p)) out.push(p);
  return out;
}
function rungTexts(xml) { return [...xml.matchAll(/<Text>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/Text>/g)].map((m) => m[1]); }
function calls(text) { return [...text.matchAll(/(?:^|[\[\s,;)\]])([A-Za-z_][A-Za-z0-9_]*)\(/g)].map((m) => m[1]); }

// ── corpus vocabulary ────────────────────────────────────────────────────────
const vocab = new Set();
for (const f of CORPUS.flatMap((p) => walk(p))) for (const t of rungTexts(readText(f))) for (const c of calls(t)) vocab.add(c);
vocab.add('NOP'); vocab.add('JSR');
// The Compare set, from the Studio v37 instruction tree (Jason, 2026-09-21). Admitted whole so a legitimate
// comparison is never flagged for being absent from the examples - MEQ appears in no example program.
for (const c of ['CMP', 'LIMIT', 'MEQ', 'EQ', 'NE', 'LT', 'GT', 'LE', 'GE']) vocab.add(c);
for (const c of Object.keys(JOB.vocabularyExtras)) vocab.add(c);

// ── AOI backing-tag shapes, learned from the corpus ──────────────────────────
// An AOI instance's L5K block is a packed MEMORY IMAGE (BOOLs in leading words, then the numeric
// members, locals included, with alignment) - it is not derivable from the definition. 1160 v1.6
// shipped a hand-written one and Studio rejected it with "Data type mismatch". So: a Data block may
// only be emitted in a shape an example already shows for that same AOI. No example instance ->
// declare the tag alone and let Studio initialise it.
const AOI_NAMES = new Set();
const AOI_L5K_ARITY = new Map();   // AOI type -> Set of top-level L5K counts seen in the corpus
function topLevelCount(l5k) {
  const b = l5k.trim().replace(/^\[/, '').replace(/\]$/, '');
  let d = 0, q = false, n = 1;
  for (const ch of b) {
    if (q) { if (ch === "'") q = false; continue; }
    if (ch === "'") { q = true; continue; }
    if (ch === '[') d++; else if (ch === ']') d--; else if (ch === ',' && d === 0) n++;
  }
  return n;
}
function learnAoiShapes(xml) {
  for (const m of xml.matchAll(/<AddOnInstructionDefinition[^>]*\sName="([^"]+)"/g)) AOI_NAMES.add(m[1]);
  for (const m of xml.matchAll(/<Tag\s+Name="[^"]+"[^>]*DataType="([^"]+)"[^>]*>/g)) {
    if (!AOI_NAMES.has(m[1])) continue;
    if (m[0].trimEnd().endsWith('/>')) continue;   // declaration-only; no body to learn from
    const i = m.index, j = xml.indexOf('</Tag>', i);
    if (j < 0) continue;
    const l = /<Data Format="L5K">\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(xml.slice(i, j));
    if (!l) continue;
    if (!AOI_L5K_ARITY.has(m[1])) AOI_L5K_ARITY.set(m[1], new Set());
    AOI_L5K_ARITY.get(m[1]).add(topLevelCount(l[1]));
  }
}
for (const f of CORPUS.flatMap((p) => walk(p))) learnAoiShapes(readText(f));
// Carrier-owned AOIs (plc-reference/standard/aoi/, applied to every delivery by applyStateEngine.cjs) take their shape from
// the definition: one packed word (EnableIn / EnableOut and every BOOL) + each non-BOOL Input / Output parameter + each
// non-BOOL local; InOut parameters are references and not in the image. The examples carry older revisions (MovingAverage
// 1.0 with 8 values; 1.1 has 10 - 2026-12-14), so the standard replaces what they taught for these types only.
{
  const dir = path.join(__dirname, '..', 'plc-reference', 'standard', 'aoi');
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /\.L5X$/i.test(n) && !/_v\d/.test(n)) : []) {
    for (const m of readText(path.join(dir, f)).matchAll(/<AddOnInstructionDefinition[^>]*\sName="([^"]+)"[^>]*>([\s\S]*?)<\/AddOnInstructionDefinition>/g)) {
      const members = [...m[2].matchAll(/<(Parameter|LocalTag)\s+Name="[^"]+"[^>]*>/g)].filter((t) => !/DataType="BOOL"/.test(t[0]) && !/Usage="InOut"/.test(t[0]));
      AOI_NAMES.add(m[1]);
      AOI_L5K_ARITY.set(m[1], new Set([1 + members.length]));
    }
  }
}
// the job's own AOI definitions name types the corpus may not carry
for (const f of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
  const defs = path.join(path.dirname(f), '..', 'controller', 'AddOnInstructionDefinitions.xml');
  if (fs.existsSync(defs)) { for (const m of readText(defs).matchAll(/<AddOnInstructionDefinition[^>]*\sName="([^"]+)"/g)) AOI_NAMES.add(m[1]); break; }
}

// ── per-program checks ───────────────────────────────────────────────────────
function programsIn(xml) {
  return [...xml.matchAll(/<Program\b[^>]*?\sName="([^"]+)"[^>]*>([\s\S]*?)<\/Program>/g)].map((m) => ({ name: m[1], body: m[0] }));
}
function lintProgram(p, file) {
  const F = [];
  const fail = (rule, where, msg) => F.push({ program: p.name, file: path.relative(ROOT, file), rule, where, msg });
  const fam = FAMILIES.find(([re]) => re.test(p.name));
  const isStation = /^S\d\d_/.test(p.name);
  const body = p.body;
  // 1. vocabulary
  const used = new Set();
  for (const t of rungTexts(body)) for (const c of calls(t)) used.add(c);
  for (const c of used) if (!vocab.has(c)) fail('vocabulary', c, `instruction/AOI "${c}" appears in no example program - use the form the examples use`);
  // 2. shape budget
  if (fam) {
    const [, [maxTags, maxRungs, maxLatch, note]] = fam;
    const tags = (body.match(/<Tag\s/g) || []).length;
    const rungs = (body.match(/<Rung\s/g) || []).length;
    // tracking writes and the template's single-step block (SingleCycle OTL / OTU, in every dial program since 1163 v0.31) are not internal latches
    const latches = [...body.matchAll(/OT[LU]\(([^)]+)\)/g)].map((m) => m[1]).filter((o) => !/p_Data/.test(o) && o !== 'SingleCycle');
    if (tags > maxTags) fail('shape-tags', `${tags} tags`, `more tags than the closest example allows (max ${maxTags}; ${note})`);
    if (rungs > maxRungs) fail('shape-rungs', `${rungs} rungs`, `more rungs than the closest example allows (max ${maxRungs}; ${note})`);
    if (latches.length > maxLatch) fail('shape-latches', `${latches.length} non-tracking OTL/OTU`, `internal latches beyond the example (max ${maxLatch}): ${[...new Set(latches)].slice(0, 8).join(', ')} - use OTE forms as the examples do`);
  }
  // 3. forbidden tokens
  for (const [re, rule, msg] of FORBIDDEN) {
    const m = body.match(re);
    if (m) fail(rule, m[0], msg);
  }
  // 4. wording (station programs only - template service programs carry Jason's own text)
  if (isStation) {
    for (const m of body.matchAll(/<Rung\s+Number="(\d+)"[^>]*>[\s\S]*?<Comment>\s*<!\[CDATA\[([\s\S]*?)\]\]>/g)) {
      const c = m[2].replace(/\s+/g, ' ').trim();
      const routine = (body.slice(0, m.index).match(/<Routine\s+Name="([^"]+)"[^>]*>(?![\s\S]*<Routine\s)/) || [])[1] || '?';
      if (c.length > 160 || /[.!?]\s+[A-Z(\\]/.test(c)) fail('comment-one-sentence', `${routine} rung ${m[1]}`, `rung comment must be one concise sentence (Jason 2026-09-18): "${c.slice(0, 90)}${c.length > 90 ? '…' : ''}"`);
    }
    const tagsSec = (body.match(/<Tags>([\s\S]*?)<\/Tags>/) || [])[1] || '';
    for (const m of tagsSec.matchAll(/<Tag\s+Name="([^"]+)"[^>]*>[\s\S]*?<Description>\s*<!\[CDATA\[([\s\S]*?)\]\]>/g)) {
      const d = m[2].trim();
      if (d.length > 30) fail('description-30', m[1], `tag description is ${d.length} characters, limit 30 (Jason 2026-09-18): "${d.slice(0, 60)}${d.length > 60 ? '…' : ''}"`);
    }
  }
  // 4b. AOI backing-tag data
  for (const m of body.matchAll(/<Tag\s+Name="([^"]+)"[^>]*DataType="([^"]+)"[^>]*>/g)) {
    if (!AOI_NAMES.has(m[2])) continue;
    // A self-closing <Tag .../> is declaration-only and has no body. Without this guard the
    // slice below runs past it to the NEXT tag's </Tag> and reads that tag's <Data> as if it
    // belonged to the AOI - which is how the 1158 delivery showed 12 phantom errors against a
    // correctly declared AOI_TorqueHome (the members were the following MOTION_INSTRUCTION's).
    if (m[0].trimEnd().endsWith('/>')) continue;
    const i = m.index, j = body.indexOf('</Tag>', i);
    if (j < 0) continue;
    const l = /<Data Format="L5K">\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(body.slice(i, j));
    if (!l) continue;   // declaration only - always safe, Studio initialises from the definition
    const seen = AOI_L5K_ARITY.get(m[2]);
    const n = topLevelCount(l[1]);
    if (!seen) fail('aoi-backing-data', m[1], `AOI backing tag "${m[1]}" (${m[2]}) carries a data block but no example instance of ${m[2]} exists to copy its shape from - the L5K image is a packed memory layout, not derivable; declare the tag with no <Data> block`);
    else if (!seen.has(n)) fail('aoi-backing-data', m[1], `AOI backing tag "${m[1]}" (${m[2]}) has an L5K block of ${n} top-level values; the example instances have ${[...seen].join(' or ')} - copy the example shape or declare the tag with no <Data> block`);
  }
  // 5. routine set
  if (isStation) {
    const set = [...body.matchAll(/<Routine\s+Name="([^"]+)"/g)].map((m) => m[1]).join(',');
    if (!ROUTINE_SETS.includes(set) && !ROUTINE_SET_RE.test(set)) fail('routine-set', set, `routine set is not one the examples use (${ROUTINE_SETS.slice(0, 3).join(' | ')})`);
  }
  return F;
}

// ── schedule checks ──────────────────────────────────────────────────────────
function lintTasks() {
  const F = [];
  if (!fs.existsSync(TASKS)) return F;
  const rel = JOB.tasks;
  const t = readText(TASKS);
  const main = t.match(/<Task\s+Name="MainTask"[^>]*>([\s\S]*?)<\/Task>/);
  const first = main && (main[1].match(/<ScheduledProgram\s+Name="([^"]+)"/) || [])[1];
  if (first !== 'MapInputs') F.push({ program: 'Tasks', file: rel, rule: 'mapinputs-first', where: first || 'none', msg: 'MapInputs must be the first program executed in MainTask (Jason 2026-09-18)' });
  const S = JOB.schedule;
  if (S.heatStationPrograms.length) {
    const heat = t.match(new RegExp('<Task\\s+Name="[^"]+"\\s+Type="PERIODIC"\\s+Rate="' + S.heatTaskRateMs + '"[^>]*>([\\s\\S]*?)</Task>'));
    const heatProgs = heat ? [...heat[1].matchAll(/<ScheduledProgram\s+Name="([^"]+)"/g)].map((m) => m[1]) : [];
    if (heatProgs.join() !== S.heatTaskProgram) F.push({ program: S.heatTaskProgram, file: rel, rule: 'heat-periodic-task', where: heatProgs.join(',') || 'none', msg: `exactly ONE program (${S.heatTaskProgram}: R00_Main + R02_Logic with the PID loops) runs in the ${S.heatTaskRateMs / 1000} s periodic task; the rest of the heat logic is ${S.heatStationPrograms.join(' / ')} in MainTask (Jason 2026-09-18 15:21)` });
    for (const p of S.heatStationPrograms) if (!main || !main[1].includes(`Name="${p}"`)) F.push({ program: p, file: rel, rule: 'heat-station-maintask', where: p, msg: 'the station heat program belongs in MainTask in standard SDC format (Jason 2026-09-18 15:21)' });
  }
  return F;
}

// ── main ─────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const json = args.includes('--json');
const files = args.filter((a) => !a.startsWith('--'));
const targets = files.length ? files.map((f) => path.resolve(f)) : fs.readdirSync(PROG_DIR).filter((f) => /^[A-Za-z].*\.xml$/.test(f)).map((f) => path.join(PROG_DIR, f));
let findings = [];
for (const f of targets) for (const p of programsIn(readText(f))) findings.push(...lintProgram(p, f));
if (!files.length) findings.push(...lintTasks());

if (json) console.log(JSON.stringify({ job: JOB.id, platform: JOB.platform, vocabulary: [...vocab].sort(), findings }, null, 2));
else {
  const by = new Map();
  for (const f of findings) { if (!by.has(f.program)) by.set(f.program, []); by.get(f.program).push(f); }
  for (const [prog, list] of by) {
    console.log(`\n== ${prog}  (${list.length} finding${list.length === 1 ? '' : 's'})`);
    const grouped = new Map();
    for (const f of list) { if (!grouped.has(f.rule)) grouped.set(f.rule, []); grouped.get(f.rule).push(f); }
    for (const [rule, fs2] of grouped) {
      console.log(`  ${rule}: ${fs2.length}`);
      for (const f of fs2.slice(0, rule.startsWith('description') || rule.startsWith('comment') ? 6 : 12)) console.log(`     - ${f.where}: ${f.msg}`);
      if (fs2.length > 6 && (rule.startsWith('description') || rule.startsWith('comment'))) console.log(`     … ${fs2.length - 6} more`);
    }
  }
  console.log(`\nshapeLint [job ${JOB.id}, ${JOB.platform}]: ${findings.length} finding(s) in ${by.size} program(s); corpus vocabulary ${vocab.size} instruction/AOI names`);
}
process.exit(findings.length ? 1 : 0);
