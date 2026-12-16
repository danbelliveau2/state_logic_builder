#!/usr/bin/env node
'use strict';
/**
 * fixTemplateSingleCycle.cjs — dial template V5.3.4 (2026-12-16): the SingleCycle unlatch rung loses its leading XIC(SingleCycle) in the
 *   nine station programs that carry it (S01_PartLoad, S03_PartLoad, S05_ServoPNP, S08_EpsonRobotPNP, S08_FanucRobotPNP, S10_FlexFeedConveyor,
 *   S10_FlexFeedRobot, S18_RejectUnload, S19_GoodUnload). Jason's 1163 L2_S01_TubeFeedUpstream rung 42 (2026-12-16): gated, the one-shot on
 *   the State 4 branch fired the scan the latch was set, so a single cycle ran as a single step.
 * Base: the repo template (plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X = Jason's Nov 3 export plus the
 *   S18 / S19 X-coil fix of Nov 16). Writes the repo template, the share delivery (Deliveries\SoftwareStandardization V5.3\) and its _history
 *   stamp, the cover-note revision row (head + assembled html) and the docx.
 * Guard: 9 ungated unlatch rungs after, 0 gated; one rung per edited program, R01_Inputs only; every other program, module and controller tag
 *   byte-identical to the base.
 *   node scripts/fixTemplateSingleCycle.cjs [--dry]
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml } = H;

const ROOT = path.join(__dirname, '..');
const REPO = path.join(ROOT, 'plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/SoftwareStandardization V5.3', B = D + '/build-inputs', HIST = D + '/_history';
const DELIV = D + '/SoftwareStandardization.L5X';
const VERSION = '5.3.4', SHORT = 'Dec 16', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const base = fs.readFileSync(REPO, 'utf8');
let x = base;
const log = [];
const count = (s, sub) => s.split(sub).length - 1;
const once = (s, from, to, what) => { must(count(s, from) === 1, what + ': expected once, got ' + count(s, from)); return s.replace(from, () => to); };

const GATED = /^XIC\(SingleCycle\)\[XIO\(AutoIdle\) XIO\(HMI_LocalManualOverride\) ,XIO\(\\Tracking\.p_Data\.Station\[StaNum\]\.OpStatus\.SingleCycle\) ,XIC\(q_AlarmActive\) ,XIC\(Status\.State\[4\]\) ONS\(ONS\.\d+\) \]OTU\(SingleCycle\);$/;
const UNGATED = /^\[XIO\(AutoIdle\) XIO\(HMI_LocalManualOverride\) ,XIO\(\\Tracking\.p_Data\.Station\[StaNum\]\.OpStatus\.SingleCycle\) ,XIC\(q_AlarmActive\) ,XIC\(Status\.State\[4\]\) ONS\(ONS\.\d+\) \]OTU\(SingleCycle\);$/;
const setText = (r, t) => r.replace(/(<Text>\r?\n<!\[CDATA\[)[\s\S]*?(\]\]>\r?\n<\/Text>)/, (m, p, q) => p + t + q);
const WANT = ['S01_PartLoad', 'S03_PartLoad', 'S05_ServoPNP', 'S08_EpsonRobotPNP', 'S08_FanucRobotPNP', 'S10_FlexFeedConveyor', 'S10_FlexFeedRobot', 'S18_RejectUnload', 'S19_GoodUnload'];

// ---------- build ----------
const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
const edited = [];
for (const prog of names) {
  const src = programBody(base, prog) || fail('program ' + prog);
  const rungs = rungList(src).filter((r) => /OTU\(SingleCycle\)/.test(rungText(r)));
  if (!rungs.length) continue;
  must(rungs.length === 1, prog + ': one unlatch rung, got ' + rungs.length);
  const t = rungText(rungs[0]);
  must(GATED.test(t), prog + ': unlatch rung is not the gated form: ' + t);
  const r01 = (src.match(/<Routine\b[^>]*\bName="R01_Inputs"[\s\S]*?<\/Routine>/) || [''])[0];
  must(r01.includes(rungs[0]), prog + ': unlatch rung is in R01_Inputs');
  const fixed = setText(rungs[0], t.replace(/^XIC\(SingleCycle\)/, ''));
  must(UNGATED.test(rungText(fixed)), prog + ': fixed rung is the ungated form');
  const p = once(src, rungs[0], fixed, prog + ' unlatch rung');
  must(rungList(p).length === rungList(src).length, prog + ': rung count unchanged');
  x = once(x, src, p, prog + ' program body');
  edited.push(prog);
}
must(edited.length === 9 && WANT.every((n) => edited.includes(n)), 'the nine programs edited, got ' + edited.join(','));
log.push('nine programs edited, one rung each: ' + edited.join(', '));

// ---------- guards ----------
{
  must(count(x, 'XIC(SingleCycle)[XIO(AutoIdle)') === 0, 'no gated unlatch rung left');
  const after = [];
  for (const n of names) for (const r of rungList(programBody(x, n))) if (/OTU\(SingleCycle\)/.test(rungText(r))) after.push(rungText(r));
  must(after.length === 9 && after.every((t) => UNGATED.test(t)), '9 ungated unlatch rungs after, got ' + after.length);
  for (const n of names) if (!edited.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of edited) {
    const a = rungList(programBody(base, n)), b = rungList(programBody(x, n));
    must(a.length === b.length && a.filter((r, i) => r !== b[i]).length === 1, n + ': exactly one rung differs');
    const noR01 = (s) => s.replace(/<Routine\b[^>]*\bName="R01_Inputs"[\s\S]*?<\/Routine>/, '');
    must(noR01(programBody(base, n)) === noR01(programBody(x, n)), n + ': only R01_Inputs changed');
  }
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '');
  must(strip(x) === strip(base), 'nothing outside the nine programs changed');
  log.push('untouched: ' + (names.length - 9) + ' programs, every module and controller tag byte-identical to the base');
}
const OUTFILE = path.join(ROOT, 'generated/template/SoftwareStandardization_v' + VERSION + '.L5X');
fs.mkdirSync(path.dirname(OUTFILE), { recursive: true });
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);

// ---------- gates ----------
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
// informational: Jason's template carries State_Engine_128Max 5.0 and the checker cannot read its Status tag; the same on the unchanged base (2026-12-16)
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--check']);
console.log('- state engine (informational, pre-existing on the base): ' + eng.out.trim().split('\n').pop().slice(0, 120));
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', DELIV, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
must(/PASS/.test(verdict), 'a gate failed');
if (DRY) { console.log('--dry: repo template, share delivery and cover note untouched'); process.exit(0); }

// ---------- deliver ----------
fs.writeFileSync(REPO, x);
fs.writeFileSync(DELIV, x);
fs.writeFileSync(HIST + '/SoftwareStandardization_V' + VERSION + '_' + ISO + '.L5X', x);
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/SoftwareStandardization.validate.json');
console.log('delivered ' + DELIV + ' and stamped _V' + VERSION + '_' + ISO + '; repo template updated');

// ---------- cover note ----------
{
  const ROW = '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>(1)</b> Jason&rsquo;s Nov 3 re-export (Studio 38.03) is the base. <b>(2)</b> S18_RejectUnload / S19_GoodUnload R03 X-axis coils un-swapped (Nov 16): extend in 31 / 106, retract in 16 / 103, as R02 leaves them. <b>(3)</b> The SingleCycle unlatch rung in R01 is no longer gated by <code>XIC(SingleCycle)</code> in the nine station programs that carry it: gated, the one-shot on the State 4 branch fired the scan the latch was set, so a single cycle ran as a single step; ungated, the latch set in State 4 holds through the cycle and clears when the station returns to 4. One rung per program, nothing else changed; import simulation unchanged against the Nov 3 export.</td><td>Jason, Dec 16, on 1163 L2_S01_TubeFeedUpstream rung 42: &ldquo;I found an issue with the Single Step logic.&rdquo;</td></tr>';
  const ANCHOR = '</table>\n<h2>What I was given</h2>';
  for (const f of [B + '/V53_CoverNote_head.html', B + '/V53_CoverNote_v5.3.html']) {
    let h = fs.readFileSync(f, 'utf8');
    if (h.includes('<tr><td>' + VERSION + '</td>')) continue;
    const a = h.includes(ANCHOR) ? ANCHOR : ANCHOR.replace('\n', '\r\n');
    h = once(h, a, ROW + a, f + ' revision row');
    fs.writeFileSync(f, h);
  }
  const html = path.win32.normalize(B + '/V53_CoverNote_v5.3.html'), docx = path.win32.normalize(D + '/SoftwareStandardization_V5.3_CoverNote.docx');
  const c = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.win32.normalize(B + '/w8_convert.ps1'), '-Html', html, '-Docx', docx], { encoding: 'utf8' });
  console.log((c.stdout || '').trim() + (c.stderr || '').trim());
  must(c.status === 0 && fs.existsSync(docx), 'cover note converted');
  fs.copyFileSync(docx, HIST + '/SoftwareStandardization_V5.3_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note: revision row ' + VERSION + ', docx saved and stamped');
}
console.log('next: node scripts/syncSharedFolder.cjs (Templates copy), playbook / meKnowledge lines, commit');
