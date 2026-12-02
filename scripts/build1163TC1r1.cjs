#!/usr/bin/env node
'use strict';
/**
 * build1163TC1r1.cjs — 1163 v0.18.1 on Jason's returned v0.18 (the --apply step of returnIntake.cjs, or standalone).
 *
 *   node scripts/build1163TC1r1.cjs [--in <L5X>] [--out <L5X>] [--baseline <L5X>] [--version 0.18.1]
 *
 *   Default --in / --out: the delivery X:\...\Deliveries\1163\1163_Haemonetics.L5X (what returnIntake copies the returned file to).
 *   Jason's 0.18 review + edits (2026-12-02): L2_S11 Initialized / initialization / re-entry in the S04 form, consecutive failures,
 *   p_PartsPicked; TC_PalletPick rebuilt to his escapement rules, beams read after the lifts lower, no early release, the Upstream
 *   Pallet At Process Position input (VB8 IN 3 CH3); the Work rung restored to the three-branch form on S04, S10, S11, S14.
 *   Everything else in his file stays as returned (program order, his HoldingPart and state 43 edits). Then the gates.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, setRungText, programBody, getRoutine, putRungs, tagXml, insertBefore, countOf } = H;
const PNP = require('./lib/s11/macaroniLoadPnp.cjs');
const TCP = require('./lib/tc/palletPick.cjs');

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', M = '1163_Haemonetics';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const VERSION = arg('version', '0.18.1');
const IN = arg('in', D + '/' + M + '.L5X'), OUT = arg('out', IN);
const ISO = new Date().toISOString().slice(0, 10);
const returnedStamp = fs.existsSync(H_) ? fs.readdirSync(H_).filter((f) => /_v0\.18_returned_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort().pop() : null;
const BASELINE = arg('baseline', returnedStamp ? H_ + '/' + returnedStamp : D + '/returned/_' + M + '.L5X');
const V53 = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const log = [];
const base = fs.readFileSync(IN, 'utf8');
let x = base;
const v = fs.readFileSync(V53, 'utf8');
const S01 = programBody(x, 'L2_S01_TubeFeedUpstream') || fail('L2_S01_TubeFeedUpstream');
const S04 = programBody(x, 'L2_S04_SpikePNP') || fail('L2_S04_SpikePNP');
const TRK = programBody(x, 'L2_Tracking') || fail('L2_Tracking');
const S05 = programBody(v, 'S05_ServoPNP') || fail('V5.3 S05_ServoPNP');
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };
const editRoutine = (prog, rn, fn) => { let b = programBody(x, prog) || fail('no program ' + prog); b = putRungs(b, rn, fn(rungList(getRoutine(b, rn) || fail('no routine ' + prog + '/' + rn)))); replaceProgram(prog, b); };

const STA = 11, STAPRE = 10, PREFIX = 'L2S11 Macaroni Load: ';
const VB8 = 'vb08_MainAssembly', T_ = '\\' + TCP.PROG + '.', P_ = '\\' + PNP.PROG + '.';
must(tagXml(S04, 'ConsecFails'), 'S04 ConsecFails tag (the form)');

// ═══ 1. the two programs, rebuilt in place ═══════════════════════════════════
const progs = [[PNP.PROG, PNP.build({ S01, S04, S05, TRK, PREFIX, STA, STAPRE })], [TCP.PROG, TCP.build({ S01, PREFIX, STA })]];
fs.mkdirSync(PROGDIR, { recursive: true });
const order = (xml) => [...xml.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
const orderBefore = order(x);
for (const [name, xml] of progs) {
  must(programBody(x, name), 'program present in the returned file: ' + name);
  must(!/\bDL_|Spike|Soft ?Cap|Funnel|Escapement Blade/.test(xml), name + ' carries no other station words');
  replaceProgram(name, xml);
  fs.writeFileSync(path.join(PROGDIR, name + '.xml'), xml);
  log.push('program ' + name + ': ' + rungList(xml).length + ' rungs, ' + (xml.match(/<Tag Name=/g) || []).length + ' tags, ' + (xml.match(/OT[LU]\(/g) || []).length + ' latches');
}
must(order(x).join() === orderBefore.join(), 'program order as returned');
{
  const p = progs[0][1], t = progs[1][1];
  must(!/Status\.State\[11[2-9]\]|Status\.State\[12[0-3]\]/.test(p), 'L2S11: no state 112-121 left');
  must(countOf(p, 'OTE(Initialized);') === 1 && p.includes('[XIO(Holding) XIC(ZAxisUpstreamRetracted)XIC(ZAxisDownstreamRetracted) XIC(RotaryUpstreamRetracted)') && p.includes(',XIC(Holding) [XIO(HoldingPartUpstream) ,XIC(GripperUpstreamClosed) ] [XIO(HoldingPartDownstream) ,XIC(GripperDownstreamClosed) ] ]OTE(Initialized);'), 'L2S11 Initialized in the S04 form');
  must(p.includes('XIC(Status.State[2])XIO(Initialized)XIC(CycleRunning)XIC(SS_OK)MOVE(100,Control.StateReg);') && p.includes('XIC(Status.State[109])XIC(XAxis_MAM.PC)XIC(XAxisPickA.InPos)MOVE(124,Control.StateReg);'), 'L2S11 initialization ends at Pick A');
  must(countOf(p, 'XIC(Status.State[4]) XIC(Holding) ') === 6, 'L2S11 six re-entry branches (16 19 22 25 28 31)');
  must(countOf(p, 'ADD(ConsecFails.Count,1,ConsecFails.Count)') === 2 && countOf(p, 'MOVE(0,ConsecFails.Count)') === 3 && p.includes('GT(ConsecFails.Count,ConsecFails.Setpoint)'), 'L2S11 consecutive failures (S04 form)');
  must(countOf(p, 'OTE(Work') === 2 && countOf(p, '.PartStatus.Station[StaNum].Attempt) XIO(') === 2, 'L2S11 Work rungs three-branch');
  must(p.includes('OTL(p_PartsPicked)') && t.includes('XIC(' + P_ + 'p_PartsPicked)OTE(PartsPicked);'), 'p_PartsPicked handshake');
  must(countOf(t, 'MOVE(' + STA + ',StaNum)') === 1 && !/p_Data\.Nest\[|q_StationComplete|CycleStation|OTL\(\\L2_Tracking/.test(t), 'TC_PalletPick: StaNum 11, no tracking writes');
  must(t.includes('XIO(PalletAtProcessPositionUpstream)XIC(SS_OK)MOVE(28,Control.StateReg);') && t.includes('XIC(Status.State[19])XIC(PartsPicked)XIC(PnpClear)XIC(SS_OK)MOVE(22,Control.StateReg);'), 'TC: beams after lowering, lower on PartsPicked');
  must(!/PalletEmptied/.test(t) && !/XIC\(PalletAtPickUpstream\)XIC\(PalletAtPickDownstream\)XIC\(PickLiftUpstreamExtended\)/.test(t), 'TC: no early release, no pallet sensors in the raised logic');
}

// ═══ 2. Work rung: the three-branch form on S04 / S10 / S14 (S11 is built with it) ═════
const CC_OF = { L2_S04_SpikePNP: 64, L2_S10_BlueTubeCoiler: 55, L2_S14_ClearTubeCoiler: 55 };
for (const [prog, cc] of Object.entries(CC_OF)) {
  const body = programBody(x, prog) || fail(prog);
  must(body.includes("<![CDATA[Cycle Complete]]>") && new RegExp('Operand="\\.STATE\\[' + cc + '\\]">\\s*<!\\[CDATA\\[Cycle Complete\\]\\]').test(body), prog + ' cycle complete = ' + cc);
  let n = 0;
  editRoutine(prog, 'R03_StateLogic', (r) => r.map((rg) => {
    const t = rungText(rg);
    const m = /^\[(.*) ,(XIC\(Work(Upstream|Downstream)\) XIO\(Status\.State\[1\]\) XIO\(Status\.State\[2\]\) XIO\(Status\.State\[3\]\) XIO\(Status\.State\[(\d+)\]\)(?: XIO\(Status\.State\[127\]\))?) \]OTE\(Work(Upstream|Downstream)\);$/.exec(t);
    if (!m) return rg;
    const s = m[3];
    must(+m[4] === cc && m[5] === s && !t.includes('.Attempt)'), prog + ' Work' + s + ' as returned (two branches, cycle complete ' + cc + ')');
    const nest = '\\L2_Tracking.p_Data.Nest[NestNumCurrent' + s + '].PartStatus.Station[StaNum].';
    must(body.includes(nest + 'Success)'), prog + ' tracks ' + nest);
    const seal = m[2].includes('XIO(Status.State[127])') ? m[2] : m[2] + ' XIO(Status.State[127])';
    n++;
    return setRungText(rg, '[' + m[1] + ' ,' + seal + ' ,XIC(' + nest + 'Attempt) XIO(' + nest + 'Success) XIO(' + nest + 'Failure) XIO(' + nest + 'Lockout) XIO(Status.State[' + cc + ']) ]OTE(Work' + s + ');');
  }));
  must(n === 2, prog + ': two Work rungs restored');
  log.push(prog + ': Work rungs three-branch (attempt without a result counts), sealed off 1 / 2 / 3 / ' + cc + ' / 127');
}

// ═══ 3. parameter connection: Upstream Pallet At Process Position (VB8 IN 3 CH3, BOM Nov 30) ═══
{
  const pcs = [[VB8 + '_IN.Data[3].3', T_ + 'i_PalletAtProcessPositionUpstream']];
  for (const [a, b] of pcs.flat().map((e) => [e])) for (const e of a) must(!x.includes('EndPoint1="' + e + '"') && !x.includes('EndPoint2="' + e + '"'), 'endpoint already connected: ' + e);
  must(countOf(x, '<Tag Name="' + VB8 + '_IN"') === 1 && /Dimensions="4"/.test(tagXml(x, VB8 + '_IN')), VB8 + '_IN is 4 bytes');
  x = insertBefore(x, '</ParameterConnections>', pcs.map(([a, b]) => '<ParameterConnection EndPoint1="' + a + '" EndPoint2="' + b + '"/>').join('\n') + '\n', '</ParameterConnections>');
  const SOFT = new Set(['q_ActuatorsSafe', 'q_StationComplete', 'q_Pause', 'q_AlarmActive', 'q_WarningActive', 'q_AutoMode', 'q_AutoStopped', 'q_StartOK']);
  for (const [p] of progs) for (const m of (programBody(x, p).match(/<Tag Name="(i_|q_)[^"]+"[^>]*Usage="(Input|Output)"/g) || [])) {
    const n = /Name="([^"]+)"/.exec(m)[1];
    if (!SOFT.has(n)) must(x.includes('EndPoint2="\\' + p + '.' + n + '"') || x.includes('EndPoint1="\\' + p + '.' + n + '"'), 'parameter connected: ' + p + '.' + n);
  }
  for (const m of x.matchAll(/EndPoint[12]="\\(L2_S11_MacaroniLoadPNP|TC_PalletPick)\.([^"]+)"/g)) must(tagXml(programBody(x, m[1]), m[2].split('.')[0]), 'connection target exists: ' + m[1] + '.' + m[2]);
  log.push('parameter connections: + VB8 IN 3.3 -> TC_PalletPick.i_PalletAtProcessPositionUpstream; every i_ / q_ of both programs connected');
}

// ═══ 4. proof: everything else as returned ═══════════════════════════════════
{
  const EDITED = new Set([PNP.PROG, TCP.PROG, ...Object.keys(CC_OF)]);
  for (const n of orderBefore) if (!EDITED.has(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of Object.keys(CC_OF)) {
    const a = rungList(programBody(base, n)), b = rungList(programBody(x, n));
    must(a.length === b.length, n + ' rung count');
    const diff = a.map((rg, i) => [rungText(rg), rungText(b[i])]).filter(([p, q]) => p !== q);
    must(diff.length === 2 && diff.every(([p]) => /OTE\(Work(Upstream|Downstream)\);$/.test(p)), n + ': only the two Work rungs changed');
    must(programBody(base, n).replace(/<Routine Name="R03_StateLogic"[\s\S]*?<\/Routine>/, '') === programBody(x, n).replace(/<Routine Name="R03_StateLogic"[\s\S]*?<\/Routine>/, ''), n + ': tags and other routines as returned');
  }
  must(countOf(x, '<ParameterConnection ') === countOf(base, '<ParameterConnection ') + 1, 'parameter connection count');
  must(/<DataTypes>[\s\S]*<DataType Name="ConsecFails"/.test(x), 'ConsecFails UDT in the controller');
  log.push('untouched: ' + (orderBefore.length - EDITED.size) + ' programs byte-identical to the returned file; S04 / S10 / S14 differ in the two Work rungs only; modules, tags, tasks as returned');
}

// ═══ 5. write + gates ════════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const GEN = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(GEN, x);
console.log('wrote ' + GEN + ' (' + x.length + ' chars) from ' + IN);
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...progs.map(([n]) => path.join(PROGDIR, n + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS') + '\n' + lint.out.trim().split('\n').slice(-30).map((l) => '    ' + l).join('\n'));
const eng = run(['scripts/applyStateEngine.cjs', GEN, '--out', GEN]);
console.log('- state engine + template AOIs: ' + eng.out.trim().split('\n').slice(-2).join(' | '));
must(eng.code === 0, 'applyStateEngine');
const vres = run(['scripts/validate1160.cjs', GEN, '--baseline', BASELINE, '--json', GEN.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation (baseline ' + path.basename(BASELINE) + '): ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict) || process.argv.includes('--verbose')) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW|warn|device-audit/i.test(l)).slice(0, 80).join('\n'));
const g = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (g.code === 0 ? 'pass' : 'FAIL') + ' - ' + g.out.trim().split('\n').pop());
must(lint.code === 0 && /PASS/.test(verdict) && g.code === 0, 'a gate failed; ' + OUT + ' not written');
fs.copyFileSync(GEN, OUT);
fs.copyFileSync(GEN.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('applied to ' + OUT + ' (v' + VERSION + ', ' + ISO + ')');
