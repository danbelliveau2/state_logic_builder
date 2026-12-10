# 1163 L2S3 Solvent Apply — program breakdown proposal — 2026-12-10

Inputs: `C:\1163 AI Code\AI Inputs\L2S3` (Master Electrical 2026-12-10 BOM / IP tabs, VB10 + VB12 SMC layouts 2026-12-07, VB12 valve order note, four CAD screenshots), the designer's note of 2026-12-10 (X = horizontal MXS slide, Z = diagonal slide), the shipped S4 dispenser programs and `1163_S04_Dispensers.docx`, the L2S4 walkthrough (2026-11-06). Baseline: v0.24.1. Nothing built.
No walkthrough transcript, no timing sheet and no pneumatic schematic exist for this station (the binder's "L2S03 Timing" tab is the spike station under the old numbering). Values not in the documents are seeded below and listed as assumptions.

## 1. How the station works (my reading — confirm)

Two-up nest station on the L2 indexer: StaNum 3, StaNumPre 2 (blue tube loaded at L2S2; the spike goes onto it at L2S4). The two Marposs DST503 dispensers move here from S4 and wet the **blue tube ends** instead of the spike, so S4 becomes a dry insert.

| Mechanism | Hardware | Sensing |
|---|---|---|
| Gripper head, one per nest side (Upstream = nest A, Downstream = nest B) | two pneumatic grippers on one carriage | none (delay) |
| Z axis, diagonal slide (reaches down to the nests) | pneumatic, 5/3 closed-center valve | retracted switch + D-MP050B analog position (50 mm range) = "extended" and two mid-stroke thresholds |
| X axis, horizontal MXS slide (the red arrow) | pneumatic, 5/3 | extended switch only |
| Dispenser slide, carries both dispensers onto the held tube ends | pneumatic, 5/3 | extended / retracted switches |
| Nest opener per side (opens the nest so the tube ends can lift out) | pneumatic 5/2 double | retracted (nest closed) switch only |
| Tube present verify per side | Banner Q4X laser | digital in |
| Dispenser per side | DST503, 4 in / 4 out on the VB1 DMPF (as wired today) | READY, ALARMS, adapter echo |

Home: Z retracted, X retracted, dispenser slide retracted, nests closed, grippers open. q_ActuatorsSafe = Z retracted and both nests closed.

Cycle (designer's words in bold, the rest inferred from the CAD):
1. Index complete, nest on station, tube verified present per side.
2. **Extend the diagonal slide** to the nests.
3. **Close the grippers** on the tube ends.
4. **Open the nests.**
5. **Retract the diagonal cylinder; early in the retract stroke, on the analog, extend the MXS** — slack in the tube as the ends come up and over. Wait Z retracted and X extended.
6. Dispenser slide extends: the tube ends enter the bushings horizontally (Jason's rule). Dispense request, both units START and vibrate, dwell.
7. Dispenser slide retracts: tube ends out, START drops, the wheels refresh while the head returns.
8. **Extend the diagonal slide back toward the nest; close to fully extended, on the analog, retract the horizontal slide.** Wait Z extended, X retracted (delay).
9. Close the nests. 10. Judge. 11. Open the grippers. 12. Retract Z. Station complete.

## 2. Programs (law 3)

| Program | State machine | Owns | Form | Tracking |
|---|---|---|---|---|
| `L2_S03_SolventGripper` | the head, once per index | Z, X, dispenser slide, two grippers, two nest openers, two tube verify sensors; q_StationComplete / q_ActuatorsSafe / q_Pause to the indexer | L2_S06_SoftCapGripper (pneumatic Z + nest opener + gripper, one action per state) + L2_S04_SpikePNP (Work per side, Holding latches, judge, ConsecFails, restart by situation) + L2_S01 pneumatic faults | Station[3] per nest side: Attempt at the gripper close, Success when the dip completed, FailureType 31 tube missing, 32 dip not completed, 33 released at initialization |
| `L2_S03_DispenserUpstream` | DST503 follower | DMPF in / out of its unit | the S4 dispenser program moved: requester = SolventGripper, "Spike" wording → "Tube" (p_TubeOutOfDispenser, as the S6 form) | none; reads Station[3].OpStatus.LockoutA |
| `L2_S03_DispenserDownstream` | twin by script | second unit | same | LockoutB |

The dispenser slide rides in the gripper program: the sequence waits on it in line (Jason, 2026-11-12). The dispensers stay two programs: own PLC-mode entry, refresh turn and alarm, proven since v0.10.

Public interface: SolventGripper → `p_DispenseRequest` (slide extended, dwell running), `p_TubeOutOfDispenser` (slide retracted or Z not retracted); Dispenser{Side} → `p_DispenseReady`, `p_DispenseComplete`.

## 3. Sequence `L2_S03_SolventGripper` (+3 each, one action per state)

| State | Does | Goes on when |
|---|---|---|
| 4 | Wait for the index; Work{Side} = nest loaded at S2, tube present, not locked out. Holding tubes it re-enters by situation (§5) | WaitStationsComplete, any side working |
| 7 | Extend Z to the nests | Z extended (analog ≥ HMI_ZExtendedPosition) |
| 10 | Close the grippers on the working sides, Attempt latched | delay |
| 13 | Open the nests (working sides) | delay |
| 16 | Retract Z | analog past HMI_ZSlackPosition (retract stroke) |
| 19 | Extend X while Z keeps retracting | X extended switch and Z retracted switch |
| 22 | Extend the dispenser slide (both units ready, or dry run) | slide extended |
| 25 | Dwell, p_DispenseRequest on, Dipped latched | DispenseDwellDelay (700 ms) |
| 28 | Retract the dispenser slide | slide retracted and both working units p_DispenseComplete (or dry run) |
| 31 | Extend Z toward the nests | analog past HMI_ZReturnPosition (extend stroke) |
| 34 | Retract X while Z finishes extending | XRetractDelay done and Z extended |
| 37 | Close the nests | both retracted switches |
| 40 | Judge each side once: Success = Dipped and that unit completed; 32 otherwise; 31 set at state 4 for a working nest with no tube | — |
| 43 | Open the grippers, Holding cleared (open state or gripper opened delay) | delay |
| 46 | Retract Z | Z retracted switch |
| 49 | Cycle Complete, q_StationComplete | → 4 |
| 100 | Initialization: retract the dispenser slide | slide retracted |
| 103 | Open the grippers (nothing held only) | delay |
| 106 | Retract X (nothing held only) | delay |
| 109 | Retract Z (nothing held only) | Z retracted |
| 112 | Close the nests (nothing held only) | retracted switches |
| 124 / 127 | complete / fault | — |

Dry run: states 22-28 run without the dispenser handshake. A side with no tube (31) keeps its gripper open and its nest closed; the other side dips. Both sides missing: 4 → 49 directly. Feeder-type pause: none.
Alarms (Jason 2026-10-19 / 11-06 forms): waiting-for on every sensed move (Z extend, Z slack, X extend, slide extend, slide retract, Z return, nest close Up / Down, Z retract, dispenser Up / Down ready, dip complete Up / Down), nest open by delay gets the blade-form fault too; sealed faults Tube Missing Up / Down, Dip Not Completed Up / Down, Released At Initialization Up / Down, Consecutive Dip Failures (ConsecFails, setpoint 3); Loss Of VB10 EIP in the Supervisor.

## 4. Z position (analog) — R01

D-MP050B 4-20 mA on VB10 AXA CH0, 12-bit like the load cells: mm = counts × 0.01221 (50 mm / 4095), hardcoded in the CPT, the rung comment carries it (Jason, v0.23 rule). Zone bits on the actual position (Jason, 2026-12-04): `ZExtended` ≥ HMI_ZExtendedPosition, `ZPastSlack` ≤ HMI_ZSlackPosition, `ZNearNest` ≥ HMI_ZReturnPosition. Seeds: extended 48, slack 38, return 43 mm (CE sets). The retracted switch stays the hard "clear" for q_ActuatorsSafe.

## 5. Restart by situation (S4 rule, 2026-11-06)

Facts that survive every stop: Holding{Side} (set at 10, cleared at 43 / gripper opened / 103), Dipped (set at 25, cleared at 4), the five switches, the Z zones. Initialization never opens a gripper that holds a tube and never closes a nest on a held tube: holding → 100 (slide retracted) → 124. State 4 re-entry while holding: Z extended, X retracted, nests open → 37 close nests (dipped or not: judge decides); Z retracted, X extended, not dipped → 22; dipped, slide retracted → 31; Z between zones → the state whose move is under way.

## 6. I/O

**VB10** `vb10_MainAssembly` 10.68.167.96 — new generic SINT node (EX600-SEN7: ED2, DXPC ×4, AXA, DYPE). Byte order as Jason confirmed for VB5 / VB6: in [0] IN1 [1] IN2 [2] IN3 [3] IN4 [4-5] AXA CH0 [6-7] AXA CH1 → in 8; out [0-1] DYPE → VB12 (valve n = bits 2n-2 / 2n-1, A = extend / close), [2-5] VB10's own 12 coils → out 6. IN1 - IN3 CH5 and the own coils belong to the L2S2 tube PNP (not written).
S3 points: in 2.6 / 2.7 dispenser slide extended / retracted · 3.0 X extended · 3.1 Z retracted · 3.2 / 3.3 nest opener Downstream / Upstream retracted (BOM order) · 3.4 / 3.5 tube present Downstream / Upstream · AXA CH0 bytes 4-5 Z position.
**VB12** (D-sub from the DYPE): 1 dispenser slide 0.0 / 0.1 · 2 X 0.2 / 0.3 · 3 Z 0.4 / 0.5 · 4 nest opener Upstream 0.6 open / 0.7 close · 5 gripper Upstream 1.0 close / 1.1 open · 6 nest opener Downstream 1.2 / 1.3 · 7 gripper Downstream 1.4 / 1.5 · 8 unused. Stations 1-3 = the three SY3300 closed-center valves (6 mm blocks), 4-7 = SY3200 double.
**Dispensers:** VB1 DMPF bytes 46 / 52, Upstream nibble 0 / Downstream nibble 4, unchanged; the ParameterConnections re-point from the S04 to the S03 programs (BOM still files the units under L2S4, 5 m cables).

Machine edits with the increment: indexer L2_S00 R01 (ActuatorsSafe, StationsComplete, Pause take SolventGripper), R03 StationCompleteTimes[3]; `g_L2StationList[3]` = "L2S03 Solvent Apply: "; MapInputs / MapOutputs CPS for vb10; Supervisor EIP node + loss alarm for VB10, AllSMInAuto / MachineStopped / StartOK / NoMachineFaults / NoMachineWarnings drop the two S04 dispensers and take the three S03 programs; Alarms program entries. Station[3] exists in L2_Tracking.

## 7. S4 changes — `L2_S04_SpikePNP` (escapement untouched)

| What | Today (v0.24.1) | After |
|---|---|---|
| Programs | L2_S04_DispenserUpstream / Downstream | deleted (moved to S03) |
| States | 19 Z to dispense height · 22 X into dispensers · 25 dwell · 28 X pull out · 31 Z clear · 34 X pre-insert · 37 Z place … 64 complete | 19 Z retract · 22 X pre-insert · 25 Z place · 28 oscillate / funnel open · 31 open funnels · 34 X insert · 37 seat jog · 40 judge · 43 open grippers · 46 Z retract · 49 X pick · 52 complete; Status.State[] operand comments renumber with them (Jason, 2026-10-30) |
| Tags removed | DispenseReadyUpstream / Downstream, DispenseDwellDelay, Dipped, p_DispenseRequest, p_SpikeOutOfDispenser, XAxisDispense, XAxisDispenseRetract, ZAxisDispense, XTravelToDispense, XInDispenseZone | — |
| Positions | X: Pick, Dispense, DispenseRetract, PreInsert, FunnelOpen, Insert, SeatLimit · Z: Pick, Dispense, Place, Retract | X: Pick, PreInsert, FunnelOpen, Insert, SeatLimit · Z: Pick, Place, Retract (indices renumbered; every HMI value is still 0) |
| Alarms removed | Waiting For X Axis To Dispense, Dispenser Upstream Ready, Dispenser Downstream Ready, Z Axis To Dispense Height, X Axis To Pull Out | alarm indices shift; operand comments follow |
| R01 | ZAtHeight with the dispense height; X permissive with the dispense-travel leg, Z permissive with the dispense zone | ZAtHeight = Pick / Place / Retract; X permissive = Z homed and (Z retracted, or Z at place with X ≥ PreInsert − 1); Z permissive = X homed and (X at pick with the escapement safe, or X in the insert zone) |
| R03 | Dipped latch, dwell timer, the two dispenser handshake rungs; q_ActuatorsSafe accepts X at Dispense | removed; q_ActuatorsSafe = funnels open and (X at Pick, or Z at Retract) |
| State 4 re-entry | ten rows, five on Dipped / dispense zone | five rows: at pick 16 / 19, retracted at pick 22, retracted at pre-insert 25, place height 28 / 40 |
| Lesson 2026-11-06 "Z straight from pick to the dispense height" | — | no longer applies at S4; after the release Z lifts to Retract, then X to pre-insert (two different axes, no wait state needed) |
| Documents | cover note S4 section, `1163_S04_Dispensers.docx`, asks 10a-d / 40 | S4 section rewritten, `1163_S03_Dispensers.docx`, the asks move to S3 |
| Scripts | `lib/s4/pnp.cjs` (44 dispense references), `lib/s4/dispenser.cjs`, `coverNote1163S4.cjs` | pnp.cjs trimmed; dispenser.cjs → `lib/s3/dispenser.cjs` with the station and requester as parameters; new `lib/s3/solventGripper.cjs`; one `build1163_v025.cjs` on the 0.24.1 stamp: S4 programs regenerated and swapped in (the apply1163_v010 form), three S03 programs added |

Timing: the binder's spike-station sheet (4.5 s) loses the dispense steps (about 0.65 s); S3's own time is unmeasured, pneumatic only, seeds under 4 s.

## 8. Asks (default = what gets built on "yes")

| # | Question | Default | Who |
|---|---|---|---|
| 98 | Three programs as §2, names `L2_S03_SolventGripper` / `L2_S03_Dispenser{Side}`, station list "L2S03 Solvent Apply: "? | yes | Jason |
| 99 | Dispensers stay on the VB1 DMPF bytes 46 / 52 (cables reach S3)? | yes | Jason |
| 100 | VB10 in 8 / out 6 in the order of §6; VB12 valves 1-3 are the 5/3 closed-center ones? | yes | Jason |
| 101 | Nest openers IN4 CH2 = Downstream, CH3 = Upstream; tube verify CH4 = Downstream, CH5 = Upstream (BOM order)? | yes | Jason |
| 102 | The dispenser slide carries the bushings onto the tube ends only with Z retracted and X extended; the tube ends sit in the bushings for the dwell, then the slide pulls them out? | yes | Mark |
| 103 | Z analog scaled 50 mm / 4095 counts, hardcoded; the three thresholds are HMI setpoints seeded 48 / 38 / 43 mm? | yes | Mark / Jason |
| 104 | X retract (no switch): 500 ms delay plus Z at the nest proves the geometry? | yes | Mark |
| 105 | Missing tube = that side fails (31), the other side dips; both missing = no cycle; ConsecFails setpoint 3 is a fault? | yes | Jason |
| 106 | Stop with tubes held: initialization only retracts the dispenser slide; state 4 re-enters by situation (§5)? | yes | Jason |
| 107 | q_ActuatorsSafe = Z retracted and both nests closed (grippers may be open or closed)? | yes | Mark |
| 108 | S4 X / Z position indices renumbered with the dispense positions gone? | yes | Jason |
| 109 | The binder "Solvent Dispensing" tab still says the spike ID is wetted; S3 wets the blue tube OD — binder to be corrected? | — | Mark |
| 110 | The two units are now dipping a tube end instead of a spike: do the unit settings and the adapter change (N. C. VIB. 2, D. A. START 0, adapter position 1 were set for the spike at S4; a tube may need a different adapter bushing or vibration count)? | no change | Tim |

Assumptions seeded (CE sets): gripper and nest delays 100 ms, X retract delay 500 ms, dwell 700 ms, waiting-for presets 5 s (dispensers 10 s), Z thresholds as ask 103, dry run skips the handshake.
