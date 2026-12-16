#!/usr/bin/env node
'use strict';
/**
 * build1163_v034.cjs — 1163 v0.34: Jason's L2_S01_TubeFeedUpstream R01_Inputs rung 42 (2026-12-16, whole-project export) on every sibling.
 *   The SingleCycle unlatch rung loses its leading XIC(SingleCycle). Gated, the ONS on the Status.State[4] branch saw its rising edge the
 *   scan the latch was set (the station idles in 4 when the trigger comes), so SingleCycle cleared before the cycle ran and a single cycle
 *   was a single step. Ungated, ONS.15 follows State[4] itself: the latch set in 4 survives and clears when the station comes back to 4,
 *   when auto idle and the local override both drop, when the HMI mode is deselected, or when an alarm is active.
 *   Base: the returned whole-project export (it already carries the fix on L2_S01_TubeFeedUpstream). 33 siblings edited, one rung each.
 * Guard: 34 ungated unlatch rungs after, 0 gated; every other rung, tag, module and controller tag byte-identical to the returned file.
 * Generators ported to the same form: lib/s4/common.cjs, build1163S10.cjs.
 *   node scripts/build1163_v034.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.34.L5X --version 0.34 --base 0.33
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', B = D + '/build-inputs', OUT = B + '/out', RET = D + '/returned';
const VERSION = '0.34', SHORT = 'Dec 16', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = RET + '/_1163_Haemonetics.L5X';
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const count = (s, sub) => s.split(sub).length - 1;
const once = (s, from, to, what) => { must(count(s, from) === 1, what + ': expected once, got ' + count(s, from)); return s.replace(from, () => to); };

const GATED = /^XIC\(SingleCycle\)\[XIO\(AutoIdle\) XIO\(HMI_LocalManualOverride\) ,(XIO\(\\L2_Tracking\.p_Data\.Station\[StaNum\]\.OpStatus\.SingleCycle[AB]\) ?)+,XIC\(q_AlarmActive\) ,XIC\(Status\.State\[4\]\) ONS\(ONS\.15\) \]OTU\(SingleCycle\);$/;
const UNGATED = /^\[XIO\(AutoIdle\) XIO\(HMI_LocalManualOverride\) ,(XIO\(\\L2_Tracking\.p_Data\.Station\[StaNum\]\.OpStatus\.SingleCycle[AB]\) ?)+,XIC\(q_AlarmActive\) ,XIC\(Status\.State\[4\]\) ONS\(ONS\.15\) \]OTU\(SingleCycle\);$/;
const setText = (r, t) => r.replace(/(<Text>\r?\n<!\[CDATA\[)[\s\S]*?(\]\]>\r?\n<\/Text>)/, (m, p, q) => p + t + q);

// ---------- build ----------
const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
const edited = [], already = [];
for (const prog of names) {
  const src = programBody(base, prog) || fail('program ' + prog);
  const rungs = rungList(src).filter((r) => /OTU\(SingleCycle\)/.test(rungText(r)));
  if (!rungs.length) continue;
  must(rungs.length === 1, prog + ': one unlatch rung, got ' + rungs.length);
  must(/^L2_S\d\d_/.test(prog), prog + ': an unlatch rung outside the L2 station programs');
  const t = rungText(rungs[0]);
  if (UNGATED.test(t)) { already.push(prog); continue; }
  must(GATED.test(t), prog + ': unlatch rung is neither form: ' + t);
  const fixed = setText(rungs[0], t.replace(/^XIC\(SingleCycle\)/, ''));
  must(UNGATED.test(rungText(fixed)), prog + ': fixed rung is the ungated form');
  const p = once(src, rungs[0], fixed, prog + ' unlatch rung');
  must(rungList(p).length === rungList(src).length, prog + ': rung count unchanged');
  must(H.countOf(p, '<Tag Name=') === H.countOf(src, '<Tag Name='), prog + ': tag count unchanged');
  x = once(x, src, p, prog + ' program body');
  fs.mkdirSync(PROGDIR, { recursive: true }); fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p); // shape lint reads the program files
  edited.push(prog);
}
must(already.length === 1 && already[0] === 'L2_S01_TubeFeedUpstream', 'only L2_S01_TubeFeedUpstream already ungated: ' + already.join(','));
must(edited.length === 33, '33 siblings edited, got ' + edited.length + ': ' + edited.join(','));
log.push('33 siblings edited, one rung each: ' + edited.join(', '));
log.push('L2_S01_TubeFeedUpstream kept as returned (rung 42 already ungated)');

// ---------- guards ----------
{
  must(count(x, 'XIC(SingleCycle)[XIO(AutoIdle)') === 0, 'project-wide: no gated unlatch rung left');
  const after = [];
  for (const n of names) for (const r of rungList(programBody(x, n))) if (/OTU\(SingleCycle\)/.test(rungText(r))) after.push([n, rungText(r)]);
  must(after.length === 34 && after.every(([, t]) => UNGATED.test(t)), '34 ungated unlatch rungs after, got ' + after.length);
  for (const n of names) if (!edited.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of edited) { // one rung text differs, nothing else
    const a = rungList(programBody(base, n)), b = rungList(programBody(x, n));
    must(a.length === b.length && a.filter((r, i) => r !== b[i]).length === 1, n + ': exactly one rung differs');
    const ta = programBody(base, n).replace(/<Routine\b[^>]*\bName="R01_Inputs"[\s\S]*?<\/Routine>/, ''), tb = programBody(x, n).replace(/<Routine\b[^>]*\bName="R01_Inputs"[\s\S]*?<\/Routine>/, '');
    must(ta === tb, n + ': only R01_Inputs changed');
  }
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the 33 programs changed');
  log.push('untouched: ' + (names.length - edited.length) + ' programs, every module and controller tag byte-identical to the returned file');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.mkdirSync(path.dirname(OUTFILE), { recursive: true });
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);

// ---------- gates ----------
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...edited.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-25).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const STAMP = (() => { const c = fs.readdirSync(D + '/_history').filter((f) => /^1163_Haemonetics_v0\.33_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? D + '/_history/' + c[c.length - 1] : fail('no v0.33 stamp'); })();
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', STAMP, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources and generators untouched'); process.exit(0); }

// ---------- generators: the same form ----------
{
  const g = (f, from, to) => { const fp = path.join(ROOT, f); let s = fs.readFileSync(fp, 'utf8'); if (!count(s, from) && s.includes(to)) return; s = once(s, from, to, f); fs.writeFileSync(fp, s); };
  g('scripts/lib/s4/common.cjs', "r.push(['', 'XIC(SingleCycle)[XIO(AutoIdle) XIO(HMI_LocalManualOverride) ,'", "r.push(['', '[XIO(AutoIdle) XIO(HMI_LocalManualOverride) ,'");
  g('scripts/build1163S10.cjs', "['', 'XIC(SingleCycle)[XIO(AutoIdle) XIO(HMI_LocalManualOverride) ,XIO(' + OP + 'SingleCycleA) XIO(' + OP + 'SingleCycleB) ,XIC(q_AlarmActive) ,XIC(Status.State[4]) ONS(ONS.15) ]OTU(SingleCycle);']", "['', '[XIO(AutoIdle) XIO(HMI_LocalManualOverride) ,XIO(' + OP + 'SingleCycleA) XIO(' + OP + 'SingleCycleB) ,XIC(q_AlarmActive) ,XIC(Status.State[4]) ONS(ONS.15) ]OTU(SingleCycle);']");
  for (const f of ['scripts/lib/s4/common.cjs', 'scripts/build1163S10.cjs']) must(!/XIC\(SingleCycle\)\[XIO\(AutoIdle\)/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f + ': gated form gone');
  console.log('generators ported: lib/s4/common.cjs, build1163S10.cjs');
}

// ---------- cover note sources ----------
{
  const headF = OUT + '/1163_CoverNote_head.html';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<td>' + VERSION + '</td>')) {
    h = once(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Jason&rsquo;s L2_S01_TubeFeedUpstream rung 42 (Dec 16) on every sibling: the SingleCycle unlatch rung is no longer gated by <code>XIC(SingleCycle)</code>. Gated, the one-shot on the State 4 branch fired the scan the latch was set, so a single cycle ran as a single step; ungated, the latch set in State 4 holds through the cycle and clears when the station returns to 4. 33 programs, one rung each; L2_S01_TubeFeedUpstream as returned.</td><td>Jason, Dec 16: &ldquo;I found an issue with the Single Step logic.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | Jason\'s rung 42 (SingleCycle unlatch ungated) rolled to 33 siblings, one rung each; no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.33');
