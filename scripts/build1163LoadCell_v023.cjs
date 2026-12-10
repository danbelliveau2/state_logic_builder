'use strict';
// build1163LoadCell_v023 — 1163 v0.23: load cell force sign flipped and the scaling hardcoded (Jason, 2026-12-10).
// Base: the v0.22 stamp. Eight load cells: L2_S04_SpikePNP (Upstream / Downstream), L2_S06-S09_InsertRobot, L2_S12 / S13_InsertRobot.
//   node scripts/build1163LoadCell_v023.cjs [--dry] [--version 0.23] [--verbose]
//
// What changes, by rung, on the stamped programs (no regeneration):
//   R01  CPT(Force,(LoadCellCounts-HMI_ForceZeroCounts)*HMI_ForceLbPerCount)  ->  CPT(Force,(2048-LoadCellCounts)*0.00244)
//        a push on the cell (12 mA toward 4 mA, counts falling) now reads positive; the rung comment carries the scaling.
//   tags HMI_ForceZeroCounts{,Upstream,Downstream} and HMI_ForceLbPerCount removed from the seven programs. Nothing else moves.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, cdataOf, rungList, rungText, newRung, programBody, getRoutine, putRungs, tagXml, countOf } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const M = '1163_Haemonetics', JOB = '1163', SHORT = 'Dec 10';
const VERSION = (() => { const i = process.argv.indexOf('--version'); return i >= 0 ? process.argv[i + 1] : '0.23'; })();
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.22_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.22 stamp'); })();

// the scaling, in the ladder and nowhere else (Jason, 2026-12-10): 12 mA = 2048 counts = 0 lb; a push drives the IN-UVI toward 4 mA (0 counts) = 5 lb
const ZERO = 2048, LB_PER_COUNT = '0.00244';
const FORCE_COMMENT = 'Force lb: a push drives 12 mA toward 4 mA, 2048 counts = 0 lb, 0.00244 lb per count (5 lb at 4 mA)';
const cptOld = (force, counts, zero) => 'CPT(' + force + ',(' + counts + '-' + zero + ')*HMI_ForceLbPerCount);';
const cptNew = (force, counts) => 'CPT(' + force + ',(' + ZERO + '-' + counts + ')*' + LB_PER_COUNT + ');';

// program -> [[Force tag, Counts tag, zero tag], ...] + the tags to drop
const CELLS = {
  L2_S04_SpikePNP: { cells: [['ForceUpstream', 'LoadCellUpstreamCounts', 'HMI_ForceZeroCountsUpstream'], ['ForceDownstream', 'LoadCellDownstreamCounts', 'HMI_ForceZeroCountsDownstream']], drop: ['HMI_ForceZeroCountsUpstream', 'HMI_ForceZeroCountsDownstream', 'HMI_ForceLbPerCount'] },
};
for (const n of ['L2_S06_InsertRobot', 'L2_S07_InsertRobot', 'L2_S08_InsertRobot', 'L2_S09_InsertRobot', 'L2_S12_InsertRobot', 'L2_S13_InsertRobot'])
  CELLS[n] = { cells: [['Force', 'LoadCellCounts', 'HMI_ForceZeroCounts']], drop: ['HMI_ForceZeroCounts', 'HMI_ForceLbPerCount'] };
const PROGS = Object.keys(CELLS);
const log = [];

const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const findOne = (rungs, text, what) => { const i = rungs.findIndex((r) => rungText(r) === text); must(i >= 0 && rungs.findIndex((r, j) => j > i && rungText(r) === text) < 0, 'rung once: ' + what); return i; };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };
// the stamp is CRLF: drop the block and the one line ending after it
const dropTag = (body, name) => {
  const t = tagXml(body, name) || fail('tag not found: ' + name);
  must(countOf(body, '<Tag Name="' + name + '"') === 1, 'tag once: ' + name);
  const i = body.indexOf(t); let j = i + t.length;
  if (body.startsWith('\r\n', j)) j += 2; else if (body[j] === '\n') j += 1;
  return body.slice(0, i) + body.slice(j);
};

// ═══ 0. the base is what we think it is ═════════════════════════════════════
must(countOf(base, 'HMI_ForceLbPerCount') === 15 && countOf(base, 'HMI_ForceZeroCounts') === 16, 'the 0.22 stamp carries the HMI scaling tags as counted (7 + 8, 6 x 2 + 2 x 2)');
for (const p of PROGS) {
  const b = programBody(base, p) || fail('no program ' + p);
  for (const [f, c, z] of CELLS[p].cells) must(countOf(b, cptOld(f, c, z)) === 1 && countOf(b, 'GE(ForceFilter') + countOf(b, 'GT(ForceFilter') >= 2, p + ': ' + f + ' CPT once, compared against positive setpoints');
  for (const t of CELLS[p].drop) must(countOf(b, t) === (t === 'HMI_ForceLbPerCount' ? 1 + CELLS[p].cells.length : 2), p + ': ' + t + ' is the tag and its CPT use only');
}

// ═══ 1. swap the CPT rung, drop the two tags, per program ═══════════════════
const before = {};
for (const p of PROGS) {
  let b = programBody(x, p);
  before[p] = { rungs: rungList(b).length, tags: countOf(b, '<Tag Name=') };
  const rungs = rungList(getRoutine(b, 'R01_Inputs') || fail(p + '/R01_Inputs'));
  for (const [f, c, z] of CELLS[p].cells) {
    const i = findOne(rungs, cptOld(f, c, z), p + ' ' + f);
    rungs[i] = newRung(FORCE_COMMENT, cptNew(f, c));
  }
  b = putRungs(b, 'R01_Inputs', rungs);
  for (const t of CELLS[p].drop) b = dropTag(b, t);
  replaceProgram(p, b);
  log.push(p + ': ' + CELLS[p].cells.length + ' CPT rung' + (CELLS[p].cells.length > 1 ? 's' : '') + ' swapped, ' + CELLS[p].drop.length + ' tags dropped');
}

// ═══ 2. proof ═══════════════════════════════════════════════════════════════
{
  must(countOf(x, 'HMI_ForceLbPerCount') === 0 && countOf(x, 'HMI_ForceZeroCounts') === 0, 'no HMI scaling tag left anywhere');
  must(countOf(x, '*' + LB_PER_COUNT + ');') === 8 && countOf(x, '(' + ZERO + '-LoadCell') === 8, 'eight hardcoded CPT rungs');
  must(countOf(x, FORCE_COMMENT) === 8, 'the scaling sentence on all eight rungs');
  for (const p of PROGS) {
    const b = programBody(x, p);
    must(rungList(b).length === before[p].rungs, p + ': rung count unchanged');
    must(countOf(b, '<Tag Name=') === before[p].tags - CELLS[p].drop.length, p + ': tags down by ' + CELLS[p].drop.length);
    // the only rung text that changed is the CPT; comments elsewhere untouched
    const ob = rungList(programBody(base, p)), nb = rungList(b);
    const changed = nb.filter((r, i) => r !== ob[i]).length;
    must(changed === CELLS[p].cells.length, p + ': only the CPT rung(s) changed (' + changed + ')');
  }
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!CELLS[n]) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the seven programs changed');
  log.push('untouched: ' + (names.length - PROGS.length) + ' programs byte-identical to the 0.22 stamp');
}
fs.mkdirSync(PROGDIR, { recursive: true });
for (const p of PROGS) fs.writeFileSync(path.join(PROGDIR, p + '.xml'), programBody(x, p));

// ═══ 3. write + gates ═══════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);

const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...PROGS.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS') + '\n' + lint.out.trim().split('\n').slice(-12).map((l) => '    ' + l).join('\n'));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine + template AOIs: ' + eng.out.trim().split('\n').slice(-2).join(' | '));
must(eng.code === 0, 'applyStateEngine');
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict) || process.argv.includes('--verbose')) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW|warn/i.test(l)).slice(0, 80).join('\n'));
const g = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (g.code === 0 ? 'pass' : 'FAIL') + ' - ' + g.out.trim().split('\n').pop());
must(lint.code === 0 && /PASS/.test(verdict) && g.code === 0, 'a gate failed; nothing delivered');
if (DRY) { console.log('--dry: nothing delivered'); process.exit(0); }

// ═══ 4. deliver + stamp ═════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ 5. cover note ══════════════════════════════════════════════════════════
{
  const rep = (s, a, b, what) => { must(s.split(a).length === 2, 'anchor not found once: ' + what); return s.replace(a, () => b); };
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', frontF = OUT + '/' + JOB + '_CoverNote_front.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>Load cells</b> (L2S04 both sides, L2S6&ndash;S9, L2S12 / S13): force sign flipped so a push on the cell reads positive (the IN-UVI 4-12-20 mA output falls toward 4 mA under a push, so the old form read negative and no Engaged / OverForce / Seated compare could trip), and the scaling hardcoded on the rung: <code>CPT(Force,(2048-LoadCellCounts)*0.00244)</code>, 2048 counts = 12 mA = 0 lb, 0.00244 lb per count = 5 lb over 2048 counts. <code>HMI_ForceZeroCounts</code> and <code>HMI_ForceLbPerCount</code> removed from all seven programs; the rung comment carries the scaling. No other rung moved.</td><td>Jason, Dec 10: flip the sign, hardcode the scaling with the description in the rung comment.</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision row');
  }
  for (const p of PROGS) {
    if (!meta[p] || !meta[p].extra) continue;
    const a = meta[p].extra.Ask || '';
    if (!/\b94\b/.test(a)) meta[p].extra.Ask = a ? a + ', 94' : '94';
  }
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  must(bk.includes('<tr><td>93</td>'), 'ask 93 is there');
  if (!bk.includes('<tr><td>94</td>')) bk = bk.replace(/(<tr><td>93<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n' + [
    row(94, 'Load cells (0.23): <code>Force = (2048 - counts) &times; 0.00244</code> on every cell, so a push reads positive; zero and span are no longer on the HMI (asks 39, 50, 55). Tare at the IN-UVI. If a cell reads the other way on the real machine (a push toward 20 mA), that rung becomes <code>(counts - 2048)</code>.', 'Jason'),
  ].join('\n') + '\n</table>');
  fs.writeFileSync(headF, h); fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const cfgF = B + '/intake.json', cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
  const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
  const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', frontF, '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
  console.log(s.out.trim().split('\n').slice(-1).join('\n')); must(s.code === 0, 'sequenceOfOperation');
  const docx = D + '/' + M + '_CoverNote.docx';
  const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8' });
  const wout = (w.stdout || '') + (w.stderr || '');
  console.log(wout.trim().split('\n').slice(-2).join('\n'));
  must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
  fs.copyFileSync(docx, H_ + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note stamped _v' + VERSION + '_' + ISO);
}

// ═══ 6. plan files on the share ═════════════════════════════════════════════
{
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('## Load cell scaling (0.23')) {
    nc = nc.trimEnd() + '\n\n## Load cell scaling (0.23, ' + ISO + ', Jason)\n| Item | Name |\n|---|---|\n' +
      '| Rung | `CPT(Force,(2048-LoadCellCounts)*0.00244)` on every cell (S04 ForceUpstream / ForceDownstream, S6-S9, S12 / S13); comment: ' + FORCE_COMMENT + ' |\n' +
      '| Sign | a push on the cell (IN-UVI 12 mA toward 4 mA) reads positive; Engaged / OverForce / Seated compare against positive lb |\n' +
      '| Removed | HMI_ForceZeroCounts{,Upstream,Downstream}, HMI_ForceLbPerCount - zero and span live in the ladder, tare at the IN-UVI |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  let led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | load cell sign flip + hardcoded scaling on eight cells, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('plan files: NAMES_CONTRACT (load cell section), cost_ledger.md\ndone: v' + VERSION);
}
