#!/usr/bin/env node
'use strict';
/**
 * build1163_v030.cjs — 1163 v0.30: ask 121 answered (Jason, 2026-12-14 "Yes, build 0.30") - every held-part latch unlatches on the
 * gripper opened bit alone, exact rung swaps on the 0.29 stamp:
 *   - L2_S04_SpikePNP HoldingPart{Side}: state 43 branch gone (2 rungs)
 *   - L2_S06..S09_SoftCapGripper HoldingCap: state 31 branch gone (1 rung each)
 *   - L2_S11_MacaroniLoadPNP HoldingPart{Side}: state 31 branch gone (2 rungs)
 * Generators ported to the same form (lib/s4/pnp, lib/s3/solventGripper, lib/s6/gripper, lib/s11/macaroniLoadPnp).
 *   node scripts/build1163_v030.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.30.L5X --version 0.30 --base 0.29
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, programBody, moduleXml, rep1 } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out';
const VERSION = '0.30', SHORT = 'Dec 14', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.29_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.29 stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const once = (s, from, to, what) => { must(s.split(from).length === 2, what + ': expected once, got ' + (s.split(from).length - 1)); return s.replace(from, () => to); };

// program -> [[from, to, what], ...]
const st = (n) => 'XIC(Status.State[' + n + '])';
const swaps = {};
swaps.L2_S04_SpikePNP = ['Upstream', 'Downstream'].map((s) => [
  '[' + st(16) + ' XIC(Work' + s + ') OTL(HoldingPart' + s + ') ,[' + st(43) + ' ,XIC(SpikeGripper' + s + 'Opened) ] OTU(HoldingPart' + s + ') ];',
  '[' + st(16) + ' XIC(Work' + s + ') OTL(HoldingPart' + s + ') ,XIC(SpikeGripper' + s + 'Opened) OTU(HoldingPart' + s + ') ];', 'S04 HoldingPart ' + s]);
swaps.L2_S04_SpikePNP.push(['Holding a spike from the pick until it is released on the tube or the gripper opens (kept through every stop)',
  'Holding a spike from the pick until the gripper opens (kept through every stop)', 'S04 comment']);
for (const n of [6, 7, 8, 9]) swaps['L2_S0' + n + '_SoftCapGripper'] = [[
  '[' + st(16) + ' OTL(HoldingCap) ,[' + st(31) + ' ,XIC(SoftCapGripperOpened) ] OTU(HoldingCap) ];',
  '[' + st(16) + ' OTL(HoldingCap) ,XIC(SoftCapGripperOpened) OTU(HoldingCap) ];', 'S0' + n + ' HoldingCap']];
swaps.L2_S11_MacaroniLoadPNP = ['Upstream', 'Downstream'].map((s) => [
  '[' + st(13) + ' XIC(Work' + s + ') OTL(HoldingPart' + s + ') ,[' + st(31) + ' ,XIC(Gripper' + s + 'Opened) ] OTU(HoldingPart' + s + ') ];',
  '[' + st(13) + ' XIC(Work' + s + ') OTL(HoldingPart' + s + ') ,XIC(Gripper' + s + 'Opened) OTU(HoldingPart' + s + ') ];', 'S11 HoldingPart ' + s]);

const PROGS = Object.keys(swaps);
let total = 0;
for (const prog of PROGS) {
  const stamp = programBody(base, prog) || fail('stamped ' + prog);
  let p = stamp;
  for (const [from, to, what] of swaps[prog]) p = once(p, from, to, what);
  must(rungList(p).length === rungList(stamp).length && H.countOf(p, '<Tag Name=') === H.countOf(stamp, '<Tag Name='), prog + ' rung / tag count unchanged');
  const a = stamp.match(/<Text>\s*<!\[CDATA\[[\s\S]*?\]\]>/g), b = p.match(/<Text>\s*<!\[CDATA\[[\s\S]*?\]\]>/g);
  const changed = a.filter((t, i) => t !== b[i]).length, want = swaps[prog].filter((s) => s[0].startsWith('[')).length;
  must(changed === want, prog + ': ' + want + ' rungs changed, got ' + changed);
  must(!/\[XIC\(Status\.State\[\d+\]\) ,XIC\([A-Za-z]+Opened\) \] OTU\(Holding/.test(p), prog + ': no state left in a held-part unlatch');
  total += changed;
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, prog + '.xml'), p);
  log.push(prog + ': ' + changed + ' rung' + (changed > 1 ? 's' : '') + ' swapped, ' + rungList(p).length + ' rungs / ' + H.countOf(p, '<Tag Name=') + ' tags unchanged');
}
must(total === 8, 'eight rungs in all, got ' + total);
must(!/\[XIC\(Status\.State\[\d+\]\) ,XIC\([A-Za-z]+Opened\) \] OTU\((Holding|CoilStarted)/.test(x), 'project-wide: no held-part latch unlatches on a state');
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!PROGS.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the seven programs changed');
  log.push('untouched: ' + (names.length - PROGS.length) + ' programs, every module and controller tag byte-identical to the 0.29 stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...PROGS.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-20).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources and generators untouched'); process.exit(0); }

// generators: the same form
{
  const g = (f, edits) => { let s = fs.readFileSync(path.join(ROOT, f), 'utf8'); for (const [from, to, what] of edits) s = once(s, from, to, f + ' ' + what); fs.writeFileSync(path.join(ROOT, f), s); };
  g('scripts/lib/s4/pnp.cjs', [
    ["'Holding a spike from the pick until it is released on the tube or the gripper opens (kept through every stop)'", "'Holding a spike from the pick until the gripper opens (kept through every stop)'", 'comment'],
    [",[' + st(43) + ' ,XIC(SpikeGripperUpstreamOpened) ] OTU(HoldingPartUpstream) ];", ",XIC(SpikeGripperUpstreamOpened) OTU(HoldingPartUpstream) ];", 'upstream'],
    [",[' + st(43) + ' ,XIC(SpikeGripperDownstreamOpened) ] OTU(HoldingPartDownstream) ];", ",XIC(SpikeGripperDownstreamOpened) OTU(HoldingPartDownstream) ];", 'downstream']]);
  g('scripts/lib/s3/solventGripper.cjs', [
    ["'Holding a tube from the gripper close until it is released or the gripper opens (kept through every stop)'", "'Holding a tube from the gripper close until the gripper opens (kept through every stop)'", 'comment'],
    [",[' + st(43) + ' ,XIC(TubeGripperUpstreamOpened) ] OTU(HoldingTubeUpstream) ];", ",XIC(TubeGripperUpstreamOpened) OTU(HoldingTubeUpstream) ];", 'upstream'],
    [",[' + st(43) + ' ,XIC(TubeGripperDownstreamOpened) ] OTU(HoldingTubeDownstream) ];", ",XIC(TubeGripperDownstreamOpened) OTU(HoldingTubeDownstream) ];", 'downstream']]);
  g('scripts/lib/s6/gripper.cjs', [
    ["OTL(HoldingCap) ,' + states([34, 106]) + ' OTU(HoldingCap) ];", "OTL(HoldingCap) ,XIC(SoftCapGripperOpened) OTU(HoldingCap) ];", 'cap']]);
  g('scripts/lib/s11/macaroniLoadPnp.cjs', [
    [",[' + st(31) + ' ,XIC(GripperUpstreamOpened) ] OTU(HoldingPartUpstream) ];", ",XIC(GripperUpstreamOpened) OTU(HoldingPartUpstream) ];", 'upstream'],
    [",[' + st(31) + ' ,XIC(GripperDownstreamOpened) ] OTU(HoldingPartDownstream) ];", ",XIC(GripperDownstreamOpened) OTU(HoldingPartDownstream) ];", 'downstream']]);
  console.log('generators ported: lib/s4/pnp, lib/s3/solventGripper, lib/s6/gripper, lib/s11/macaroniLoadPnp');
}

// cover note sources
{
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>Ask 121 (Jason, Dec 14: yes): every held-part latch unlatches on the gripper opened bit alone &ndash; <b>L2_S04_SpikePNP</b> HoldingPart (state 43 branch gone), <b>L2_S06</b>&ndash;<b>S09_SoftCapGripper</b> HoldingCap (31), <b>L2_S11_MacaroniLoadPNP</b> HoldingPart (31); eight rung swaps on the 0.29 stamp, nothing else moved.</td><td>Jason, Dec 14: &ldquo;Yes, build 0.30&rdquo;.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  bk = rep1(bk, 'still unlatch on the state in parallel with the bit &ndash; say if they take the same form.</td><td>Jason</td></tr>',
    'took the same form in 0.30 &ndash; every held-part latch in the project now unlatches on the gripper opened bit alone.</td><td>Jason &ndash; answered: yes (0.30)</td></tr>', 'ask 121');
  fs.writeFileSync(backF, bk);
  let m = fs.readFileSync(metaF, 'utf8');
  m = once(m, 'HoldingPart per side survives every stop and is cleared at 43 or when the gripper opens', 'HoldingPart per side survives every stop and is cleared when the gripper opens (0.30)', 'S04 meta');
  JSON.parse(m);
  fs.writeFileSync(metaF, m);
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | ask 121: held-part latches unlatch on the opened bit alone (S04, S06-S09, S11), eight rung swaps; no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', ask 121 answered, S04 meta, cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.29');
