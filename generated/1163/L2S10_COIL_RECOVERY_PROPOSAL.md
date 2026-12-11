# 1163 L2S10 Blue Tube Coiler — mid-cycle recovery proposal — 2026-12-11

Inputs: Jason's program-only export `Deliveries\1163\returned\L2_S10_BlueTubeCoiler.L5X` (exported 2026-12-11 09:01, context of `_1163_Haemonetics`), the v0.25 stamp, Jason's message of 2026-12-11. Nothing built; the export is not taken into the stamp yet.

## 1. What the export changes vs v0.25 (review)

| Change | Where | Read |
|---|---|---|
| `Initialized` split into `InitializedA` (empty at pick) and `InitializedB` (tube held at place, R at coil end, coil grippers open) | R01 #21-22 | posture bits for restart |
| 2 → 100 only with the coil grippers closed and (X at place or spikes open); 2 → 115 with the spikes closed and (X at pick or coil grippers open) | R02 #22-23 | init path chosen by posture |
| 115 engage grippers → 118 Z to coil start → 106 close nests → 121 → 28 lock | R02 #24-26, R03 #13-22, R05/R06 #14-15 | tube-held init path |
| 3 + `InitializedB` + CycleRunning → 34 | R02 #13 | finish placing a completed coil |
| `Work{Side}` no longer re-derived from tracking; `CoilStarted{Side}` no longer clears on the gripper opened bit | R03 #5-8 | |
| Z cam: 8-point `StepMethod` tiers (Z −35, −32, −15.5, −7, 0 over X 0, 80, 85, 350, 400, 600, 625, CoilTravel), `OriginalMethod` and `SingleHeight` alternates, `ZCam[15]`; rotary segment linear | R03 #27 | coil geometry work, not touched here |
| `RAxis{Side}Coil` range check (RotaryCoilTravel ± 0.5) | R07/R08 #22 | coil-complete posture |
| X permissive: Z above pick + 1 allowed on jog positive / state 19 | R04 #2 | |
| Timeouts 3000 → 5000; `SlowMode` disables the move timeouts; `TestStationMode` bypasses the indexer wait and the nest openers; `HRTEST.1` / `.11` controller test bits; `HMI_Toggle`, `RotaryLimLow` unused | R20, R02 #4/#11/#26, R01 #28, R04 #13 | bench scaffolding |

What keeps the scaffold from running as exported:

| # | Finding | Rung |
|---|---|---|
| 1 | States 2 and 3 clear `Work{Side}`, so on the held path the gripper rungs (115), the Z move (118) and the MAPC (28) never fire; 28 → 31 passes on `XIO(Work)` and X runs to place uncammed | R03 #5-6, #13-22, #28-29; R02 #12 |
| 2 | 3 needs `InitializedA`, so 3 + `InitializedB` → 34 is unreachable | R02 #2, #13 |
| 3 | 115 → 118 needs X at pick; a held tube with X anywhere else waits in 115 with no alarm | R02 #24 |
| 4 | The held path skips 16 (open nests) and 19 (pretension): 118 lifts Z with the nests closed, and 28 locks with X at pick, not CoilStart, so the cam is offset by the pretension distance | R02 #24-26 |
| 5 | 100 with the tube held at place fires Coil Interrupted and writes Failure 101 on what is the normal release | R03 #9, R20 #31-32 |
| 6 | `InitializedB` wants Z retracted with the tube held at place; at 34 Z is at the coil end height | R01 #22 |
| 7 | No Waiting For alarm covers 115, 118 or 121 | R20 |

## 2. The rule

One rule for every interruption: **X stops, the heads stay on the profile, recovery puts the heads back on the profile for where X stands and resumes the X move.** A held tube is never released by initialization.

| Interruption | Today (v0.25) | Proposed |
|---|---|---|
| Safety stop (state 0) | MAS All on all five axes, STO drops the cams, init releases the tube | Category 0: STO drops at once, nothing is commanded. X and R coast, Z holds on its brake, the cams are gone. Recovery resyncs every working head to the profile for where X came to rest, re-locks, 31 resumes |
| X drive fault | X stops on the drive, cams stay, init releases the tube | cams stay, recovery re-locks nothing, 31 resumes (X MAM to place with the heads following) |
| Z or R fault | X runs on to place with one head wrong | 127: X stops at the HMI decel (MAS Move); the faulted head's cam is lost, the other head follows X down; recovery resyncs the faulted head, re-locks it, 31 resumes |
| Any other fault mid-coil | X runs on to place | 127: X stops at the HMI decel; the heads follow it down on their cams; recovery resumes |
| Operator to manual mid-coil | auto cams stay engaged under manual jog | entering 1 releases any auto cam (MAS Position Cam); the manual Cam On method is the way to jog cammed |

## 3. Design

### 3.1 Tube-held memory
`CoilStarted{Side}`: set at 10, cleared only on `SpikeGripper{Side}Opened` (Jason's S04 rule: HoldingPart clears on the opened bit). Survives 0, 1, 2 and 127. `Work{Side}` holds while `CoilStarted{Side}` (one branch), so the held path, 28 and 31 see the working heads. Finding 1 closes.

### 3.2 Stops
- One rung in R04: `XIC(Status.State[127]) XIC(XAxis_MAM.IP) MAS(iq_XAxis,XAxis_MAS_Fault,Move,Yes,HMI_XAxis.Parameters.Decel[0],Units per sec2,No,0,Units per sec3)`. Any fault, a Z or R axis fault included (they reach 127 through the ServoFaultHandler), stops the X move at the HMI decel. The permissive and the template stop rungs are untouched.
- Safety stop is category 0: STO drops at once and no MAS is commanded. The heads come to rest off profile; the resync covers it.

### 3.3 Situation → re-entry (replaces the AlwaysOff restart rung; evaluated in 2 on cycle start)

| Situation | Test | Go to |
|---|---|---|
| A nothing held | both spikes opened | 100 (existing init, unchanged) |
| D coil finished at place | `CoilStarted`, `XAxisPlace.InPos`, working heads `RAxis{Side}Coil.InPos` | 34: release, 37 Z to place, 40, 43 as normal |
| B tube held, not lifted yet | `CoilStarted`, working heads `ZAxis{Side}Pick.InPos` | 13: the normal 13 → 28 runs again (coil grippers, nests open, pretension from wherever X stopped, lift, nests close, lock) |
| C tube held, lifted, coil not finished | `CoilStarted`, not B, not D | 121 heads to profile → 28 lock → 31 |

Tested in that order. Pick lies inside the coil window (CoilStart = Pick + pretension, the coil runs CoilStart → Place), so Z at pick height is what says "not lifted yet", not X. B replaces the export's 115 / 118 path (findings 3, 4, 6). D replaces 3 + `InitializedB` (finding 2). `InitializedB` and the 115 / 118 states go.

### 3.4 State 121, heads to the profile for where X stands
Profile master `m = LIMIT(0, X − Place, CoilTravel)`. Targets for each working head whose `PositionCamStatus` is off (a head still cammed is on profile and is left alone):

| Axis | Target |
|---|---|
| R | `Home + RotaryCoilTravel × (CoilTravel − m) / CoilTravel` |
| Z, OriginalMethod | `CoilStartHeight − ZCoilTravel × (CoilTravel − m) / CoilTravel` |
| Z, StepMethod | `CoilStartHeight + ZCam segment value at m` (one rung per segment, linear; the cubic blends are ignored, 7 rungs) |

X does not move in 121: with the heads lifted it is already between Place and CoilStart. 121 → 28 when the MAMs are complete, nests retracted (the nest-opener retract rung gets 121 beside 25 and 106) and the heads are inside 1.0 deg (R) and 0.2 mm (Z) of target, as literals in the compares. 28's MAPC locks only heads with `PositionCamStatus` off, at `CamLockPosition = X − Place` (CoilTravel when X is at CoilStart, so the normal cycle is unchanged). 28 → 31 unchanged. 31's X MAM re-triggers on entry.

The manual cam lock keeps CoilTravel as ruled on v0.7.6; only the auto lock takes the computed position.

### 3.5 Tracking
Attempt at 7 and Success at 46 stay. Failure 101 and the Coil Interrupted alarms move from state 100 to "held tube released in manual" (`CoilStarted` and state 1 and the opened bit), the operator abort. Finding 5 closes.

### 3.6 Alarms
Waiting For Heads To Profile Upstream / Downstream (121, 5000 ms) at Alarm[25] / [26]. Finding 7 closes for the states that remain.

### 3.7 Size
About 15 rungs added (situation 4, 121 targets 9 incl. the segment walk, X fault stop 1, alarms 2), 9 rungs changed (Work, CoilStarted, 2 / 13 / 34 transitions, 28 MAPC, nest retract, manual entry release, failure write), tags added: `CamLockPosition`, four target REALs, `XAxis_MAS_Fault`. The 115 / 118 states, `InitializedA/B` and `RAxis{Side}Coil` as an init condition go; `RAxis{Side}Coil` stays for D.

## 4. Asks 111-117, answered by Jason 2026-12-11

| # | Question | Answer |
|---|---|---|
| 111 | Resync by computed MAM (3.4) or lock where the heads stand? | computed (option 1) |
| 112 | Tolerance for "on profile" before re-lock | R 1.0 deg, Z 0.2 mm, hardcoded |
| 113 | Entering manual mid-coil releases the auto cams? | yes |
| 114 | `TestStationMode`, `SlowMode`, `HRTEST` bits | Debug DINT toggles like S01, delivered 0; HRTEST goes |
| 115 | `StepMethod` / `OriginalMethod` / `SingleHeight` selectors | program tags, StepMethod 1 |
| 116 | X command-to-actual step on re-enable after an X drive fault | accept |
| 117 | `InitializedB` goes (D covers it)? | yes |

Also ruled: a fault stops X at the HMI decel, not max decel; a safety stop is category 0 with no MAS commanded.
