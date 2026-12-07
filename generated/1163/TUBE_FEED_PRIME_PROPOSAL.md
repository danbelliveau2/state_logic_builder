# 1163 Tube Feed: empty-station priming (proposal, 2026-12-07, not built)

Program: `L2_S01_TubeFeedUpstream` (v0.21) only, plus one clear rung in `L2_S01_DereelerUpstream`. Downstream and S02 untouched until told. Do not build until Jon says so.

## Mechanical facts (Jon, 2026-12-07, confirmed)
| Fact | Consequence |
|---|---|
| Two staging positions, A and B, each with a stationary sensor (i_TubeALoaded / i_TubeBLoaded) and its own gripper. The selector puts one gripper on the feed line; the other sits at its staging position | Selector at A: gripper A feeds, gripper B is at staging B and is the only one the operator can load. Selector at B: the mirror |
| A staging sensor sees its staging position only, never the feed line | The feeding tube is known only from TubeInDrive and the micrometer |
| A staging sensor is on only with the inserter extended and a tube at that staging position; retracting the inserter turns it off, gripped tube or not | Sensor A is valid only while selector = B and inserter extended; sensor B only while selector = A and inserter extended. Presence is latched from those readings and held otherwise |
| Latches survive a power cycle | Init trusts them; no need to extend the inserter to look |
| Spool empty: pay out one last tube, cut it, reverse the material out the back end, change over to the other loaded gripper with no operator | Nothing is left at staging; the empty side's gripper comes back open |
| Parked state for an empty station: inserter extended, selector at B, both grippers open | Staging A is visible and loadable; 37 watches A only |

## Today's defects this explains
| Where | Rung today | Effect |
|---|---|---|
| Gripper open rung | `XIO(q_TubeALoaded)` opens the gripper | 43 retracts the inserter, the sensor drops, the loaded standby gripper opens on its tube |
| 46 → 49 | needs the raw sensor with the inserter retracted | Never true; changeover stalls in 46 |
| 4 → 7 | blocked by `ActiveSpoolEmpty` | No last tube after the spool is detected empty |
| Dereeler spool-empty clear | on the raw sensor while the other side is active | Fires only while the inserter happens to be extended |

## R01 bits
| Bit | Rung |
|---|---|
| `StagingAVisible` | `SelectorExtended AND InserterExtended` (B: `SelectorRetracted AND InserterExtended`) |
| `TubeAPresent` (latch) | `OTL`: `StagingAVisible AND i_TubeALoaded`. `OTU`: `StagingAVisible AND NOT i_TubeALoaded`, or state 40 with A active (spool ran out, material reversed). Holds while the inserter is retracted. `q_TubeALoaded` output = the latch |
| `ReleasedA` (latch) | `OTL` in 52 with A active; `OTU` when `TubeAPresent` turns off |
| `LastTubeDone` (latch) | `OTL` in 25 when `ActiveSpoolEmpty`; `OTU` in 46 |
| `DriveEmpty` | `DiameterX < 0.5 AND DiameterY < 0.5` |
| `StationEmpty` | `DriveEmpty AND NOT TubeAPresent AND NOT TubeBPresent` |
| `Initialized` | `CutterRetracted AND servo on AND [ NOT StationEmpty , StationEmpty AND InserterExtended AND SelectorExtended AND TubeAGripperOpened AND TubeBGripperOpened ]` |
| `q_ActiveTubeB` | switched in 46 as today, on the latches; set from the selector when the station is empty (46 with nothing present selects B) |

## Gripper rules in auto (A shown, B mirror)
| Gripper A | Rung |
|---|---|
| Close | `TubeAPresent AND NOT ReleasedA` |
| Open | otherwise |

Closes when a tube is seen at staging A; holds through retract, select and insert; opens in 52 once the tube is in the drive; stays open through the feed and the back-out; comes back to staging open. Manual: HMI_Momentary as today.

## Init block
| State | Does | Leaves on |
|---|---|---|
| 100 | Retract cutter | `CutterRetracted AND servo on`: `NOT StationEmpty` → 124; `StationEmpty AND SelectorExtended` → 109; `StationEmpty AND SelectorRetracted` → 103 |
| 103 new | Retract inserter | `InserterRetracted` → 106 |
| 106 new | Selector to B | `SelectorExtended` → 109 |
| 109 new | Extend inserter; grippers open (nothing present) | `InserterExtended AND both grippers opened` → 124 |
| 124 | Init complete | today |

A tube gripped on either side, or in the drive, is not empty: init ends at 100 → 124 and auto inserts it from 40.

## Auto
| State | Does | Leaves on |
|---|---|---|
| 4 | Wait staging empty | → 7 today, with `NOT ActiveSpoolEmpty` replaced by `NOT (ActiveSpoolEmpty AND LastTubeDone)` (one more tube after the spool is detected empty); `StationEmpty` → 37; `NOT StationEmpty AND (NOT TubeInDrive OR ActiveSpoolEmpty AND LastTubeDone)` → 40 |
| 7 … 25 | Feed, check, cut, complete | today; 25 latches `LastTubeDone` when `ActiveSpoolEmpty` |
| 37 new | Extend inserter at B, wait for tube A (grippers open) | `InserterExtended AND TubeAPresent AND TubeAGripperClosed` → 43 |
| 40 | Reverse the material out the back end; clears the active side's `TubePresent` | today → 43 |
| 43 | Retract inserter; grippers hold | today → 46 |
| 46 | Select the side whose `TubePresent` latch is on; nothing present → selector to B | a side present and selector there → 49; nothing present and `SelectorExtended` → 37 |
| 49 | Extend inserter, gripper closed | `InserterExtended AND TubeInDrive` → 52; `InserterExtended AND NOT TubeInDrive` → 55 |
| 55 | Jog until TubeInDrive, gripper closed | today → 58 |
| 58 | Stop drive | jog stopped → 52 |
| 52 | Open active gripper (from 49 or 58) | `ActiveGripperOpened` → 61 |
| 61 | Prime feed | today → 19 (first cut is the slug, code 11) |

Normal run on A: staging B is visible; a tube loaded there latches `TubeBPresent`, gripper B closes, the changeover runs without the operator.

## Other
| Item | Change |
|---|---|
| Inserter | extend in 37, 49, 109; retract in 43, 103 |
| Selector | to B in 106 and in 46 when nothing is present, as well as today's 46 choice |
| Alarm | 37 shows `Waiting For Operator To Load A Tube` as a warning, no timeout fault; 46 loses its 10 s fault (it leaves for 37 instead) |
| Dereeler `q_SpoolAEmpty` | `OTU` on `\L2_S01_TubeFeedUpstream.q_TubeALoaded` (the latch) turning on, any state; B the mirror |

## Answers (Jon, 2026-12-07)
| # | Answer |
|---|---|
| 1 | L2_S01_TubeFeedUpstream only |
| 2 | Selector to A after loading A |
| 3 | 0.5 mm on the scaled diameters |
| 4 | Jog with the gripper closed until TubeInDrive turns on, then open (supersedes the Oct 30 order 49 extend → open → jog) |
| 5 | A only: the inserter at B blocks that side |
| 6 | Yes, straight through 40..61 |
| 7 | 37 → 43, skip 40 |
| 8 | Yes |
| 9 | Spool empty: one last tube, cut, reverse out the back, automatic changeover |
| 10 | Latches are maintained through a power cycle |
| 11 | One last tube = one more full feed after the spool-empty flag; a feed in progress finishes first and does not count |

## Open
None. Proposal complete; build on Jon's go.
