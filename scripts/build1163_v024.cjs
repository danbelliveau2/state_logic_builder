'use strict';
// build1163_v024 — 1163 v0.24: Jason's returned L2_S01_TubeFeedUpstream (2026-12-10) taken in with his three answers, rolled out
// to L2_S01_TubeFeedDownstream, L2_S02_TubeFeedUpstream / Downstream and the three other Dereelers by the proven side / station
// maps, and the four feed axes a02-a05 rescaled 200:15 -> 10:1.
//   node scripts/build1163_v024.cjs [--dry]
// Then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.24.L5X --version 0.24 --base 0.23
//
// Answers (Jason, 2026-12-10): 1. put back the 4 -> 43 exit (station empty, selector at A);  2. deliver with Debug = 0;
// 3. the pick-and-place program is not written, StagingEmpty stays on Debug.1.
// Maps (proven byte-identical on the 0.21.1 stamp, where every pair had one form): side = Upstream -> Downstream;
// station = L2_S01_ -> L2_S02_, alarm prefix, MOVE(2,StaNum), HMI_TubeLength 736.6 -> 342.9.
// Axes: a02 as Jason's project has it (10:1, Limited travel, torque limits 100 %, bandwidth 19.64, polarity Inverted) less the
// CIP*AttrUpdateBits export decorations no other axis carries; a03 / a04 / a05 the same with their own name, module and AxisID and
// MotionPolarity Normal (direction is per motor - ask 97).
const fs = require('fs');
const path = require('path');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, newRung, programBody, getRoutine, putRungs, tagXml, countOf } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out', PLAN = B + '/plan';
const JOB = '1163', VERSION = '0.24', SHORT = 'Dec 10', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const BASE = (() => { const c = fs.readdirSync(H_).filter((f) => /^1163_Haemonetics_v0\.23_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? H_ + '/' + c[c.length - 1] : fail('no v0.23 stamp'); })();
const RET = D + '/returned/L2_S01_TubeFeedUpstream.L5X';
const UP = 'L2_S01_TubeFeedUpstream', DER = 'L2_S01_DereelerUpstream';
const log = [];
const base = fs.readFileSync(BASE, 'utf8'), ret = fs.readFileSync(RET, 'utf8');
let x = base;
const rep1 = (s, a, b, what) => { must(s.split(a).length === 2, 'anchor not found once: ' + what); return s.replace(a, () => b); };
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };
const side = (s) => s.split('Upstream').join('Downstream');
const sta = (s) => s.split('L2_S01_').join('L2_S02_').split('L2S01 Tube Load: ').join('L2S02 Tube Load: ').split('MOVE(1,StaNum);').join('MOVE(2,StaNum);').split('7.36599976e+002').join('3.42899994e+002').split('Value="736.6"').join('Value="342.9"');

// ═══ 0. the returned program, with the three answers ═══════════════════════
let up;
{
  const m = /<Program Use="Target" Name="L2_S01_TubeFeedUpstream"[\s\S]*?<\/Program>/.exec(ret) || fail('returned program');
  up = m[0].replace('<Program Use="Target" ', '<Program ');
  must(/TargetName="L2_S01_TubeFeedUpstream" TargetType="Program"/.test(ret) && /ExportDate="Thu Dec 10 13:57:57 2026"/.test(ret), 'the returned export is the Dec 10 13:57 one');
  must(rungList(up).length === 157 && countOf(up, '<Tag Name=') === 180, 'returned program 157 rungs / 180 tags');
  // 1. put back 4 -> 43 (station empty, selector at A) on Jason's rung (his 40 branch, no XIO(TubeInDrive))
  const r = rungList(getRoutine(up, 'R02_StateTransitions'));
  const from = '[XIC(Status.State[40]) XIC(FeedAxis_MAM.PC) ,XIC(Status.State[37]) XIC(InserterExtended) XIC(q_TubeALoaded) XIC(TubeAGripperClosed) ]XIC(SS_OK)MOVE(43,Control.StateReg);';
  const to = '[XIC(Status.State[40]) XIC(FeedAxis_MAM.PC) ,XIC(Status.State[37]) XIC(InserterExtended) XIC(q_TubeALoaded) XIC(TubeAGripperClosed) ,XIC(Status.State[4]) XIC(StationEmpty) XIC(SelectorRetracted) ]XIC(SS_OK)MOVE(43,Control.StateReg);';
  const i = r.findIndex((g) => rungText(g) === from); must(i >= 0, 'state 43 rung as returned');
  r[i] = newRung('State 43: Retract inserter once the tube is clear of the drive, with tube A loaded and gripped, or empty with the selector at A', to);
  up = putRungs(up, 'R02_StateTransitions', r);
  // 2. Debug = 0
  const dbg = tagXml(up, 'Debug') || fail('Debug tag');
  must(dbg.includes('<![CDATA[1]]>') && dbg.includes('Value="1"') && dbg.includes('Staging Empty Toggle'), 'Debug as returned (value 1)');
  up = up.replace(dbg, dbg.replace('<![CDATA[1]]>', '<![CDATA[0]]>').replace('DataType="DINT" Radix="Decimal" Value="1"', 'DataType="DINT" Radix="Decimal" Value="0"'));
  // 3. StagingEmpty stays on Debug.1 - nothing to do
  must(countOf(up, 'XIC(Debug.1)OTE(StagingEmpty);') === 1 && countOf(up, 'XIC(Debug.0) ]OTE(DriveEmpty);') === 1, 'Debug rungs as returned');
  must(countOf(up, 'AxisHomedStatus') === 0 && countOf(up, 'EncoderResetDelay') === 5, 'homed gone, encoder reset pulse present');
  log.push(UP + ': returned copy + 4 -> 43 restored + Debug 0 (' + rungList(up).length + ' rungs, ' + countOf(up, '<Tag Name=') + ' tags)');
}

// ═══ 1. the seven programs ═════════════════════════════════════════════════
const der = programBody(x, DER) || fail(DER);
const twins = [[UP, up], ['L2_S01_TubeFeedDownstream', side(up)], ['L2_S02_TubeFeedUpstream', sta(up)], ['L2_S02_TubeFeedDownstream', sta(side(up))],
  ['L2_S01_DereelerDownstream', side(der)], ['L2_S02_DereelerUpstream', sta(der)], ['L2_S02_DereelerDownstream', sta(side(der))]];
fs.mkdirSync(PROGDIR, { recursive: true });
for (const [name, body] of twins) {
  must(countOf(body, '<Program Name="' + name + '"') === 1, name + ' named once');
  if (/L2_S02/.test(name)) must(!/L2S01|L2_S01|736\.6/.test(body) && countOf(body, 'MOVE(2,StaNum);') === 1, name + ' carries no L2S01 name, length or StaNum');
  if (/Downstream/.test(name)) must(!/Upstream/.test(body), name + ' carries no Upstream');
  replaceProgram(name, body);
  fs.writeFileSync(path.join(PROGDIR, name + '.xml'), body);
  log.push(name + ': ' + rungList(body).length + ' rungs, ' + countOf(body, '<Tag Name=') + ' tags');
}
// the Dereeler twins differ from the stamp in the two spool-empty rungs only (the 0.22 change the Upstream already carries)
for (const n of ['L2_S01_DereelerDownstream', 'L2_S02_DereelerUpstream', 'L2_S02_DereelerDownstream']) {
  const a = rungList(programBody(base, n)).map(rungText), b = rungList(programBody(x, n)).map(rungText);
  must(a.length === b.length && a.filter((t, i) => t !== b[i]).length === 2, n + ': two rungs changed');
}

// ═══ 2. feed axes a02-a05: 10:1 ════════════════════════════════════════════
{
  let a02 = tagXml(ret, 'a02_L2S01FeedUpstream') || fail('returned a02');
  must(/ TransmissionRatioInput="10" TransmissionRatioOutput="1"/.test(a02) && / MaximumSpeed="679.9655"/.test(a02) && / TravelMode="Limited"/.test(a02) && / MotionPolarity="Inverted"/.test(a02), 'a02 as returned: 10:1, 679.97 mm/s, Limited, Inverted');
  a02 = a02.replace(/ CIP(Controller|Drive)(Get|Set)AttrUpdateBits="[^"]*"/g, '');
  must(countOf(a02, 'AttrUpdateBits') === 0 && countOf(base, 'AttrUpdateBits') === 0, 'no CIP update-bit decorations');
  const old02 = tagXml(x, 'a02_L2S01FeedUpstream');
  const attrs = (t) => [...t.slice(0, t.indexOf('>')).matchAll(/ ([A-Za-z0-9]+)="([^"]*)"/g)].map((m) => m[1]).sort().join(',');
  const changed = [];
  for (const [name, mod] of [['a02_L2S01FeedUpstream', 'sd02_L2S01FeedUpstream'], ['a03_L2S01FeedDownstream', 'sd03_L2S01FeedDownstream'], ['a04_L2S02FeedUpstream', 'sd04_L2S02FeedUpstream'], ['a05_L2S02FeedDownstream', 'sd05_L2S02FeedDownstream']]) {
    const old = tagXml(x, name) || fail(name);
    must(/ TransmissionRatioInput="200" TransmissionRatioOutput="15"/.test(old), name + ' is 200:15 in the stamp');
    const id = (/ AxisID="(\d+)"/.exec(old) || fail(name + ' AxisID'))[1];
    let t = a02.replace('<Tag Name="a02_L2S01FeedUpstream"', '<Tag Name="' + name + '"').replace('MotionModule="sd02_L2S01FeedUpstream:Ch1"', 'MotionModule="' + mod + ':Ch1"').replace(/ AxisID="\d+"/, ' AxisID="' + id + '"');
    if (name !== 'a02_L2S01FeedUpstream') t = rep1(t, ' MotionPolarity="Inverted"', ' MotionPolarity="Normal"', name + ' polarity');
    must(countOf(t, 'Name="' + name + '"') === 1 && countOf(t, mod) === 1 && countOf(t, 'AxisID="' + id + '"') === 1, name + ' name / module / AxisID');
    x = x.replace(old, t);
    changed.push(name);
  }
  const ids = [...x.matchAll(/AxisID="(\d+)"/g)].map((m) => m[1]);
  must(new Set(ids).size === ids.length, 'duplicate AxisID');
  // attribute SET unchanged vs the stamp (values differ)
  must(attrs(old02) === attrs(tagXml(x, 'a02_L2S01FeedUpstream')), 'a02 attribute set as in the stamp');
  log.push('axes ' + changed.join(', ') + ': 200:15 -> 10:1 (16.0 mm per motor rev), MaximumSpeed 509.97 -> 679.97, Limited travel, torque limits 100 %, bandwidth 19.64; a02 polarity Inverted as returned, the others Normal');
}

// ═══ 3. nothing else moved ═════════════════════════════════════════════════
{
  const names = [...base.matchAll(/<Program Name="([^"]+)"/g)].map((m) => m[1]);
  const moved = twins.map((t) => t[0]);
  for (const n of names) if (!moved.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(/ExportDate="[^"]*"/, '').replace(/<Tag Name="a0[2-5]_L2S0[12]Feed[\s\S]*?<\/Tag>/g, '');
  must(strip(x) === strip(base), 'nothing outside the seven programs and four axes changed');
  log.push('untouched: ' + (names.length - 7) + ' programs byte-identical to the 0.23 stamp');
}

// ═══ 4. write ══════════════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);
if (DRY) { console.log('--dry: cover note sources untouched'); process.exit(0); }

// ═══ 5. cover note sources (returnIntake generates the document) ═══════════
{
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = rep1(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>L2_S01_TubeFeedUpstream</b> returned (Jason, Dec 10): TubeInDrive = inserter extended AND that side loaded AND its air spring made; StationEmpty no longer waits on TubeInDrive; 40 &rarr; 43 on the backout move done alone; init 100 &rarr; 103 also with the selector mid-stroke; q_StartOK and the feed MAM no longer need AxisHomedStatus; the encoder reset momentary is a 100 ms pulse; <code>Debug</code> DINT (.0 forces DriveEmpty, .1 stands in for StagingEmpty) delivered at 0; setpoints LengthToleranceNeg -2, MicrometerCountsPerMm 10000, prime 300 mm, backout 400 mm, inch 0.5 mm, inserter delay 1000 ms, HMI_FeedAxis speeds / accels. Put back as asked: 4 &rarr; 43 with the station empty and the selector at A. <b>Rolled out</b> by the proven side / station maps to L2_S01_TubeFeedDownstream, L2_S02 Upstream / Downstream and the three other Dereelers (0.22 priming + this return; ask 93). <b>Feed axes</b> a02&ndash;a05: 200:15 &rarr; 10:1, 16.0 mm per motor rev, limits as Studio recomputed on a02 (ask 97).</td><td>Jason, Dec 10: &ldquo;the scaling gear ratio of the L2S01 and S02 feed servos must be changed from 200:15 to 10:1&rdquo;; &ldquo;Roll out all changes to S01 downstream, and S02.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'revision table');
    h = rep1(h, 'linear belt and pulley 50.927 mm, 200:15 (10:1 gearbox then the 1117 20:15 belt), mm, unlimited travel, 12.0 mm per motor rev.', 'linear belt and pulley 50.927 mm, 10:1 (0.24; was 200:15), mm, limited travel, 16.0 mm per motor rev.', 'machine block axes');
    fs.writeFileSync(headF, h);
  }
  const u = meta[UP] || fail('meta ' + UP);
  u.notes = rep1(u.notes, 'StagingEmpty is AlwaysOn until that program exists.', 'StagingEmpty is <code>Debug.1</code> (delivered 0) until that program exists; <code>Debug.0</code> forces DriveEmpty. TubeInDrive = inserter extended, that side loaded, air spring made. The feed axis is torque-homed and never gates on AxisHomedStatus. Encoder reset = 100 ms pulse from HMI_Momentary.10.', 'UP notes');
  u.extra.Logic = '7 &ndash; sequence per the walkthrough, Jon&rsquo;s Dec 7 priming rulings and Jason&rsquo;s Dec 10 returned copy; the 0.5 mm empty threshold and the one-tube-after-the-flag count are the assumptions';
  u.extra.Ask = '1, 2, 4, 6, 7, 9, 92, 95, 96';
  const d1 = meta['L2_S01_TubeFeedDownstream'] || fail('meta S01 Downstream');
  d1.does = rep1(d1.does, 'Twin of L2_S01_TubeFeedUpstream (same generator, side = Downstream):', 'Twin of L2_S01_TubeFeedUpstream (0.24 form, side = Downstream):', 'S01 Downstream does');
  d1.extra.Form = 'Twin of the Upstream program by the proven side map (0.24)';
  const u2 = meta['L2_S02_TubeFeedUpstream'] || fail('meta S02 Upstream');
  u2.does = u.does.replace('29&Prime; length of blue tube', '13.5&Prime; length of clear tube');
  must(u2.does !== u.does, 'S02 does carries the clear tube');
  u2.notes = u.notes.split('StaNum 1,').join('StaNum 2,').split('Station[1].').join('Station[2].');
  u2.extra.Form = 'L2_S01_TubeFeedUpstream (0.24) by the proven station map, devices re-pointed';
  u2.extra.Logic = '7 &ndash; the L2S01 0.24 logic unchanged; values other than the tube length copied';
  u2.extra.Ask = '45, 47, 95, 96';
  const d2 = meta['L2_S02_TubeFeedDownstream'] || fail('meta S02 Downstream');
  d2.does = rep1(d2.does, 'Twin of L2_S02_TubeFeedUpstream:', 'Twin of L2_S02_TubeFeedUpstream (0.24 form):', 'S02 Downstream does');
  d2.extra.Form = 'L2_S01_TubeFeedDownstream (0.24) by the proven station map';
  const row = (n, text, who) => '<tr><td>' + n + '</td><td>' + text + '</td><td>' + who + '</td></tr>';
  if (!bk.includes('<tr><td>95</td>')) {
    must(/<tr><td>94<\/td>[\s\S]*?<\/tr>\n<\/table>/.test(bk), 'ask 94 is the last row');
    bk = bk.replace(/(<tr><td>94<\/td>[\s\S]*?<\/tr>)\n<\/table>/, '$1\n' + [
      row(95, 'L2_S01 Upstream 0.24 taken in as returned; the 4 &rarr; 43 exit (station empty, selector at A) put back as asked. <code>Debug</code> is delivered at 0: <code>Debug.0</code> forces DriveEmpty for testing, <code>Debug.1</code> stands in for StagingEmpty. Same form now on L2_S01 Downstream and both L2_S02 sides (ask 93).', 'Jason'),
      row(96, 'StagingEmpty: until the pick-and-place program exists the feed leaves state 4 only with <code>Debug.1</code> set by hand. Say which program and bit will say the staging is clear and the rung takes it.', 'Jason'),
      row(97, 'Feed axes a02&ndash;a05 10:1 (16.0 mm per motor rev); a02 exactly as returned (Limited travel, torque limits 100 %, bandwidth 19.64, <b>MotionPolarity Inverted</b>); a03 / a04 / a05 the same with MotionPolarity Normal. Say if the Downstream and L2S02 motors also run inverted.', 'Jason'),
    ].join('\n') + '\n</table>');
  }
  fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const ncF = PLAN + '/NAMES_CONTRACT_L2S01_EA.md';
  let nc = fs.readFileSync(ncF, 'utf8');
  if (!nc.includes('## 0.24 return and rollout')) {
    nc = nc.trimEnd() + '\n\n## 0.24 return and rollout (2026-12-10, Jason)\n| Item | Name |\n|---|---|\n' +
      '| TubeInDrive | `XIC(InserterExtended)` AND that side loaded (`q_TubeALoaded` / `q_TubeBLoaded`) AND its air spring sensor; StationEmpty = DriveEmpty AND nothing loaded |\n' +
      '| 40 -> 43 | `XIC(FeedAxis_MAM.PC)` alone; 4 -> 43 kept (StationEmpty AND SelectorRetracted); 100 -> 103 also with neither selector sensor |\n' +
      '| Homed | q_StartOK and the feed MAM need `ServoActionStatus` only (torque home) |\n' +
      '| Encoder reset | `HMI_Momentary.10` ONS -> `EncoderResetDelay` 100 ms TON sealed on EN / not DN; `q_ResetEncoder` on state 7 or state 1 AND `.TT` |\n' +
      '| Debug | `Debug` DINT, delivered 0: `.0` forces DriveEmpty, `.1` = StagingEmpty until the pick-and-place program exists |\n' +
      '| Setpoints | LengthToleranceNeg -2, MicrometerCountsPerMm 10000, HMI_PrimeLength 300, HMI_BackoutLength 400, FeedAxisInchAmount 0.5, InserterExtendedDelay 1000 ms, HMI_FeedAxis accel 500 / 250, decel 500 / 250, jog 50, manual 10, auto 50 / 25 |\n' +
      '| Rollout | L2_S01_TubeFeedDownstream = side map; L2_S02 Upstream / Downstream = station map (StaNum 2, 342.9 mm); the three other Dereelers likewise (0.22 spool-empty clear) |\n' +
      '| Feed axes | a02-a05 TransmissionRatio 10:1 on the 50.927 mm pulley = 16.0 mm per motor rev (was 200:15, 12.0); Limited travel, torque limits 100 %, SystemBandwidth 19.64; a02 MotionPolarity Inverted (returned), a03-a05 Normal |\n';
    fs.writeFileSync(ncF, nc);
  }
  const ledF = OUT + '/cost_ledger.md';
  let led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | L2_S01_TubeFeedUpstream return taken in + rollout to S01 Downstream / S02 / Dereelers + feed axes 10:1, cover note; no review (Jason, Dec 2) | see the session usage panel; one session, no agents | 0.00 | none |\n');
  console.log('cover note sources: revision row ' + VERSION + ', machine block axes, meta (4 tube feeds), asks 95-97, NAMES_CONTRACT, cost_ledger');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.23');
