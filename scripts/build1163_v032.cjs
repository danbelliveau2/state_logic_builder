#!/usr/bin/env node
'use strict';
/**
 * build1163_v032.cjs — 1163 v0.32: two AOI fixes (Jason, 2026-12-14: "MovingAverage is not calculating the correct value ...
 * In State_Engine_128Max, the state duration and state history arrays are off by 1. Duration[8]=History[9]"), on the 0.31 stamp:
 *   A. State_Engine_128Max 5.1 -> 5.2: StateDurationHistory[i] is the ms of StateHistory[i] - the one write of the finished ms
 *      moves before the shift, index 0 is left at 0 for the state just entered; nothing else in the AOI changes (Jason: "only
 *      the history should have been corrected"). The file keeps its own AOI header; no Dependencies block.
 *   B. MovingAverage 1.0 -> 1.1: the average is summed from the buffer every call; a WindowSize change restarts it. Two new
 *      locals (LastWindowSize, i): the twelve instance tags (both indexers' cycle averages, S04's two and the six InsertRobot
 *      force filters) take ",0,0" in their L5K image. No rung changes anywhere.
 * Both ride the standard carrier: plc-reference/standard/aoi/ + scripts/applyStateEngine.cjs (chains applyMovingAverage.cjs).
 *   node scripts/build1163_v032.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.32.L5X --version 0.32 --base 0.31
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out';
const VERSION = '0.32', SHORT = 'Dec 14', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.31_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.31 stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
const log = [];
const count = (s, sub) => s.split(sub).length - 1;
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');

// ---------- the build: the standard carrier on the stamp ----------
fs.writeFileSync(OUTFILE, base);
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
must(eng.code === 0, 'applyStateEngine failed:\n' + eng.out);
log.push('carrier: ' + eng.out.trim().split('\n')[0]);
let x = fs.readFileSync(OUTFILE, 'utf8');

// ---------- assertions ----------
const aoiOf = (s, name) => (s.match(new RegExp('<AddOnInstructionDefinition [^>]*Name="' + name + '"[^>]*>[\\s\\S]*?</AddOnInstructionDefinition>')) || [''])[0];
const st = (aoi) => [...aoi.matchAll(/<Line Number="\d+">\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/Line>/g)].map((m) => m[1]);
{ // A. State_Engine_128Max 5.2
  const a = aoiOf(x, 'State_Engine_128Max'), a0 = aoiOf(base, 'State_Engine_128Max');
  must(/Revision="5\.2"/.test(a) && /Revision="5\.1"/.test(a0), 'State_Engine_128Max 5.1 -> 5.2');
  const L = st(a), L0 = st(a0);
  must(L.length === L0.length + 3, 'State_Engine ST: three lines added (comment, the moved write, a blank), got ' + (L.length - L0.length));
  must(L.join('\n') === require('./applyDurationHistory.cjs').toLogic52([...L0]).join('\n'), 'State_Engine ST is the 5.1 text with only the alignment edit');
  const fin = L.indexOf('\t//Finish the duration of the state just left; index 0 of both arrays is the state just entered');
  must(fin > 0 && L[fin + 1] === '\tStateDurationHistory[0] := StateDurationTimer.ACC;' && L[fin + 3] === '\t//Shift state history array and store last state in index 0', 'change branch: finished before the shift');
  const shift = L.indexOf('\t\t\tStateDurationHistory[i] := StateDurationHistory[i-1];');
  must(shift > fin && L[shift + 3] === '\tStateDurationHistory[0] := 0;' && L[shift + 4] === '\tlocalStatus.CurrentStateDuration := 0;', 'change branch: index 0 is the new state at 0 ms');
  must(count(a, 'StateDurationHistory[0] := StateDurationTimer.ACC;') === 1 && count(a, 'StateDurationHistory[0] := 0;') === 1, 'index 0 writes');
  // everything but the ST, the Revision / EditedDate attributes and the revision note is byte-identical to the 0.31 AOI
  const OPEN = /<AddOnInstructionDefinition [^>]*>/;
  const norm = (s) => s.replace(OPEN, (o) => o.replace(/ Revision="[^"]*"/, '').replace(/EditedDate="[^"]*"/, '')).replace(/<RevisionNote>[\s\S]*?<\/RevisionNote>/, '').replace(/<STContent>[\s\S]*?<\/STContent>/, '');
  must(norm(a) === norm(a0), 'State_Engine AOI changed beyond the ST, Revision, EditedDate and revision note');
  must(!/<Dependencies>/.test(a) && /Revision="5\.2"/.test(a.match(OPEN)[0]) && /SoftwareRevision="v38\.03"/.test(a.match(OPEN)[0]), 'State_Engine header: own header kept, no Dependencies');
  log.push('State_Engine_128Max 5.2: ' + L.length + ' ST lines (+3: one write moved before the shift, index 0 left at 0), header / parameters / locals / every instance tag byte-identical');
}
{ // B. MovingAverage 1.1
  const a = aoiOf(x, 'MovingAverage'), a0 = aoiOf(base, 'MovingAverage');
  must(/Revision="1\.1"/.test(a) && /Revision="1\.0"/.test(a0), 'MovingAverage 1.0 -> 1.1');
  const L = st(a);
  must(L.includes('IF WindowSize <> LastWindowSize THEN') && L.includes('FOR i := 0 TO Count - 1 DO') && L.includes('Average := Sum / Count;') && !L.includes('Sum := Sum - Buffer[Index];'), 'MovingAverage 1.1 logic');
  must(/LocalTag Name="LastWindowSize" DataType="INT"/.test(a) && /LocalTag Name="i" DataType="DINT"/.test(a), 'MovingAverage locals');
  const tags = (s) => s.match(/<Tag [^>]*DataType="MovingAverage"[^>]*>[\s\S]*?<\/Tag>/g) || [];
  const t = tags(x), t0 = tags(base);
  must(t.length === 12 && t0.length === 12, 'twelve MovingAverage instance tags, got ' + t.length + ' / ' + t0.length);
  t.forEach((tag, k) => must(tag === t0[k].replace(/\]\]\]\]>/, '],0,0]]]>'), 'instance tag widened by ",0,0" only: ' + tag.split('\n')[0]));
  log.push('MovingAverage 1.1: ' + L.length + ' ST lines, two locals, twelve instance tags widened (L1 / L2 indexer A+B, S04 upstream / downstream, six InsertRobot ForceFilter)');
}
const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
const PROGS = [];
{ // every program: every rung identical; only the nine programs holding MovingAverage tags differ, by those tags only
  for (const n of names) {
    const p = programBody(x, n), p0 = programBody(base, n);
    must(rungList(p).map(rungText).join('\n') === rungList(p0).map(rungText).join('\n'), 'rungs changed: ' + n);
    if (p !== p0) { PROGS.push(n); must(p === p0.replace(/(<Tag [^>]*DataType="MovingAverage"[^>]*>[\s\S]*?)\]\]\]\]>/g, '$1],0,0]]]>'), 'program changed beyond its MovingAverage tags: ' + n); }
  }
  must(PROGS.length === 9, 'nine programs carry MovingAverage tags, got ' + PROGS.join(', '));
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/<AddOnInstructionDefinition [^>]*Name="(State_Engine_128Max|MovingAverage)"[^>]*>[\s\S]*?<\/AddOnInstructionDefinition>/g, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the two AOIs and the nine programs changed');
  const loneLF = (s) => (s.match(/(^|[^\r])\n/g) || []).length;
  must(loneLF(x) === loneLF(base), 'line endings: the spliced AOIs must use the file\'s CRLF (lone LF ' + loneLF(x) + ' vs ' + loneLF(base) + ')');
  log.push('untouched: every rung in every program, ' + (names.length - PROGS.length) + ' programs, every module, UDT and controller tag byte-identical to the 0.31 stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.writeFileSync(OUTFILE, x);
for (const n of PROGS) fs.writeFileSync(path.join(PROGDIR, n + '.xml'), programBody(x, n));
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);

// ---------- gates ----------
const chk = run(['scripts/applyStateEngine.cjs', OUTFILE, '--check']);
console.log('- carrier check: ' + (chk.code === 0 ? 'current' : 'BEHIND') + ' - ' + chk.out.trim().split('\n')[0]);
const lintProgs = PROGS.filter((p) => /^(L2_S(01|02|03|04|06|07|08|09|10|11|12|13|14)_|TC_|L1_S00_|L1_Tracking$)/.test(p));
const lint = run(['scripts/shapeLint.cjs', ...lintProgs.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint (' + lintProgs.length + ' programs): ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-30).join('\n')));
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(chk.code === 0 && lint.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources untouched'); process.exit(0); }

// ---------- cover note sources ----------
{
  const headF = OUT + '/1163_CoverNote_head.html', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Two AOI fixes, no rung changed. <b>State_Engine_128Max 5.2</b>: <code>StateDurationHistory[i]</code> is the ms of <code>StateHistory[i]</code> &ndash; the state just left is finished into index 0 before the shift, so both arrays shift together and index 0 is 0 until the new state is left (5.1 wrote the finished ms after the shift, so Duration[k] belonged to History[k+1]); nothing else in the AOI changed. <b>MovingAverage 1.1</b>: the average is summed from the buffer on every call and a WindowSize change restarts it (1.0 kept a running sum and a count that never fell, so a lowered window left stale samples and a too-large divisor in it for good). Two new locals; the twelve instance tags (both indexers&rsquo; 25 / 100 cycle averages, S04&rsquo;s two and the six InsertRobot force filters) widened.</td><td>Jason, Dec 14: &ldquo;MovingAverage is not calculating the correct value &hellip; In State_Engine_128Max, the state duration and state history arrays are off by 1. Duration[8]=History[9].&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | AOI fixes: State_Engine_128Max 5.2 (duration / history aligned), MovingAverage 1.1 (sum from the buffer, restart on window change); no rung changed; no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.31');
