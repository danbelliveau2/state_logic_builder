# 1163 L2S1 / L2S2 Tube PNP — program proposal — 2026-12-18 (rev 2)

Inputs: `C:\1163 AI Code\AI Inputs\L2S1 & L2S2 PNP` (Master Electrical 2026-12-18 BOM + IP tabs, VB9 2026-11-20 and VB10 2026-12-07 SMC layouts, the two valve-order notes, five CAD screenshots), the designer's description of 2026-12-18 (sequence, leading / trailing cylinders, initialized state, gripper open or closed at initialization, retainer order, Z pick / place elevations) and Jason's answers of 2026-12-18 (§8). Baseline: v0.36.2. Nothing built.
No walkthrough transcript and no timing sheet for these stations. Values not in the documents are seeded below and listed as assumptions.

## 1. How the stations work (my reading — confirm)

Two identical stations on the L2 indexer, each with an Upstream head (nest A) and a Downstream head (nest B). Each head takes the cut tube its own tube feeder left in staging (`L2_S0n_TubeFeed{Side}`: blue tube at S1, clear tube at S2) and places it into the nest. The heads share nothing: own X, Z, gripper, nest opener, top retainer, own valves. The top retainer holds the tube in the staging: it retracts once the gripper has the tube and re-extends as X carries the tube away. A bad tube is never presented: the feeder pushes its reject out (Jason, feeder change, separate session).

| Mechanism (per head) | Hardware | Sensing |
|---|---|---|
| X axis, leading + trailing cylinder, one valve | SY3200 5/2 double | extended + retracted switch on each cylinder |
| Z axis, leading + trailing cylinder, one valve | SY3300 5/3 closed center | extended + retracted switch on each cylinder; pick and place are different elevations (mechanical): extended switches made at the pick only, at the place every switch is off → place by delay |
| Gripper, leading + trailing, one valve | SY3200 5/2 double | none (delay) |
| Nest opener, leading + trailing, one valve | SY3300 5/3 closed center | retracted switch on each cylinder; extended by delay |
| Top retainer plate | SY3200 5/2 double | retracted switch; extended by delay |
| Tube feeder handshake | `L2_S0n_TubeFeed{Side}` | `q_TubeReady` in; `p_TubeTaken` out (the feeder's leading-edge sensor and its staging-empty rung are feeder work, revisited later) |

Home (designer): top retainer extended, X retracted, Z retracted, nest opener retracted, gripper open. `q_ActuatorsSafe` = Z retracted and nest opener retracted (Jason: all Z axes and nest openers; not the retainer, not X).

## 2. Programs (law 3: one program per state machine)

| Program | Head | Nest side | StaNum / StaNumPre | Feeder | I/O |
|---|---|---|---|---|---|
| `L2_S01_TubePNPUpstream` | S1 upstream | A | 1 / none (first station) | `L2_S01_TubeFeedUpstream` | VB9 |
| `L2_S01_TubePNPDownstream` | S1 downstream | B | 1 / none | `L2_S01_TubeFeedDownstream` | VB9 |
| `L2_S02_TubePNPUpstream` | S2 upstream | A | 2 / 1 | `L2_S02_TubeFeedUpstream` | VB10 |
| `L2_S02_TubePNPDownstream` | S2 downstream | B | 2 / 1 | `L2_S02_TubeFeedDownstream` | VB10 |

One generator, four programs by parameter (station, side, feeder, points). Form: template `S01_PartLoad` (pneumatic X / Z / gripper load station: two-switch axes, gripper by delay, Attempt at the first nest motion, `PartLoaded` + Success at the release) with the machine's own forms laid over it — held-part latch unlatched on the gripper opened alone and the 3 / 124 → 4 resume (`L2_S03_SolventGripper`, Jason 2026-12-18), nest opener closed-switch / opened-by-delay (`L2_S06_SoftCapGripper`), dial station-trigger block, Lockout per side, Station Complete.
S01 CycleStation = template load-station form (nest not locked out, not cleanout, no Attempt here). S02 CycleStation = S03 form: `PartLoaded` and S01 Success (or Lockout) on the nest, no Attempt here.

## 3. Sequence (designer's order, +3 per state, one action per state)

| State | Does | Goes on when |
|---|---|---|
| 4 | Wait for the index: nest on station, `CycleStationA`, indexer waiting; holding a tube it re-enters at 16 | `q_WaitStationsComplete` (SS bypass) |
| 7 | Wait for a tube in the staging | `TubeReady` and not `p_TubeTaken` (dry run: none) |
| 10 | Extend Z onto the tube | `ZAxisAtPick` (both extended switches) |
| 13 | Close the gripper; `HoldingTube` latched | gripper closed (delay) |
| 16 | Retract the top retainer | retainer retracted |
| 19 | Retract Z, tube out of staging | Z retracted |
| 22 | Extend X, extend the top retainer, open the nest — one state; Attempt latched; `p_TubeTaken` latched | X extended, retainer extended, nest opener extended |
| 25 | Extend Z into the nest | `ZAxisAtPlace` (retracted switches off, delay) |
| 28 | Close the nest | nest opener retracted (both switches) |
| 31 | Open the gripper; on opened: `PartLoaded` (S01) + Success | gripper opened |
| 34 | Retract Z | Z retracted |
| 37 | Retract X | X retracted |
| 40 | Cycle Complete, `q_StationComplete` | → 4 |
| 100 | Initialization: retract Z | Z retracted: no tube held → 103; tube held (gripper closed) → 124 |
| 103 | Retract X (no tube held) | X retracted |
| 106 | Open the gripper | gripper opened |
| 109 | Close the nest | nest opener retracted |
| 112 | Extend the top retainer | retainer extended |
| 124 / 127 | complete / fault | — |

Initialized = Z retracted and either (not holding: X retracted, gripper opened, nest closed, retainer extended) or (holding: gripper closed). Initialization never opens a gripper that holds a tube and never moves X with a held tube.
Held tube at restart (`HoldingTube` kept through every stop, unlatched on `GripperOpened` alone): state 4 → 16 once the indexer is waiting and the nest on station is free for this station (`CycleStationA`, or an Attempt without a result); 16 and 19 pass at once when the retainer is already retracted and Z already up, and the tube is placed in that nest. Gripper output re-commanded from `HoldingTube` after a stop (S03 form).
Every tube presented is good (Jason): Success at the release, no failure path at this station.
Dry run: 7 leaves at once; outputs run; tracking as the template.
`p_TubeTaken`: latched at 22 (tube clear of the staging, retainer back), unlatched when the feeder's `q_TubeReady` drops (next feed started). State 7 never picks on a stale ready flag. The feeder's staging-empty rung (today the `Debug.1` placeholder) and its leading-edge sensor are the feeder change Jason will revisit; `p_TubeTaken` is there for it.

## 4. R01 derived bits (per head)

| Bit | Rung |
|---|---|
| `XAxisExtended` | leading ext AND trailing ext, neither retracted, extend commanded (template two-switch form, both cylinders); `XAxisRetracted` the mirror |
| `ZAxisRetracted` | both retracted switches, retract commanded |
| `ZAxisAtPick` | retracted switches off, extended switches on (both cylinders), extend commanded (Jason, ask 138) |
| `ZAxisAtPlace` | retracted switches off, extended switches off, extend commanded, `ZAxisPlaceDelay` done (Jason, ask 138) |
| `NestOpenerRetracted` | both retracted switches, retract commanded; `NestOpenerExtended` = neither switch, extend commanded, delay done |
| `TopRetainerRetracted` | switch; `TopRetainerExtended` = switch off, extend commanded, delay done |
| `GripperClosed` / `GripperOpened` | commanded state + delay |
| `TubeReady` | `\L2_S0n_TubeFeed{Side}.q_TubeReady` |

Seeds (CE sets): gripper open / close delay 300 ms, nest opener and retainer extended delay 500 ms (the S06 values), Z place delay 500 ms; alarm timers as the template.

## 5. Alarms (Jason 2026-10-19 forms; none on a delay-only device)

| # | Alarm | Form |
|---|---|---|
| 0 | Waiting For Tube Ready | state 7, 10 s, warning (upstream supply) |
| 1–3 | Waiting For X Axis To Extend / Retract, X Axis Sensors/Outputs Misconfigured | template |
| 4 | Waiting For Z Axis To Extend | extend commanded, neither `ZAxisAtPick` nor `ZAxisAtPlace`, TON |
| 5–6 | Waiting For Z Axis To Retract, Z Axis Sensors/Outputs Misconfigured | template |
| 7 | Waiting For Nest Opener To Close | sensed |
| 8 | Waiting For Top Retainer To Retract | sensed |
| — | Loss Of VB9 EIP | Supervisor |

No gripper, nest-open, retainer-extend or Z-place alarm beyond #4 (coils and no sensor at that position). No ConsecFails and no failure code here: every tube presented is good. `q_Pause` = Alarm[0] active (template load-station form) — see ask 136.

## 6. I/O

**VB9** `vb09_MainAssembly` 10.68.167.95 — new generic SINT node (EX600-SEN7, ED2, DXPC ×3; 12 stations, 2 blanks). In 4 / out 4 as the 3-module VB8 (3 input bytes + pad; 24 coils in 3 bytes + pad). In: [0] IN1, [1] IN2, [2] IN3. Out: valve n = bits 2n-2 (A, extend / close) / 2n-1 (B), the vb05 / VB12 convention. Valve types (Jason): 1, 3, 6, 8 = SY3300 5/3 closed center (nest openers, Z axes); 2, 4, 5, 7, 9, 10 = SY3200 5/2 double (X axes, grippers, top retainers). Same on VB10.

| Point (BOM) | Upstream | Downstream |
|---|---|---|
| Leading nest opener retracted | 0.0 | 1.3 |
| Leading X extended / retracted | 0.1 / 0.2 | 1.4 / 1.5 |
| Leading Z extended / retracted | 0.3 / 0.4 | 1.6 / 1.7 |
| Trailing nest opener retracted | 0.5 | 2.0 |
| Trailing X extended / retracted | 0.6 / 0.7 | 2.1 / 2.2 |
| Trailing Z extended / retracted | 1.0 / 1.1 | 2.3 / 2.4 |
| Top retainer retracted | 1.2 | 2.5 |
| Valve 1 / 6 nest opener open / close | 0.0 / 0.1 | 1.2 / 1.3 |
| Valve 2 / 7 X extend / retract | 0.2 / 0.3 | 1.4 / 1.5 |
| Valve 3 / 8 Z extend / retract | 0.4 / 0.5 | 1.6 / 1.7 |
| Valve 4 / 9 gripper close / open | 0.6 / 0.7 | 2.0 / 2.1 |
| Valve 5 / 10 top retainer extend / retract | 1.0 / 1.1 | 2.2 / 2.3 |

**VB10** (exists, in 8 / out 6, S3 solvent on IN3 CH6-7, IN4, AXA and the DYPE bytes [0-1]): L2S2 inputs on the same IN1–IN3 channels as VB9 (bytes [0]–[2], bits as above). Own coils at out [2]–[5]: valve 1 nest opener 2.0 / 2.1 · 2 X 2.2 / 2.3 · 3 Z 2.4 / 2.5 · 4 gripper 2.6 / 2.7 · 5 retainer 3.0 / 3.1 · 6 nest opener 3.2 / 3.3 · 7 X 3.4 / 3.5 · 8 Z 3.6 / 3.7 · 9 gripper 4.0 / 4.1 · 10 retainer 4.2 / 4.3.
**Tube leading edge sensors** (BOM: 902DR / 942DR / 1002DR / 1042DR Input 1): feeder inputs, not PNP; wired in the feeder session.

Machine edits with the increment: vb09 module + `_IN` / `_OUT` / EIP tags, MapInputs / MapOutputs CPS, Supervisor EIP node + loss alarm, ParameterConnections (VB9 all, VB10 new points); indexer L2_S00 R01 StationsComplete / ActuatorsSafe / Pause take the four programs, R03 `StationCompleteTimes[1]` / `[2]`; Supervisor AllSMInAuto / MachineStopped / StartOK / NoMachineFaults / NoMachineWarnings and the Alarms lists take the four. The feeders are not touched in this increment. `g_L2StationList[1]` / `[2]` already read "L2S01 / L2S02 Tube Load: "; Station[1] / [2] exist in L2_Tracking.
Scripts: `lib/s1/tubePNP.cjs` (station, side, feeder, points as parameters) → four programs; `build1163_v037.cjs` on the 0.36.2 stamp; shapeLint budget for the family; cover note S01 / S02 sections.

## 7. Asks

None open. Asks 128–138 answered 2026-12-18 (§8).

## 8. Answers (Jason, 2026-12-18)

| # | Answer |
|---|---|
| 128 | Four programs, one per head, `L2_S0n_TubePNP{Upstream|Downstream}`, template S01_PartLoad + the S03 / S06 forms |
| 129 | Order as given: index first, then the tube |
| 134 | S02 loads only a nest with its S01 tube (StaNumPre 1) |
| 135 | PNP waits on `q_TubeReady` alone and publishes `p_TubeTaken` for the feeder change |
| 136 | Indexer pause on Waiting For Tube Ready (template load-station form) |
| 137 | Held tube resumes at 16 into the nest on station; both leading and trailing switches required on X and Z |
| 130 | Retainer not in actuators-safe. Actuators safe = all Z axes and nest openers retracted |
| 131 | A bad tube is never presented; the feeder pushes the reject out (feeder change, separate session) |
| 132 | Leading-edge sensors are a feeder change, not PNP; revisited later |
| 133 | VB9 and VB10 closed-center valves are stations 1, 3, 6, 8 |
| 138 | "Z pick is ret off and ext on. Z place is ret off ext off for time delay." Delay seeded 500 ms, CE sets |
| — | Top retainer retracts after the gripper closes, extends with X and the nest opener; Z pick and place are different elevations, extended switch at the pick only, place by delay |

## Open
None. Proposal complete and confirmed (Jason, 2026-12-18: "all other assumptions are correct"); build on go.
