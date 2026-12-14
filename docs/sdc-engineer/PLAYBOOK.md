# SDC Engineer playbook — how a machine gets its PLC code

Shared brain for every SDC session. Read before any build. Rules here beat habit. Fewest words wins.

## 1. Laws (in order)
1. **Build SDC standard code.** The platform template first, then the CE's examples. Interpret them; never invent a form they lack (Jason, Dan).
2. **Same look and feel on every station.** Size, routines, tag forms, comment style match the closest example. No feature, timer, interlock, bypass constant or HMI setpoint the examples do not have.
3. **One program per state machine.** Two-up chassis: one program per nest side, A left, B right. A shared mechanism = one program.
4. **Readability.** Rung comment = one sentence. Tag description ≤ 30 chars. Nothing about the build in the ladder. Placeholder = `XIC(g_MachineBasic.AlwaysOff)` on a real rung.
5. **Decide like a controls engineer.** Seed values from the spec, defaults from the template, ownership of shared outputs. Record each as an assumption. Ask only what cannot be known: a missing I/O point, a wrong part, a module config no example carries, a standard program that does not exist. Name who answers.
6. **Fewest words.** Documents, comments, chat. Tables and phrases, never paragraphs.
7. **Quote before you conclude.** A finding without the verbatim rung is not a finding.
8. **Ratings move only when code moves.** Never relabel a column and bump a number.
9. **Cost discipline.** Documents: one writer (yourself), zero agents. Code: parallel builders + one lint, ≤ 2 fix rounds. A verifier per finding costs ~$2.50 each — estimate from the finding count. Report actuals.
10. **A CE confirmation is a law**, same as a correction. Write it down the same day.

## 2. Where things live
| What | Where | Shared? |
|---|---|---|
| This playbook, skills, scripts, validator | GitHub `danbelliveau2/state_logic_builder` (clone) | yes — pull |
| CE rules in his words | `X:\Electrical Dept\SDC Engineer\Knowledge\SDC-Engineer-Knowledge.md` → `## Engineer additions` | yes — read at every build start |
| Example programs | `X:\Electrical Dept\SDC Engineer\Examples\` | yes |
| CE session exports | `X:\Electrical Dept\SDC Engineer\Sessions\*.zip` → `node "X:\Electrical Dept\SDC Engineer\Scripts\extractSession.cjs"` | yes |
| Share-runnable scripts | `X:\Electrical Dept\SDC Engineer\Scripts\` (readiness, deviation log, lessons merge, session extract, L5X split, HTML→Word) | yes |
| Deviation grid (live, Excel) | `X:\Electrical Dept\SDC Engineer\Playbook\DEVIATIONS.csv` — one row per deviation, Status Open / Approved / Denied | yes — mastered on the share |
| Job working set | `X:\Electrical Dept\SDC Engineer\Deliveries\<job>\build-inputs\` (plan, contract, build programs, outputs) | yes |
| Templates | `plc-reference/training-material/SDC Standard Templates/` — **three platforms, pick one first**: `ChassisStandard_1UP.L5X` (cam chassis, one nest) · `ChassisStandard_2UP_*.L5X` (cam chassis, two-up, A/B twins) · `SoftwareStandardization.L5X` (indexing dial, V5.3 — Jason's 2026-11-03 export from `C:\Software Standardization 5.3`, Studio 38.03; replaces `SoftwareStandardizationNew.L5X`, now in `_archive`). The template's Studio version never sets a job file's version (Jason, 2026-11-03). Single step is dial-only; `Chassis_CamPos_Check` is chassis-only (Jason, 2026-09-23) | yes |
| Job inputs | `N:\<job>\` (Mechanical, Electrical, Pneumatic, Documents) | yes, local PC only |
| Deliveries | `SDC Engineer Deliveries\<job>_<Machine>.L5X` + `_history\` stamps | per PC; send the file |
| Personal memory | `~/.claude/projects/...` | no — anything reusable goes here instead |

## 3. The nine inputs (standard SDC documents)
1 walkthrough transcript · 2 assembly drawings, ballooned · 3 station description sheet · 4 controls BOM · 5 I/O list · 6 pneumatic drawings · 7 timing diagram · 8 example program per station kind · 9 Ethernet device list.
Not needed: screenshots, a flowchart, a device list (build it from 2, 4, 5, 6). Values not in the documents are seeded and listed as assumptions.

## 4. Walkthrough checklist (five things to say per station — Dan, 2026-09-22)
1 what it does: one sentence, sides and sharing, most-like example or "new" · 2 devices: actuators and sensors with part numbers, which positions sensed; vision tools, pass/fail rule, trigger, result time; servo brand and family, positions, blended or point-to-point; RTD roles · 3 sequence: numbered steps with confirmation and angle or wait; good/bad, one reason each, where the bad part goes · 4 stop, fault, restart, clear-to-index; operator and HMI · 5 numbers and rules: station cycle time, values or "CE sets", customer rules.
Once per machine: cycle time target and index window, counts and side letters, servo brand and family, feeders on/off, safety outputs and STO, HMI writes, template version. Document: `Playbook\SDC_Engineer_Station_Walkthrough_Checklist_v2.docx`.

## 5. Process
1. **Readiness** — `node "X:\Electrical Dept\SDC Engineer\Scripts\buildReadiness.cjs" --job <N:\job> --plan <Deliveries\job\build-inputs\plan> --examples <X Examples> --template <X Templates\...L5X> --station-examples <plan\station-examples.json>` → report: have/missing, per-station example named, verdict BUILD / BUILD ON ASSUMPTIONS / WAIT. Show it. No code before this.
2. **Digest** — read the transcript, drawings, schematic, pneumatic, BOM; write the plan (one JSON per station: devices, steps, part tracking, questions) and a NAMES CONTRACT (programs, parameters others read, device points, angles, side mapping, CE rulings).
3. **Build** — one builder agent per program family, each returning 0 findings from the shape checker; twins A→B by script; assemble; import simulation; whole-file verify script. Deliver one growing L5X under one name; stamp a copy in `_history`.
4. **Review pass** (when the CE will not go rung by rung) — auditors by family, one skeptic per finding, fixers per program. Scope: standards and devices only.
5. **Cover note** — one document, format in §6: revision history, what I was given and the machine first, then the sequence of operation. The head is written by you; the sequence tables are generated (§6b). No agents.
6. **Return** — CE fixes the code, one line why per change, returns the whole file. Diff against the stamp; every change becomes a rule (knowledge file if the CE's, playbook if the process's). Nobody edits the cover note.

## 6. Cover note (one document — Jason, 2026-09-29: the sequence of operation is its second half)
Title · **Revision history** (version, date, what, why) · **What I was given** (nine inputs: have/partial/no, gap) · one line defining Logic · **Machine block** (platform, controller, axes, hardware, modes, deviations with grid ID and status, logic) — always first, in that order · then **Sequence of operation** (§6b): one section per state machine, its header carrying Program · Does · Devices (name – part number – purpose) · Routines · Notes · Form · Deviation (only if any: grid ID, status, who asked) · Logic 1–10 + reasons · Referenced · ▲ Ask, then the state table, then initialization · then **Services** (the programs that are not state machines) · **Asks** (numbered, who answers) · **Referenced** · last line: fix the code, not this sheet. Portrait, a block never splits a page. No numbered Sequence line per station — the state table is the sequence.

## 6b. Sequence of operation (the second half of the cover note — Jason, 2026-09-29)
One table per state machine. Columns: **State · What happens · Goes to · On**. Read out of the L5X — rung comments carry the wording, rung logic carries the conditions; nothing typed by hand except the station headers.
Front matter once, not per station: how to read the columns, the states every station shares (0 1 2 3 99 100–123 124 127), the machine flow. Per station: Program · Does · Devices · Routines · Notes, then the automatic sequence table, then initialization.
Generate: `node scripts/sequenceOfOperation.cjs <file.L5X> --out <out.html> --head <head.html> --meta <headers.json> [--front <html>] [--back <html>] [--foot "<last line>"] [--programs "<regex>"]` → `scripts\html2docx.ps1`. `--head` is §6's first three sections; `--meta` carries every station's header rows (Does · Devices · Notes · Form · Deviation · Logic · Referenced · ▲ Ask); `--front` the machine flow; `--back` Services, Asks and Referenced. All of them live in `build-inputs\out\` so the whole document regenerates from the L5X. The result IS the cover note — `Deliveries\<job>\<job>_<Machine>_CoverNote.docx`. There is no separate sequence document.
It reads the code, so it also finds things: state 67 of 1131 S07 had no success exit, found this way.
**The page count `html2docx.ps1` prints is not reliable** (2026-09-29: reported 17 for an 18-page file). If the number matters, export a PDF and count its pages.

## 7. Chassis-specific rulings (Jason, Sep 2026)
- 2-UP template is the law. A = left, B = right. Escapements: no tracking, no CycleStation.
- MapInputs first. Tracking arrays = count + 1, sized with SIZE. Local modules addressed `Local:<slot>:I`.
- No Single Step / Single Cycle / AutoIdle on chassis stations. R01 = template block.
- Heat: one `HeatControl` program in a 1 s periodic task (setpoints + UPD, one PID rung per loop); station heat logic in MainTask. IY4 read direct, no scaling. v37 compare set: `EQ NE LT GT LE GE LIMIT MEQ CMP`, move is `MOVE`; never `EQU NEQ LES GRT LEQ GEQ LIM MOV` (Jason, 2026-09-21; shapeLint rule legacy-mnemonic).
- Feeders digital on/off. Cameras per S06_IV4Vision. Index permissive = clearance per axis, OR'd. Failure code = station × 10 + reason. Full-text failure messages.

## 7b. Alarm rulings (Jason, 2026-10-19)
- A waiting-for fault goes on every state that waits on a sensor or an axis. None on a timer-only state or on a device with coils and no sensor (a gripper on a delay) - it cannot get stuck. Template S03 / S05 R20 are the form.
- A fault alarm seals in until FaultReset: `[<condition> ,XIC(Alarm[n].Active) XIO(FaultReset) ][OTE(Alarm[n].Active) ,ONS …]`; only a warning (`MOVE(1,Alarm[n].Severity)`) is unsealed; Supervisor comms alarms seal on `q_FaultReset`, a static check (cam-window LIMIT) holds by itself. A pass / fail station counts consecutive failures with the `ConsecFails` UDT (ADD per failure code in the result state, MOVE 0 on a good part, sealed alarm on GT(Count,Setpoint), the active alarm clears the count; Setpoint ships at 3, HMI-adjustable) (Jason, 1163 0.5 returned, 2026-10-30).
- Dial tracking: NestNumIncoming reads the nest on the station physically before this one, `Station[StaNum-1]`; StaNumPre stays the station whose results gate the cycle. No `Work` seal-in memory in a station program - the first working state fires on CycleStationA, the judge and the result alarms run on the state alone, a restart is covered by the Attempt record and initialization failing an unfinished nest (Jason, 1163 v0.12 returned, 2026-11-13).
- A held-part latch (HoldingPart, HoldingTube, HoldingCap, CoilStarted) unlatches on the gripper opened bit ALONE - `[XIC(Status.State[13]) XIC(Work{Side}) OTL(HoldingPart{Side}) ,XIC(Gripper{Side}Opened) OTU(HoldingPart{Side}) ]`; never a state in the unlatch branch, alone or in parallel with the bit (Jason removed the state on S21 HoldingA Dec 8, S03 HoldingTube 0.27, S10 / S14 CoilStarted 0.29). Before delivery grep every `OTU(Holding` / `OTU(CoilStarted` rung for `Status.State[`. Where a state waits on several sensors, one sealed fault per sensor; a warning only where the station waits on an upstream supply (Jason, 1163 v0.18.2, 2026-12-03).
- Single step on a dial job: every R02 transition that waits on the indexer carries the template's bypass `[XIC(q_WaitStationsComplete) XIC(CycleStation) ,XIC(SS) ]XIC(SS_OK)` (the dial idles while a station steps). Every dial station program, followers included (dispenser, gripper slide, feeder, escapement), carries the station-trigger block - SS from AutoIdle / override and SingleStep / SingleCycle, the SingleCycle latch, SS_OK on SingleTrigger{side} or LocalSSONS; the two-rung local form is for the indexers and off-dial (TC_) programs only. Pre-delivery grep: every `q_WaitStationsComplete` in an R02 rung has `,XIC(SS) ]`; every `OTE(SS_OK)` rung outside the indexers / TC_ reads `SingleTrigger` (Jason, 2026-12-14, 1163 0.31).
- A servo axis's "clear of" / "safe for" bit is a ZONE on the actual position, never a list of InPos bits - `XIC(iq_XAxis.AxisHomedStatus)CMP(iq_XAxis.ActualPosition < HMI_XAxis.Parameters.Positions[n] +/- tol)` - clear anywhere in the zone, mid-travel included (Jason, 2026-12-04, 1163 0.20.1).
- A vision result is two positive memories per gripper - Good = Passed AND NOT Failed, Bad = Failed AND NOT Passed - latched at the lift-out with the gripper closed, both unlatched on the gripper opened; place / storage branches test XIC(Good), reject tests XIC(Bad), an undecided part goes nowhere. A gate passed at a move state's entry is not re-checked at the next state; a shared condition is factored once in front of its branch group (Jason, 2026-12-04, 1163 0.20.1).
- Renumbered states take their Status `.STATE[n]` operand comments with them. Auto mode drives a configuration device through `OkAuto<Extend|Retract><Dev>` bits set by the selecting state, the same rung shape as the manual `OkMan*` bits - one permissive rung for both modes, output rungs identical in both, no state bits in them. A derived bit that mixes raw sensors with a program output is the last rung of R01 (Jason, 1163 0.5 returned, 2026-10-30).

## 7c. Servo hardware rulings (Jason, 2026-10-23)
- A motor change in an L5X needs the motor data, not just the catalog number: write the Motion Database name (a VPL stops at -P) and let Jason re-select the motor in Studio so its ratings load; say so in the Asks. VPL-A motors take the 200-240 VAC selection in the drive power configuration.
- Kinetix 5300 (2198-C1004-ERS) AC Input Phasing is byte 2 of ConfigData DINT[35]: 33554432 = Three Phase (template default), 33619968 = Single Phase. A single-phase 240 V drive (L2S01 feed drives, 1163) gets 33619968 in the build; the templates only ship three phase (Jason, 2026-10-30).
- 1756 modules in the local chassis are addressed by slot in parameter connections: `Local:<slot>:I.<member>` / `Local:<slot>:O.<member>` (HSC1 in slot 6 = `Local:6:I.PresentValue[0]`), never `<name>:I` - that form is for Ethernet adapters (Jason, 1163 0.4.5 returned, 2026-10-30). Motion states exit on the instruction done bit (MAM.PC, MAJ.IP), not the axis status bits.

## 7d. State engine (Jason, 2026-10-26)
- Every new delivery carries the current `State_Engine_128Max` (5.2, 2026-12-14; 5.1 verified 2026-11-13): `StateLogicStatus.CurrentStateDuration` is the ms in the current state; each program's `StateDurationHistory` DINT[10], the AOI's fifth argument, holds the ms of the last ten states, index for index with `StateHistory` (index 0 runs live). Source: `plc-reference/standard/aoi/` (the `_v5.0` copies are only the widening image for pre-5.0 files); `MovingAverage.L5X` 1.1 (2026-12-14: sum from the buffer every call, restart on a WindowSize change) rides the same run through `applyMovingAverage.cjs`, which widens every instance tag for its two locals. Run `node scripts/applyStateEngine.cjs <file.L5X>` on every assembled file before the validator; `--check` says whether a file is current.
- Same carrier for the AOIs the dial template owns: `LightControl` (V5.3, 2026-11-03: the horn counter resets when the fault clears, so the three-pulse horn sounds on every fault). An AOI change is never a re-delivery on its own; it rides with the job's next increment (Jason, 2026-10-29).

## 7e. Epson robot form (Jason, 2026-10-29, returned V5.3)
- `S08_EpsonRobotPNP` in V5.3 is the template: command word `UserWord[0]` out / echo in (2 pick, 3 place, 100 safe home), positions from the robot's InsideBox outputs (1 indexer zone, 2 pick, 3 place, 4 safe home; operand comments carry the robot Out number), AOI_Epson_IN / OUT on a generic ETHERNET-MODULE (in 100 / out 150, 32 INT, config 1 size 0).
- Stop = one rung: [NOT SafetyOK, State 1, 22, 127] TON 1 s, StopCmd while timing, StoppingRobot while true. Start = StartCmd on Flash while NOT Paused when [State 103 | q_StartOK AND NOT StoppingRobot] or HMI_Hold.0. Continue, Reset (250 ms after SafetyOK while Error / EStopOn / SafeguardOn, or Error AND FaultReset), Motors On / Off (init 100, HMI_Hold.2 / .3) each one rung. No program-stop bit, no abort alarm, no auto-confirm.
- q_StartOK = AutoMode, NOT Error, NOT EStopOn, NOT SafeguardOn. Inserting an init state shifts the Status.State[] operand comments with it.
- Every position box becomes a derived bit in R01 (AtPick, AtDispenser, AtInsert, AtHome) and the logic reads the bit, never the box; the robot tag operand comments carry the job meaning and the robot I/O number (Box 1 Robot Safe For Index Out 543 … UserOut[0].6 Insert Stop, Over Force In 598) (Jason, 1163 v0.12 returned, 2026-11-13).

## 8. Deviations never stop a build (Dan, 2026-09-21)
- A deviation = anything the engineer asks for that the template, the examples or this playbook lack.
- Say it once: `Deviation from the standard: <what>. Conflicts with: <rule>. Logging it as D0nn. Say go and I build it that way.` Log it: `node "X:\Electrical Dept\SDC Engineer\Scripts\logDeviation.cjs" --job <n> --station <Snn> --what "…" --conflicts "…" --asked-by "<who>"`. Build it on go. Name it in the cover note with its ID and status.
- The grid `Playbook\DEVIATIONS.csv` is the record. Anyone reads it (`logDeviation.cjs --list --job <n>`). Jason Perry and Dan Belliveau both have decision authority and either sets Status to Approved or Denied as time permits, with Decided by and a Note. Nobody deletes a row.
- At build start read the job's rows. Approved = build it, no go needed. Denied = build the standard form and say which ID was denied. Open = ask for go again.

## 9. Teaching it (Jason and Dan write rules; every engineer returns corrections)
- Windows username `jperry` or `dbelliveau`: when the engineer corrects you, confirms something worked, or states how SDC does things: append ONE dated line in their words to `X:\Electrical Dept\SDC Engineer\Lessons\<username>\lessons.md` immediately, tagged `[standard]` (agrees with playbook, knowledge file, template) or `[deviation] … | conflicts with: <rule>`. Own folder per person; never edit Knowledge\ or Examples\ (Jason's).
- Any other username: append the same ONE dated line, naming `<job> v<version>`, to `X:\Electrical Dept\SDC Engineer\Deliveries\<job>\returns.md`. It holds for that job only; read it at every build start for that job. Never write to Lessons\, Knowledge\, Examples\ or Playbook\. In the repo clone add only this job's own build scripts and its JOB block in `shapeLint.cjs`; never edit `meKnowledge.md`, a skill or an existing shared script. Jason promotes a line to a rule (Jason, 2026-11-10).
- Daily: `node scripts/mergeLessons.cjs` — `[standard]` lines → `Playbook\TEAM-LESSONS.md`; `[deviation]` lines → rows in `DEVIATIONS.csv` (Status Open); untagged lines → the Untagged section of TEAM-LESSONS, tagged by hand at the merge. Then `node scripts/syncSharedFolder.cjs`. Rules that hold across jobs move into this playbook by hand.
- Every session reads PLAYBOOK, TEAM-LESSONS, the job's deviation rows, the job's `returns.md` (when present) and Engineer additions first. The paste-in prompt is `Playbook\PROMPT.md`.

## 10. Gates
- A returned file goes through `node scripts/returnIntake.cjs --job <n> --returned <file> --version <new> --base <stamped>`: rung-level diff report, all gates, then it refuses to stamp or deliver until lessons.md names <job> v<new> with today's date. Per-job settings in `Deliveries\<job>\build-inputs\intake.json`; its `lessons` path is the engineer's own lessons.md for `jperry` / `dbelliveau`, and `Deliveries/<job>/returns.md` for everyone else. Edit the playbook in the repo copy `docs/sdc-engineer/PLAYBOOK.md`; `syncSharedFolder.cjs` overwrites the share copy (Jason, 2026-10-30).
In the repo clone (they import the repo's validator): `node scripts/shapeLint.cjs` (per program, 0 findings) · `node scripts/assemble1160.cjs` · `node scripts/validate1160.cjs <out> --baseline <template>` (import sim 0 errors) · `node scripts/parseCheckChanged.cjs` for any script change. `shapeLint.cjs` is general: for a new job edit only its JOB block at the top (id, platform 1UP/2UP/dial, paths, corpus, family budgets, heat schedule) — do not fork a per-job copy. The assemble/validate scripts still take their paths as arguments.
