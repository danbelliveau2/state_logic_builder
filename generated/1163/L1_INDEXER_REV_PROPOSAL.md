# 1163 L1 indexer revision (proposal, 2026-12-18, not built)

Programs: `L1_Tracking`, `L1_S00_IndexerNoSP`, drive `sd21_L1Indexer` / axis `a21_L1Indexer`, plus the HMI and controller tags that size off them. L2 untouched. Base: the v0.34 stamp. Supersedes the 18-nest layout in `L1_TRACKING_PLAN.md` (2026-11-05).

## New facts (Jason, 2026-12-18)
| Fact | Consequence |
|---|---|
| Drive 2198-H008-ERS2 (was H040) | module header + ConfigData take the V5.3 template `sd01_Indexer` form |
| Motor VPL-A0752E-PJ12AA (was VPL-A1003F) | `MotorCatalogNumber` = `VPL-A0752E-P`; Jason re-selects in Studio so the ratings load (playbook 7c) |
| Rotary transmission 50:1, 40 nests per 23 load revs (confirmed) | transmission 50:1 unchanged; `PositionScalingNumerator` 40, `Denominator` 23 (was 4 / 1) |
| Stations: 1 Macaroni Load, 2 Macaroni Insert, 3 Y Site Insert, 4 Vision Inspection, 5 Unload (confirmed) | programs `L1_S01_MacaroniLoad` … `L1_S05_Unload`; `g_L1StationList[1..5]`; unload = station 5 |
| 10 nests (was 18) | unwind 10 nests; `Nest[11]`; every 18/19 goes to 10/11 |
| 5 stations (was 8 positions, 4 programs) | `Station[6]`, `StationCompleteTimes[6]`, `g_L1StationList[6]` |
| A station works ONE nest | one `NestNum` per station, one `p_StationPosition` table: the 1160 `Tracking_Station` shape |
| A nest still carries two parts | per-part A / B members stay (PartLoadedA/B, GoodA/B, AttemptA/B ...); `i_EmptyNestA/B` stay |

## Hardware — `sd21_L1Indexer` / `a21_L1Indexer`
| Attribute | v0.34 | Proposed | Source |
|---|---|---|---|
| Module CatalogNumber / ProductCode | 2198-H040-ERS2 / 5 | 2198-H008-ERS2 / 2 | V5.3 template `sd01_Indexer` |
| ConfigData words [3] [4] | 5, 430572647 | 2, 430572775 | same; word [35] = AC input voltage stays the job's 230 (v0.35.1: the template's 460 was copied and Jason set it back) |
| IP, safety network, SafetyScript, connections | 10.68.167.110, L2 form | unchanged | |
| MotorCatalogNumber | VPL-A1003F-P | VPL-A0752E-P | 7c: name only, Studio loads the data |
| TransmissionRatio In : Out | 50 : 1 | 50 : 1 | |
| PositionScaling Num / Den (nests per load rev) | 4 / 1 | 40 / 23 | |
| ConversionConstant (counts per nest) | 100000 (400000 × 1 / 4) | 230000 (400000 × 23 / 40) | Control Scaling: Studio derives it on import |
| PositionUnwindNumerator / PositionUnwind | 18 / 1800000 | 10 / 2300000 | |
| Motor ratings, inertia, speed and accel limits | VPL-A1003F values | loaded by Jason's re-select in Studio (v0.35.1: 3.46 A, 4800 rpm, 1.61 N-m, H008 peak 6.25 A, limits recomputed) | returned file |

## UDTs (`L1Tracking_*` only)
| UDT | v0.34 | Proposed |
|---|---|---|
| `L1Tracking_Data` | Nest[19], Station[9] | Nest[11], Station[6] |
| `L1Tracking_Part_Assy_Stat` | Station[9] | Station[6]; A / B members unchanged |
| `L1Tracking_Station` | OpStatus, NestNumA, NestNumB, PerformData | OpStatus, **NestNum**, PerformData (= 1160 `Tracking_Station`) |
| `L1Tracking_Nest`, `L1Tracking_Process_Op_Result`, shared `Tracking_*` | | unchanged |

## `L1_Tracking`
| Item | v0.34 | Proposed |
|---|---|---|
| `p_StationPositionA` / `p_StationPositionB`[9] | [0,1,3,0,5,0,0,0,8] / [0,1,2,0,4,0,0,0,8] | one `p_StationPosition`[6] = [0,1,2,3,4,5] (stations on consecutive loop positions, Ask 1) |
| `p_NestQty`, `p_StationQty` | SIZE rung: 18, 8 | SIZE rung unchanged: 10, 5 |
| R01 unload nest numbers | `Station[8].NestNumA` → `FailureNestNumA`, `NestNumB` → `...B` (×2) | `Station[5].NestNum` → `FailureNestNum`, `SuccessNestNum` |
| R01 unload triggers | AlwaysOff ×4 (reject A/B, good A/B) | unchanged, per part |
| R02 NestPerformance ×4 | indexed by the A / B nest numbers | indexed by the one nest number |
| R05 | two loops per station (A nest, B nest) | one loop per station: `MyNestNum := Station[n].NestNum`, judge A then B over stations at or before `p_StationPosition[n]` |
| `ResetTimersA`[19], `ResetTimersB`[9] | | [11], [6] |

## `L1_S00_IndexerNoSP`
| Item | v0.34 | Proposed |
|---|---|---|
| R10 | `NestNumA` and `NestNumB` lines per station, shift test on `Station[1].NestNumA` | one line: `Station[n].NestNum := (NewNestNum - 1 - (p_StationPosition[n] - 1) + p_NestQty) MOD p_NestQty + 1`; shift test on `Station[1].NestNum`; comments say one nest, two parts |
| R03 `StationCompleteTimes` | [9]; rungs 1, 2, 4, 8 on AlwaysOff | [6]; rungs 1–5 on AlwaysOff until each station is built |
| 10→13 permissive `i_EmptyNestA` `i_EmptyNestB`, Alarm[4] / [5] | | unchanged (two parts in the nest at the unload position) |
| `NestsPerIndex` 1, `OnStationTolNests` 0.001 | | unchanged |

## HMI, controller, Supervisor, Alarms
| Item | v0.34 | Proposed |
|---|---|---|
| `HMI_L1NestIndicatorA` / `B`[19] | | [11]; R02 loop self-sizes on `p_NestQty` |
| HMI R03_CleanoutMode | 18 L1 nests × PartLoadedA/B | 10 nests |
| `g_L1StationList`[9] | [0] = "L1S00 Indexer: " | [6]; "L1S01 Macaroni Load: ", "L1S02 Macaroni Insert: ", "L1S03 Y Site Insert: ", "L1S04 Vision Inspection: ", "L1S05 Unload: " |
| Supervisor, Alarms, task | | unchanged |

## Stations (not built; replaces the plan's station table)
| Program | StaNum / StaNumPre | Reads | Writes |
|---|---|---|---|
| `L1_S01_MacaroniLoad`, `L1_S02_MacaroniInsert`, `L1_S03_YSiteInsert`, `L1_S04_VisionInspection` | n / n−1 | `\L1_Tracking.p_Data.Station[n].NestNum` (one `NestNumCurrent`), `OpStatus.xA / xB` per part | `Nest[NestNum].PartStatus.Station[n].AttemptA / SuccessA` and `...B` on the SAME nest (1160 `S05_PortLoad` form). S04 drives camera 1 on `cam01_L1Inspections` (returns.md 2026-12-07: camera 2 is the DLD verify) |
| `L1_S05_Unload` | 5 / 4 | `PartLoadedA/B`, `GoodA/BadA`, `GoodB/BadB` | good / reject triggers per part in `L1_Tracking` R01, `i_EmptyNestA/B` |

Each station build still replaces its AlwaysOff term in L1_S00 R01 (complete / actuators safe / pause) and R03.

## Asks
| # | Question | Default if silent |
|---|---|---|
| 1 | Answered 2026-12-18 (names, order, unload = 5); positions 1–5 consecutive confirmed by Jason the same day (ask 125 closed) | — |
| 2 | Answered 2026-12-18: rotary transmission 50:1, 40 nests per 23 load revs | — |
| 3 | Answered by the v0.35.1 return: motor re-selected in Studio, recomputed limits kept, word 35 = 230 V | — |
| 4 | IP tab device 60 and the heat-load tab counted an H040 at .110; reserved axes a22–a27 keep their numbers | update the tabs, keep the axes |

## Build
One script on the v0.34 stamp (`scripts/build1163_v035.cjs`, the `build1163_v034.cjs` form): UDT dims, tag dims and values, R01 / R02 / R05 / R10 / R03 rewrites, module and axis attributes, HMI loop and cleanout, station list. Guards: no `NestNumA` / `NestNumB` / `p_StationPositionA` / `B` left under L1, every L1 array at 11 / 6, L2 byte-identical. Gates: shapeLint, state engine, import sim, regression. Cover note head / tracking / hardware rows and `L1_TRACKING_PLAN.md` rewritten; D017 note updated. 20–30 minutes once Ask 1 is answered.
