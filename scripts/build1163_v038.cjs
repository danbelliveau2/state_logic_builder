#!/usr/bin/env node
'use strict';
/**
 * build1163_v038.cjs — 1163 v0.38: the tube feeders' staging handshake closed (Jason, 2026-12-18, after the 0.37 PNP delivery:
 *   "StagingEmpty should be changed to TubeReadyAtPNP. This should be latched when the tube feed process completes successfully,
 *   and cleared after the PNP picks up the tube." - and the published form: one latch per feeder, the PNP reads it).
 *   Four feeders L2_S01 / L2_S02 TubeFeedUpstream / Downstream, on the 0.37 stamp:
 *     - q_TubeReady (OTL 25 / OTU 10) becomes q_TubeReadyAtPNP: OTL at state 25 with failure code 0, OTU on its head's PNP p_TubeTaken
 *     - the StagingEmpty placeholder (XIC(Debug.1)) and its tag go; 4 -> 7 and 4 -> 40 read XIO(q_TubeReadyAtPNP)
 *     - alarm 18 Waiting For Staging To Empty becomes Waiting For Tube Pickup (state 4 with the flag still on, 10 s, warning)
 *   Four PNPs: R01 reads q_TubeReadyAtPNP instead of q_TubeReady (one rung each). Nothing else changes.
 *   node scripts/build1163_v038.cjs [--dry] [--no-cover]
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, programBody, moduleXml, rep1, countOf } = H;

const ROOT = path.join(__dirname, '..');
const JOB = '1163', M = '1163_Haemonetics';
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const VERSION = '0.38', BASEV = '0.37', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry'), NO_COVER = process.argv.includes('--no-cover');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.37_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v' + BASEV + ' stamp'); })();
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const log = [];
const count = (s, sub) => s.split(sub).length - 1;
const once = (s, from, to, what) => { must(count(s, from) === 1, what + ': expected once, got ' + count(s, from)); return s.replace(from, () => to); };
const st = (n) => 'XIC(Status.State[' + n + '])';
const routineInner = (body, rn) => { const m = new RegExp('(<Routine\\b[^>]*\\bName="' + rn + '"[\\s\\S]*?<RLLContent>)([\\s\\S]*?)(</RLLContent>)').exec(body); return m || fail('routine ' + rn); };
const replaceRungs = (body, rn, fn) => {
  const m = routineInner(body, rn);
  const rungs = rungList(m[2]);
  const eol = m[2].startsWith('\r\n') ? '\r\n' : '\n'; // the stamp is CRLF, the generated PNP programs LF
  must(m[2] === eol + rungs.join(eol) + eol, rn + ': rung list round-trips');
  let n = 0;
  const out = fn(rungs).map((r) => r.replace(/(<Rung\b[^>]*\bNumber=")\d+(")/, (q, a, b) => a + (n++) + b));
  return body.replace(m[0], () => m[1] + eol + out.join(eol) + eol + m[3]);
};
const setText = (r, t) => r.replace(/(<Text>\r?\n<!\[CDATA\[)[\s\S]*?(\]\]>\r?\n<\/Text>)/, (m, p, q) => p + t + q);
const setComment = (r, c) => { must(/<Comment>/.test(r), 'rung has a comment'); return r.replace(/(<Comment>\r?\n<!\[CDATA\[)[\s\S]*?(\]\]>\r?\n<\/Comment>)/, (m, p, q) => p + c + q); };
const editRung = (body, rn, fromText, toText, comment) => replaceRungs(body, rn, (rungs) => {
  let hit = 0;
  const out = rungs.map((r) => { if (rungText(r) !== fromText) return r; hit++; let e = setText(r, toText); if (comment !== undefined) e = setComment(e, comment); return e; });
  must(hit === 1, rn + ': rung found once: ' + fromText.slice(0, 70));
  return out;
});
const dropRung = (body, rn, text) => replaceRungs(body, rn, (rungs) => { const out = rungs.filter((r) => rungText(r) !== text); must(out.length === rungs.length - 1, rn + ': rung dropped once: ' + text); return out; });
const tagXml = (body, name) => (new RegExp('<Tag Name="' + name + '"[\\s\\S]*?</Tag>\\r?\\n').exec(body) || fail('tag ' + name))[0];

const FEEDERS = [
  { prog: 'L2_S01_TubeFeedUpstream', pnp: 'L2_S01_TubePNPUpstream' },
  { prog: 'L2_S01_TubeFeedDownstream', pnp: 'L2_S01_TubePNPDownstream' },
  { prog: 'L2_S02_TubeFeedUpstream', pnp: 'L2_S02_TubePNPUpstream' },
  { prog: 'L2_S02_TubeFeedDownstream', pnp: 'L2_S02_TubePNPDownstream' },
];
const OLD_NAME = 'q_TubeReady', NEW_NAME = 'q_TubeReadyAtPNP';
const OLD_AL = 'Waiting For Staging To Empty', NEW_AL = 'Waiting For Tube Pickup';
const pad = (s) => "'" + s + '$00'.repeat(82 - s.length) + "'";

function feeder(p, f) {
  // tags: StagingEmpty gone, q_TubeReady renamed, Debug.1 operand comment gone
  p = p.replace(tagXml(p, 'StagingEmpty'), '');
  const t = tagXml(p, OLD_NAME);
  p = p.replace(t, () => t.replace('<Tag Name="' + OLD_NAME + '"', '<Tag Name="' + NEW_NAME + '"').replace('<![CDATA[Cut Tube In Staging]]>', '<![CDATA[Cut Tube Ready At PNP]]>'));
  p = once(p, '<Comment Operand=".1">\r\n<![CDATA[Staging Empty Toggle]]>\r\n</Comment>\r\n', '', f.prog + ': Debug.1 comment');
  // alarm 18 text, both data formats
  p = once(p, '[28,' + pad(OLD_AL), '[' + NEW_AL.length + ',' + pad(NEW_AL), f.prog + ': AlarmList[18] L5K');
  p = once(p, '<DataValueMember Name="LEN" DataType="DINT" Radix="Decimal" Value="28"/>\r\n<DataValueMember Name="DATA" DataType="STRING" Radix="ASCII">\r\n<![CDATA[\'' + OLD_AL + '\']]>',
    '<DataValueMember Name="LEN" DataType="DINT" Radix="Decimal" Value="' + NEW_AL.length + '"/>\r\n<DataValueMember Name="DATA" DataType="STRING" Radix="ASCII">\r\n<![CDATA[\'' + NEW_AL + '\']]>', f.prog + ': AlarmList[18] decorated');
  // the live Alarm[18] record captured in the stamp carries the old message: rewrite it (STRING100, LEN + $00 pad)
  const live = count(p, "Tube Load: " + OLD_AL) / 2;
  p = p.replace(/\[(\d+),'(L2S0\d Tube Load: )Waiting For Staging To Empty((?:\$00)+)'/g, (m, len, pre, z) => { const t2 = pre + NEW_AL; return "[" + t2.length + ",'" + t2 + "$00".repeat(Number(len) + z.length / 3 - t2.length) + "'"; });
  p = p.replace(/Value="(\d+)"\/>(\r\n<DataValueMember Name="DATA" DataType="STRING100" Radix="ASCII">\r\n<!\[CDATA\[')(L2S0\d Tube Load: )Waiting For Staging To Empty'/g, (m, len, mid, pre) => "Value=\"" + (pre + NEW_AL).length + "\"/>" + mid + pre + NEW_AL + "'");
  // R01: the placeholder rung goes
  p = dropRung(p, 'R01_Inputs', 'XIC(Debug.1)OTE(StagingEmpty);');
  // R02: the two exits from state 4 wait for the pick and place to take the tube
  const T7 = st(4) + 'XIC(StagingEmpty)XIC(SelectorAtActiveTube)XIC(TubeInDrive)[XIO(ActiveSpoolEmpty) ,XIO(LastTube) ]XIO(PayoutRunning)XIC(SS_OK)MOVE(7,Control.StateReg);';
  p = editRung(p, 'R02_StateTransitions', T7, T7.replace('XIC(StagingEmpty)', 'XIO(' + NEW_NAME + ')'));
  const T40 = st(4) + 'XIC(StagingEmpty)XIO(StationEmpty)[XIO(TubeInDrive) ,XIC(ActiveSpoolEmpty) XIC(LastTube) ]XIO(PayoutRunning)XIC(SS_OK)MOVE(40,Control.StateReg);';
  p = editRung(p, 'R02_StateTransitions', T40, T40.replace('XIC(StagingEmpty)', 'XIO(' + NEW_NAME + ')'));
  p = once(p, '<![CDATA[State 4: Start of sequence, wait for the staging position to be empty', '<![CDATA[State 4: Start of sequence, wait for the pick and place to take the tube', f.prog + ': state 4 comment');
  // R03: the one latch - set by a good cut, cleared by the pick and place
  p = editRung(p, 'R03_StateLogic', '[' + st(25) + ' OTL(' + OLD_NAME + ') ,' + st(10) + ' OTU(' + OLD_NAME + ') ];',
    '[' + st(25) + ' EQ(q_TubeFailureCode,0) OTL(' + NEW_NAME + ') ,XIC(\\' + f.pnp + '.p_TubeTaken) OTU(' + NEW_NAME + ') ];',
    'Tube ready at the pick and place from a good cut until the pick and place takes it');
  p = editRung(p, 'R03_StateLogic', 'XIC(' + OLD_NAME + ')EQ(q_TubeFailureCode,0)[OTE(q_TubeGood) ,MOVE(0,ConsecFails.Count) ];',
    'XIC(' + NEW_NAME + ')EQ(q_TubeFailureCode,0)[OTE(q_TubeGood) ,MOVE(0,ConsecFails.Count) ];');
  // R20: alarm 18 watches the flag still on
  const A18 = st(4) + 'MOVE(10000,Control.FaultTime)XIC(Status.TimeoutFlt)XIO(StagingEmpty)[OTE(Alarm[18].Active) ,ONS(AlarmONS.18) MOVE(1,Alarm[18].Severity) CONCAT(g_L2StationList[StaNum],AlarmList[18],Alarm[18].Message) ];';
  p = editRung(p, 'R20_Alarms', A18, A18.replace('XIO(StagingEmpty)', 'XIC(' + NEW_NAME + ')'), NEW_AL);
  must(count(p, 'StagingEmpty') === 0 && count(p, 'Debug.1') === 0, f.prog + ': no StagingEmpty / Debug.1 left');
  must(count(p, OLD_NAME + ')') === 0 && count(p, '"' + OLD_NAME + '"') === 0, f.prog + ': no q_TubeReady left');
  must(count(p, NEW_NAME) === 7, f.prog + ': q_TubeReadyAtPNP tag + 4 rung reads + OTL + OTU');
  must(count(p, OLD_AL) === 0 && count(p, NEW_AL) === 3 + 2 * live, f.prog + ': alarm 18 text in L5K, decorated, the rung comment and the live record');
  return p;
}
function pnp(p, f) {
  return editRung(p, 'R01_Inputs', 'XIC(\\' + f.prog + '.' + OLD_NAME + ')OTE(TubeReady);', 'XIC(\\' + f.prog + '.' + NEW_NAME + ')OTE(TubeReady);');
}
const countTags = (p) => countOf(p, '<Tag Name=');
const TOUCHED = [];
for (const f of FEEDERS) {
  const stamp = programBody(base, f.prog) || fail('stamped ' + f.prog);
  const p = feeder(stamp, f);
  must(rungList(p).length === rungList(stamp).length - 1 && countTags(p) === countTags(stamp) - 1, f.prog + ': one rung and one tag fewer');
  const a = rungList(stamp).map(rungText), b = rungList(p).map(rungText);
  must(a.filter((t) => !b.includes(t)).length === 6, f.prog + ': 6 rungs changed or dropped');
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, f.prog + '.xml'), p);
  TOUCHED.push(f.prog);
  log.push(f.prog + ': q_TubeReadyAtPNP (OTL 25 on code 0, OTU on \\' + f.pnp + '.p_TubeTaken), StagingEmpty gone, 4 -> 7 / 40 on XIO, alarm 18 ' + NEW_AL + ' (' + rungList(p).length + ' rungs / ' + countTags(p) + ' tags)');
}
for (const f of FEEDERS) {
  const stamp = programBody(base, f.pnp) || fail('stamped ' + f.pnp);
  const p = pnp(stamp, f);
  must(rungList(p).length === rungList(stamp).length && countTags(p) === countTags(stamp), f.pnp + ': counts unchanged');
  x = x.replace(stamp, () => p);
  fs.writeFileSync(path.join(PROGDIR, f.pnp + '.xml'), p);
  TOUCHED.push(f.pnp);
  log.push(f.pnp + ': reads \\' + f.prog + '.q_TubeReadyAtPNP (one rung)');
}
{
  must(!/q_TubeReady(?!AtPNP)/.test(x), 'q_TubeReady read nowhere in the file');
  must(count(x, 'StagingEmpty') === 0, 'StagingEmpty nowhere in the file');
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (!TOUCHED.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((m) => m[1])) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'nothing outside the eight programs changed');
  log.push('untouched: ' + (names.length - TOUCHED.length) + ' programs, every module and controller tag byte-identical to the ' + BASEV + ' stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);

// ═══ gates ═══════════════════════════════════════════════════════════════════
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', ...TOUCHED.map((p) => path.join(PROGDIR, p + '.xml'))]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-25).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: nothing delivered'); process.exit(0); }

// ═══ deliver + stamp ═════════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ cover note ═══════════════════════════════════════════════════════════════
if (!NO_COVER) {
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8'), meta = fs.readFileSync(metaF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>Tube feeders: staging handshake closed</b> (Jason, Dec 18). <code>q_TubeReady</code> becomes <code>q_TubeReadyAtPNP</code> in the four <code>L2_S01</code> / <code>L2_S02 TubeFeed</code> programs: latched at state 25 (tube complete) with failure code 0, cleared by its head&rsquo;s pick and place <code>p_TubeTaken</code>. The <code>StagingEmpty</code> placeholder (<code>Debug.1</code>) and its rung are gone; state 4 leaves for 7 (next feed) or 40 (changeover) only with the flag off; alarm 18 is now <i>Waiting For Tube Pickup</i> (state 4 with the flag on, 10 s, warning). The four PNP programs read the new name. One rung fewer and one tag fewer per feeder; 41 programs and every module byte-identical to 0.37. No review (Jason, Dec 2).</td></tr>\n</table>\n<h2>What I was given</h2>');
    fs.writeFileSync(headF, h);
  }
  const before = count(meta, 'q_TubeReady');
  meta = meta.replace(/q_TubeReady(?!AtPNP)/g, 'q_TubeReadyAtPNP').replace(/, not yet taken\)/g, ')');
  must(count(meta, 'q_TubeReadyAtPNP') === before, 'meta: every q_TubeReady renamed');
  fs.writeFileSync(metaF, meta);
  const reword = (n, text, who) => {
    const i = bk.indexOf('<tr><td>' + n + '</td>'); must(i > 0, 'ask ' + n + ' row');
    const old = bk.slice(i, bk.indexOf('</tr>', i) + 5);
    if (!old.includes(VERSION)) bk = bk.replace(old, '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>');
  };
  reword(96, 'StagingEmpty: until the pick-and-place program existed the feed left state 4 only with <code>Debug.1</code> set by hand. Answered Dec 18 (' + VERSION + '): the placeholder is gone; the feeder&rsquo;s own <code>q_TubeReadyAtPNP</code> (set by a good cut, cleared by the PNP&rsquo;s <code>p_TubeTaken</code>) gates the next feed.', 'Jason');
  reword(135, 'The PNP waits on the feeder&rsquo;s tube-ready flag alone and publishes <code>p_TubeTaken</code> (set at state 22, cleared when the flag drops). Answered Dec 18: yes; in ' + VERSION + ' the flag is <code>q_TubeReadyAtPNP</code>, latched at feed complete with a good result and cleared by <code>p_TubeTaken</code>.', 'Jason');
  fs.writeFileSync(backF, bk);
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_S02_TubePNP.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('q_TubeReadyAtPNP')) {
    nc = nc.replace('| Feeder in | `\\L2_S0n_TubeFeed{Side}.q_TubeReady` -> `TubeReady`; public `p_TubeTaken` (OTL at 22, OTU when q_TubeReady drops) |',
      '| Feeder in | `\\L2_S0n_TubeFeed{Side}.q_TubeReadyAtPNP` -> `TubeReady` (0.38: the feeder latches it at state 25 on failure code 0 and clears it on this program\'s `p_TubeTaken`); public `p_TubeTaken` (OTL at 22, OTU when TubeReady drops) |')
      .replace('| Feeders | untouched in 0.37: staging-empty rung still `XIC(Debug.1)`, leading-edge sensors unwired (asks 131, 132, 135) |',
        '| Feeders | 0.38: `q_TubeReady` -> `q_TubeReadyAtPNP`, StagingEmpty / Debug.1 gone, 4 -> 7 / 40 on XIO(q_TubeReadyAtPNP), alarm 18 Waiting For Tube Pickup; still to come: reject push-out, leading-edge sensors (asks 131, 132) |');
    must(count(nc, 'q_TubeReadyAtPNP') >= 2, 'contract rewritten');
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | feeders q_TubeReadyAtPNP handshake (4 feeders x 6 rungs, 4 PNPs x 1 rung), cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', meta renamed, asks 96 / 135, NAMES_CONTRACT, cost_ledger');
  const cfg = JSON.parse(fs.readFileSync(B + '/intake.json', 'utf8'));
  const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
  const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', OUT + '/' + JOB + '_CoverNote_front.html', '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
  console.log(s.out.trim().split('\n').pop()); must(s.code === 0, 'sequenceOfOperation');
  const docx = D + '/' + M + '_CoverNote.docx';
  const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8', timeout: 600000 });
  const wout = (w.stdout || '') + (w.stderr || '');
  console.log(wout.trim().split('\n').slice(-2).join('\n'));
  must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
  fs.copyFileSync(docx, H_ + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note stamped _v' + VERSION + '_' + ISO);
}
console.log('\ndone: v' + VERSION);
