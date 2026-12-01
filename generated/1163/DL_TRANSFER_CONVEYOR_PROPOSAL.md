# 1163 Transfer Conveyor (1163-DL) + L2S11 (1163-DLC) — program architecture proposal — 2026-12-01 (rev 2, Jason's corrections + screenshots)

Inputs read: `C:\1163 AI Code\AI Inputs\Transfer Conveyor` — Master Electrical 2026-11-30 (BOM I/O assignment, IP tab, DL Layout), Project Binder (breakdown, I/O list DLC / DLD / DLF), VB6 + VB8 layouts and valve orders, four screenshots (DL Overall, DLC ×2, DLD). `1163-DL-000.SLDASM` not readable. Baseline v0.17.1. Nothing built.

## Rulings (Jason, 2026-12-01)
- The DLD pick and place is `DL_UnloadPNP`, not an L1 station. It reads no L1 tracking. An upstream robot loads a standalone vision station; that station's result is the pass / fail for the unload. Vision comes later (x'd out).
- DLC = L2S11 has an Upstream and a Downstream side, each on its own pallet. The horizontal axis has three positions: Pick A, Pick B, Place. A pallet holds two macaroni. Cycle: pick A → load L2 → index → pick B → load L2 → index → pallets shift.

## Pallet flow (DL Overall screenshot)

| Where | What |
|---|---|
| Right end (Jason, 2026-12-01) | empties queue on the top belt behind the Downstream Escapement. Release one → pallet at process position (sensor) → Shift Y extends, carrying it down to the bottom process position → Y retracts → Place Pallet Lift extends → `DL_UnloadPNP` loads two macaroni → lift retracts → Shift X extends, pushing the pallet onto the bottom belt → X retracts after a short delay |
| Bottom belt, right → left | loaded pallets to the Pick Queue Escapement, then the two pick positions (pink arrows under the DLC heads), each with its escapement and lift; the fifth escapement (left pink arrow) is the queue in front of the left-end shift |
| Left end (assumed mirror, no lift) | queue escapement releases one → pallet at upstream process position (sensor) → Shift Y extends, carrying it up to the top seat → Y retracts → Shift X extends onto the top belt → X retracts after the delay; top belt left → right returns it to the right end |

Five escapements: Downstream (right end), Pick Queue, Pick Downstream, Pick Upstream, Upstream Shift Queue (valve 12 — the DL Layout name fits the picture, not "Post Pick").

## Programs — five

| Program | Form | Owns | Tracking |
|---|---|---|---|
| `L2_S11_MacaroniLoadPNP` (DLC) | L2_S10 two heads on a shared X; pneumatic Z, rotary, nest opener, gripper pair per head | a15 / sd15 X (.34), positions PickA / PickB / Place; VB6 valves 9–16; VB6 IN 1 CH4–7, IN 2 CH0–3 | Station[11] per L2 nest side (Upstream = A, Downstream = B); StaNumPre 10 |
| `DL_UnloadPNP` (DLD) | self-actuated (S04 escapement rule: no indexer, no tracking writes); one head, Z, nest unlock, gripper sets A / B | a22 / sd22 X (.40), five positions: 0 Pick (vision station), 1 Reject (bin), 2 StorageA, 3 StorageB, 4 Place (pallet); VB8 valves 2–5; IN 1 CH1, CH2; IN 2 CH1 part in storage fixture | none; vision Passed / Failed bit per macaroni and robot-clear as inputs, unconnected until the vision and robot exist |
| `DL_PalletPlace` | self-actuated | right end: Downstream Escapement, Place Pallet Lift, Downstream Shift X / Y; sensors IN 1 CH0, CH3–7; bottom belt fd (run in auto) | none |
| `DL_PalletPick` | self-actuated | Pick Queue, Pick Downstream / Upstream escapements and lifts; sensors IN 2 CH5–7, IN 3 CH0–2 | none; reads L2 Station[11].OpStatus for lockout |
| `DL_PalletReturn` | self-actuated | left end: Upstream Shift Queue Escapement, Upstream Shift X / Y; sensors IN 2 CH2–4, IN 3 CH3; top belt fd (run in auto); high levels IN 2 CH0 / IN 3 CH4 | none |

Rev 1 had six; the right-end escapement → place → shift is one chain on one pallet, so it is one program.

## Interface (producer-owned publics)

| Producer | Parameter | Read by | Meaning |
|---|---|---|---|
| DL_PalletPick | `p_PalletReadyUpstream` / `p_PalletReadyDownstream` | L2_S11 | pallet at its escapement, lift up, parts in pallet |
| DL_PalletPick | `p_PickSafeForPnp` | L2_S11 | nothing moving at the pick positions (raw sensors) |
| L2_S11 | `p_PnpClearOfPick` | DL_PalletPick | both Z retracted, or X at Place |
| L2_S11 | `p_PalletsEmpty` | DL_PalletPick | both heads have picked B — release the pallets |
| DL_PalletPlace | `p_PalletReadyForPlace`, `p_PlaceSafeForPnp` | DL_UnloadPNP | pallet at place, lift up / nothing moving |
| DL_UnloadPNP | `p_PalletLoaded`, `p_PnpClearOfPlace` | DL_PalletPlace | grippers opened and Z up / Z retracted |
| vision station | `i_VisionPassedA`, `i_VisionFailedA`, `i_VisionPassedB`, `i_VisionFailedB` | DL_UnloadPNP | inspection complete = one bit of each pair on (Jason, 2026-12-01) |
| robot | `i_RobotClearOfVisionStation` | DL_UnloadPNP | interlock before Z lowers at Pick |
| DL_UnloadPNP | `q_ClearOfVisionStation` | robot | Z retracted and X away from Pick — the robot may load again |
| L2_S11 | `q_ActuatorsSafe`, `q_StationComplete`, `q_Pause` | L2_S00 | Z retracted + nest openers retracted (S10 form) |
| all five | `q_AutoMode q_AutoStopped q_StartOK q_AlarmActive q_WarningActive p_CycleTime` | Supervisor, Alarms | template set |

## Sequences (+3 per state, one action per state)

**L2_S11_MacaroniLoadPNP:** 4 wait index complete + CycleStationA / B + pallets ready + X at the pick for this pass (PickA on the first index after a pallet change, PickB on the second) · 7 Z down, working heads (delay) · 10 close grippers (delay), Attempt · 13 Z up (sensors) · 16 rotate (sensors) · 19 X to Place (InPos) · 22 extend nest openers (delay) · 25 Z down (delay) · 28 open grippers (delay), Success · 31 Z up (sensors) · 34 retract nest openers (sensors) · 37 rotate back (sensors) · 40 X to the next pick (PickB after an A pass, PickA after a B pass → PalletsEmpty) · 43 cycle complete → 4. Pass memory `PickPassB` (OTE seal, cleared by PalletsEmpty / 127). A side with no part on the pallet or locked out does not lower, fails 111. Init: grippers hold what they hold · Z up · openers retracted · rotary to pick orientation · X home → PickA · 124 · 127; a held part at init goes to Place, nest fails 112.

**DL_UnloadPNP** (Jason's answers 1, 4, 5, 2026-12-01): the vision station gets two macaroni from the robot and sets Passed or Failed per part; a reject bin sits between the vision station and the storage fixture; the storage fixture holds one good part so a pallet always gets two good parts. Nest unlock retracted at Pick; at Place it extends while X travels, Z lowers, unlock retracts (locks the parts in), grippers open, Z lifts.

Safe for the robot (Jason): the head parked at a known position other than Pick — Reject, StorageA, StorageB or Place — with Z retracted. `q_ClearOfVisionStation` = X InPos at one of those four AND Z retracted, raw. The wait state is at Reject, never at Pick.

4 wait at Reject (X InPos) for inspection complete (PassedA or FailedA, and PassedB or FailedB) + robot clear · 7 X to Pick (InPos) · 10 Z down (delay) · 13 close grippers A and B (delay) · 16 Z up (sensor) → branch on the results.
Both passed: 19 X to Place + nest unlock extend (InPos, delay; waits here for `p_PalletReadyForPlace`) · 22 Z down (delay) · 25 unlock retract (sensor) · 28 open grippers (delay) → PalletLoaded · 31 Z up (sensor), then: inspection complete AND robot clear → 7 straight to Pick; otherwise 34 X to Reject (InPos) · 37 complete → 4 (Jason, 2026-12-01).
Any failed: 40 X to Reject (InPos) · 43 open the failed gripper(s) at height (delay) · both failed → 37. One failed, storage empty → 46 X to Storage{good gripper} + unlock extend (InPos, delay) · 49 Z down (delay) · 52 unlock retract (sensor) · 55 open that gripper (delay) · 58 Z up (sensor), same test as 31: → 7 or 61 X to Reject (InPos) → 37, no place this cycle. One failed, storage holding → 64 X to Storage{empty gripper} + unlock extend (InPos, delay) · 67 Z down (delay) · 70 close that gripper (delay) · 73 Z up (sensor) · 76 unlock retract (sensor) → 19.
StorageA = gripper set A over the storage pocket, StorageB = gripper set B; the storage fixture is locked / unlocked by the same nest unlock as the pallet. Init: grippers hold what they hold · Z up · X home → Reject · unlock retracted · 124 · 127; a held part at init goes to Place if both grippers hold, to Storage if one does and the pocket is empty, else to Reject (S4 restart-by-situation rule). Lockout = HMI toggle → 99, dry run = machine toggle; no station OpStatus.

**DL_PalletPlace:** 4 wait pallet at the Downstream Escapement + Y, X, lift retracted + no pallet at process position · 7 release escapement (retract) · 10 pallet at process position (sensor), escapement extend · 13 Shift Y extend (sensor) · 16 Shift Y retract (sensor) · 19 lift extend (delay) → PalletReadyForPlace · 22 wait PalletLoaded + PNP clear · 25 lift retract (sensor) · 28 Shift X extend (delay) · 31 X dwell (delay) · 34 Shift X retract (sensor) · 37 complete → 4.

**DL_PalletPick:** 4 wait PNP clear, both pick positions empty, near escapement retracted · 7 release the queue (one pallet) · 10 pallet at the far pick escapement (sensor), near escapement extend · 13 release the queue again · 16 pallet at the near pick escapement (sensor) · 19 lifts extend (delay) → PalletReady both · 22 wait PalletsEmpty + PNP clear · 25 lifts retract (sensors) · 28 release both pick escapements · 31 pallets gone (sensors off) · 34 escapements extend, near one retracts for the next fill · 37 complete → 4.

**DL_PalletReturn:** 4 wait pallet at the shift queue + Y, X retracted + no pallet at upstream process position · 7 release queue · 10 pallet at upstream process position (sensor), queue extend · 13 Shift Y extend (sensor) · 16 Shift Y retract (sensor) · 19 Shift X extend (delay) · 22 X dwell (delay) · 25 Shift X retract (sensor) · 28 complete → 4.

Belts: run in auto, stop on the belt's high-level sensor; Dereeler VFD form (leave run / stop on Active). Alarms: TubeFeed form on every sensed device, state form on delay-confirmed grippers and axis moves, waiting-for-pallet and waiting-for-parts are warnings. Manual: HMI_Momentary per pneumatic direction, jog / home / position moves per axis.

## Hardware

| Device | Tag | Form |
|---|---|---|
| L2S11 X | `sd15_L2S11Horizontal` / `a15_L2S11Horizontal`, .34, 2198-C1004-ERS + TLP-A070-040-DJA32A | fills the sd14 → sd16 gap; positions 0 PickA, 1 PickB, 2 Place (CE sets); scaling and phasing as sd14 |
| DL unload X | `sd22_DLHorizontal` / `a22_DLHorizontal`, .40, same drive and motor | sd21 is the L1 indexer; positions 0 Pick, 1 Place |
| Belts | `fd09_DLBottomConveyor` .58 (Infeed?), `fd10_DLTopConveyor` .59 (Outfeed?) — ask 5 | 1146 PF525 form as fd01–fd08, i_ / q_ parameters |
| VB8 | `vb08_MainAssembly` .94, SI unit + 3× DXPC + 16 stations | generic SINT in 4 / out 4 (valve n → bits 2n-2 A, 2n-1 B); sizes to confirm |
| VB6 | existing `vb06_MainAssembly`, in 8 / out 8 | L2S11 coils valves 9–16 → out bytes 5–6; inputs per the Nov 30 BOM |

VB8 inputs: IN 1 — 0 DS pallet at escapement, 1 PNP Z ret, 2 PNP nest opener ret, 3 DS shift X ret, 4 / 5 DS shift Y ext / ret, 6 place lift ret, 7 DS pallet at process position · IN 2 — 0 infeed high level, 1 part in storage fixture, 2 US shift X ret, 3 / 4 US shift Y ext / ret, 5 / 6 pick DS / US lift ret, 7 pick DS pallet at escapement · IN 3 — 0 pick US pallet at escapement, 1 / 2 pick DS / US parts in pallet, 3 US pallet at process position, 4 outfeed high level.

Machine edits: L2_S00 R01 rungs + R03 StationCompleteTimes[11] for L2_S11; `g_L2StationList[11]`; MapInputs / MapOutputs for sd15, sd22, fd09, fd10, vb08; Supervisor EIP nodes + loss alarms (5); Alarms entries; schedule; MotionGroup a15 / a22. No L1 edits.

## Found in the 2026-11-30 BOM (moves shipped code)

| What | Effect |
|---|---|
| L2S10 Nest Hold Down Retracted ×2 at VB6 IN 1 CH2 / CH3; VB6 valves 7 / 8 hold-downs | Jason 2026-12-01: hold-downs were added to S10, VB6 updated accordingly — a later S10 increment, not this one |
| S12 / S13 inputs moved IN 2 CH2–5 → CH4–7 | v0.17.1 connects `Data[1].2–.5` — re-point in this increment |
| L2S11 "Downstream Z Axis Retracted" twice (IN 1 CH5, IN 2 CH3) | IN 2 CH3 = Downstream Nest Opener Retracted? (ask 9) |

## Asks (2026-12-01 rev 2) — each with the assumption I build on unless told otherwise

| # | Question | Assumption |
|---|---|---|
| **DL_UnloadPNP** — answered 2026-12-01 | | |
| 1 | Pick trigger | ANSWERED: the vision station sets Passed or Failed per macaroni when done; robot-clear interlock in, PNP clear-of-station out |
| 2 | Which robot | assumption stands: Oven Handling Robot; the bits are unconnected inputs / a public output until the robot and vision exist |
| 3 | Vision result shape | ANSWERED: four bits, PassedA / FailedA / PassedB / FailedB |
| 4 | A failing part | ANSWERED: reject bin; five X positions Pick, Reject, StorageA, StorageB, Place; the storage fixture holds the good one of a pass / fail pair, picked back up next time so a pallet always gets two good parts |
| 5 | Nest opener | ANSWERED: it unlocks the pallet nests; retracted at Pick; extends while X moves to Place; at Place Z down, unlock retract, grippers open, Z up |
| 6 | Lockout / dry run | assumption stands: HMI lockout toggle → 99 and the machine dry-run toggle only |
| 7 | Positions and delays | positions per answer 4, values CE sets; Z 300 ms, grippers 100 ms, unlock 100 ms; faults 5 s, unlock 1 s |
| 7a | Reject: open at height over the bin, no Z move; both failed drop at the one Reject stop | CONFIRMED |
| 7b | StorageA = gripper A over the storage pocket, StorageB = gripper B; "Part In Storage Fixture" = the pocket is occupied | CONFIRMED, with the correction that the storage fixture needs the nest unlock too |
| 7c | Clear-of-station to the robot = X parked at Reject / StorageA / StorageB / Place AND Z retracted; Pick with Z up is NOT safe; after a place with nothing in the station the head waits at Reject | CONFIRMED (Jason's wording) |
| 7d | The four result bits stay on until the PNP has lifted out; the PNP does not acknowledge them | CONFIRMED |
| 7e | Inspection complete with no pallet ready: pick anyway, wait for the pallet at Place, so the robot is freed | CONFIRMED |
| **DL_PalletPlace** | | |
| 8 | Release condition for the Downstream Escapement | Y, X, lift retracted and no pallet at process position |
| 9 | Confirmations | Y ext / ret by sensors; lift extend by delay, retract by sensor; X extend by delay (no sensor), dwell 500 ms, retract by sensor |
| 10 | Bottom process position has no sensor | the chain trusts its own sequence; a pallet seen at the top seat while the chain is mid-cycle is a fault |
| **DL_PalletPick** | | |
| 11 | Which pick position is reached first on the bottom belt (right → left)? | the far one fills first; whether it is Pick Downstream or Pick Upstream only changes names |
| 12 | Pallet release | on `p_PalletsEmpty` from DLC (both heads picked B) AND both Parts In Pallet beams off; a beam still on = "part left on pallet" fault |
| 13 | Lifts | extend by delay, retract by sensor; stay up through pick A, the index and pick B |
| 14 | Lockout | reads Station[11].OpStatus (StaNum 11); locked out = idle with pallets held |
| **DL_PalletReturn** | | |
| 15 | Left end = mirror of the right end without a lift | yes: queue → sensor → Y ext / ret → X ext, dwell, ret |
| 16 | Belts and high levels | Infeed .58 = bottom belt (feeds the picks), Outfeed .59 = top belt; both run whenever auto; a high level is a warning, nothing stops |
| **L2_S11** | | |
| 17 | What the DLC nest openers open | the pallet clamp at PickA / PickB and the Y site nest at Place, same stroke |
| 18 | Rotary orientation | retracted sensor = pallet (pick) orientation, extended = nest (place) orientation |
| 19 | Where X waits | at the next pick position (PickA after a pallet change, PickB after an A pass); `PickPassB` is an OTL / OTU latch cleared by PalletsEmpty, kept through power and faults |
| 20 | Gate and failures | StaNumPre 10 both heads; a head whose beam sees no part fails 111 and the nest idles; held part at init → Place, 112 |
| 21 | Delays | Z 300 ms, grippers 100 ms, openers 100 ms, rotary sensor-confirmed; faults 5 s, openers 1 s |
| **Hardware** | | |
| 22 | Names and sizes | sd15 / a15 L2S11Horizontal, sd22 / a22 DLHorizontal, fd09_DLInfeedConveyor .58, fd10_DLOutfeedConveyor .59, vb08 in 4 / out 4; phasing as sd14 |
| 23 | VB6 Nov 30 BOM | S12 / S13 inputs re-pointed to IN 2 CH4–7 in this increment; IN 2 CH3 taken as Downstream Nest Opener Retracted; S10 hold-downs are a later S10 increment |

## Build order
1. `L2_S11_MacaroniLoadPNP` + `DL_PalletPick` (interlocked; closes the Station[11] gate S12 / S13 wait on).
2. `DL_UnloadPNP` + `DL_PalletPlace` (asks 1–4).
3. `DL_PalletReturn`.
