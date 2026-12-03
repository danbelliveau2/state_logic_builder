#!/usr/bin/env node
'use strict';
/**
 * apply1163_v0183.cjs — 1163 v0.18.3 on the v0.18.2 stamp: TC_PalletPick alarms as Jason ruled on 0.18.2 (2026-12-03).
 *
 *   node scripts/apply1163_v0183.cjs [--dry]
 *
 *   "Devices that do not have sensors do not get cylinder faults. Alarms 6-11 must be removed. Alarms 16 and 17 must be
 *    reformatted. After Status.TimeoutFlt, PalletAtPickUpstream NO OR PickEscapementUpstreamRetracted NC for alarm 16.
 *    17 follows same format."
 *   The six escapement device faults and their timers go (the 2026-10-19 rule: no fault on a device with coils and no
 *   sensor). The pallet-leave fault for each seat trips on the pallet still there OR its escapement not retracted.
 *   13 alarms. Everything else as stamped. Then gates, deliver, stamp, cover note.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, rungList, rungText, newRung, programBody, getRoutine, putRungs, tagXml, replaceTagIn, countOf } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', H_ = D + '/_history', B = D + '/build-inputs', OUT = B + '/out';
const BASE = H_ + '/1163_Haemonetics_v0.18.2_2026-12-03.L5X';
const M = '1163_Haemonetics', JOB = '1163', VERSION = '0.18.3', SHORT = 'Dec 3';
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const PROG = 'TC_PalletPick';
const log = [];
const base = fs.readFileSync(BASE, 'utf8');
let x = base;
const replaceProgram = (name, body) => { const m = H.progRe(name).exec(x) || fail('program not found: ' + name); x = x.slice(0, m.index) + body + x.slice(m.index + m[0].length); };

// ═══ 1. TC_PalletPick ═══════════════════════════════════════════════════════
{
  let b = programBody(x, PROG) || fail(PROG);
  const oldAlarm = tagXml(b, 'Alarm'), oldList = tagXml(b, 'AlarmList');
  must(oldAlarm.includes('Dimensions="19"') && oldList.includes('Dimensions="19"'), 'Alarm / AlarmList [19] as stamped');
  const PREFIX = 'L2S11 Macaroni Load: ';
  must(oldAlarm.includes("'" + PREFIX + 'Waiting For Pallet At Far Pick'), 'alarm prefix');

  // timers of the sensorless escapements go
  const TIMERS = ['Upstream', 'Downstream', 'Queue'].flatMap((n) => ['Extended', 'Retracted'].map((d) => 'AlarmTimer' + (n === 'Queue' ? 'QueueEscapement' : 'Escapement' + n) + d));
  for (const t of TIMERS) { const old = tagXml(b, t) || fail('timer missing: ' + t); b = b.replace(old + '\n', ''); must(!tagXml(b, t), 'timer still there: ' + t); }

  const S = ['Upstream', 'Downstream'];
  const A = [];
  const keep = (msg) => ({ msg, keep: true });
  A.push(keep('Waiting For Pallet At Far Pick'), keep('Waiting For Pallet At Near Pick'));
  A.push(keep('Waiting For Lift Upstream To Raise'), keep('Waiting For Lift Downstream To Raise'), keep('Waiting For Lift Upstream To Lower'), keep('Waiting For Lift Downstream To Lower'));
  A.push({ msg: 'Waiting For Parts To Be Picked', rung: (i) => H.warnAlarm(i, 'XIC(Status.State[19])XIO(PartsPicked)MOVE(60000,Control.FaultTime)XIC(Status.TimeoutFlt)', 'AlarmONS.' + i) });
  for (const s of S) A.push({ msg: 'Parts Still In Pallet ' + s, rung: (i) => H.waitAlarm(i, [25], 5000, 'XIC(PartsInPallet' + s + ') XIO(Lockout' + s + ') XIO(DryRun' + s + ') ', 'AlarmONS.' + i) });
  A.push({ msg: 'Waiting For Process Position To Clear', rung: (i) => H.waitAlarm(i, [25], 5000, 'XIC(PalletAtProcessPositionUpstream) ', 'AlarmONS.' + i) });
  // Jason: after Status.TimeoutFlt, PalletAtPick{Side} NO or PickEscapement{Side}Retracted NC
  for (const [s, seat] of [['Upstream', 'Far'], ['Downstream', 'Near']]) A.push({ msg: 'Waiting For Pallet To Leave ' + seat + ' Pick', rung: (i) => H.waitAlarm(i, [28], 30000, '[XIC(PalletAtPick' + s + ') ,XIO(PickEscapement' + s + 'Retracted) ] ', 'AlarmONS.' + i) });
  A.push({ msg: 'Waiting For PNP Clear Of The Pick', rung: (i) => H.sealedAlarm(i, '[XIC(Status.State[13]) XIC(PickQueueEscapementExtended) ,XIC(Status.State[19]) XIC(PartsPicked) ] MOVE(30000,Control.FaultTime) XIC(Status.TimeoutFlt) XIO(PnpClear)', 'AlarmONS.' + i) });
  must(A.length === 13, 'alarm count ' + A.length);

  b = replaceTagIn(b, 'Alarm', H.alarmArrayTag('Alarm', PREFIX, A.map((a) => a.msg), 13));
  b = replaceTagIn(b, 'AlarmList', H.stringArrayTag('AlarmList', A.map((a) => a.msg), 13));

  const rungs = rungList(getRoutine(b, 'R20_Alarms') || fail('R20'));
  must(rungs.length === 22, 'R20 has 22 rungs as stamped: ' + rungs.length);
  const comment = (r) => ((/<Comment>\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(r) || [])[1] || '').trim();
  A.slice(0, 6).forEach((a, i) => must(comment(rungs[i]) === a.msg && rungText(rungs[i]).includes('Alarm[' + i + '].Active'), 'rung ' + i + ' as stamped'));
  for (let i = 6; i < 12; i++) must(/Escapement/.test(comment(rungs[i])) && /TON\(AlarmTimer/.test(rungText(rungs[i])), 'rung ' + i + ' is an escapement device fault');
  must(comment(rungs[19]) === 'Station Alarm Handler' && comment(rungs[20]) === 'Alarm/Warning Active Outputs', 'R20 tail as stamped');
  const fresh = A.map((a, i) => (a.keep ? rungs[i] : newRung(a.msg, a.rung(i))));
  b = putRungs(b, 'R20_Alarms', [...fresh, ...rungs.slice(19)]);

  for (let i = 0; i < 13; i++) must(countOf(b, 'OTE(Alarm[' + i + '].Active)') === 1 && countOf(b, 'ONS(AlarmONS.' + i + ')') === 1 && countOf(b, 'AlarmList[' + i + ']') === 1, 'alarm ' + i + ' wired once');
  must(!b.includes('Alarm[13]') && !b.includes('AlarmONS.13') && !/AlarmTimer(Queue)?Escapement/.test(b), 'nothing of 13+ or the escapement timers left');
  must([...b.matchAll(/MOVE\(1,Alarm\[(\d+)\]\.Severity\)/g)].map((m) => +m[1]).join() === '0,1,6', 'warnings 0, 1, 6');
  must(countOf(b, 'XIO(FaultReset)') === 10, 'ten sealed faults');
  must(b.replace(/\s+/g, ' ').includes('XIC(Status.TimeoutFlt) [XIC(PalletAtPickUpstream) ,XIO(PickEscapementUpstreamRetracted) ] ,XIC(Alarm[10].Active)'), 'alarm 10 form');
  must(b.replace(/\s+/g, ' ').includes('XIC(Status.TimeoutFlt) [XIC(PalletAtPickDownstream) ,XIO(PickEscapementDownstreamRetracted) ] ,XIC(Alarm[11].Active)'), 'alarm 11 form');
  replaceProgram(PROG, b);
  fs.mkdirSync(PROGDIR, { recursive: true });
  fs.writeFileSync(path.join(PROGDIR, PROG + '.xml'), b);
  log.push(PROG + ': 13 alarms - escapement device faults 6-11 and their six timers removed; Pallet To Leave Far / Near Pick = pallet still on the seat OR its escapement not retracted');
}
// proof: every other program and everything outside <Programs> stays as stamped
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((m) => m[1]);
  for (const n of names) if (n !== PROG) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  must(x.replace(/<Programs>[\s\S]*<\/Programs>/, '') === base.replace(/<Programs>[\s\S]*<\/Programs>/, ''), 'nothing outside the programs changed');
  log.push('untouched: ' + (names.length - 1) + ' programs and everything outside <Programs> byte-identical to the stamp');
}

// ═══ 2. write + gates ═══════════════════════════════════════════════════════
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
fs.mkdirSync(path.join(ROOT, 'generated/1163/out'), { recursive: true });
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE + ' (' + x.length + ' chars)');
for (const l of log) console.log('  - ' + l);
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, PROG + '.xml')]);
const lintLine = (lint.out.match(/shapeLint[^\n]*/) || [lint.out.trim().split('\n').pop()])[0];
console.log('- shape lint: ' + lintLine);
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--check']);
console.log('- state engine: ' + eng.out.trim().split('\n')[0]);
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', BASE, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict)) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW/i.test(l)).slice(0, 40).join('\n'));
const g = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (g.code === 0 ? 'pass' : 'FAIL') + ' - ' + g.out.trim().split('\n').pop());
must(/ 0 finding/.test(lintLine) && eng.code === 0 && /PASS/.test(verdict) && g.code === 0, 'a gate failed; nothing delivered');
if (DRY) { console.log('--dry: nothing delivered'); process.exit(0); }

// ═══ 3. deliver + stamp ═════════════════════════════════════════════════════
fs.copyFileSync(OUTFILE, D + '/' + M + '.L5X');
fs.copyFileSync(OUTFILE, H_ + '/' + M + '_v' + VERSION + '_' + ISO + '.L5X');
fs.copyFileSync(OUTFILE.replace(/\.L5X$/, '.validate.json'), D + '/' + M + '.validate.json');
console.log('delivered ' + D + '/' + M + '.L5X, stamped _v' + VERSION + '_' + ISO);

// ═══ 4. cover note ══════════════════════════════════════════════════════════
{
  const rep = (s, a, b, what) => { must(s.split(a).length === 2, 'anchor not found once: ' + what); return s.replace(a, () => b); };
  const headF = OUT + '/' + JOB + '_CoverNote_head.html', backF = OUT + '/' + JOB + '_CoverNote_back.html', frontF = OUT + '/' + JOB + '_CoverNote_front.html', metaF = OUT + '/' + JOB + '_CoverNote_meta.json';
  let h = fs.readFileSync(headF, 'utf8'), bk = fs.readFileSync(backF, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = h.replace(/<\/table>\r?\n<h2>What I was given<\/h2>/, '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td><b>TC_PalletPick alarms as Jason ruled on 0.18.2.</b> The six escapement device faults and their timers are gone &ndash; the escapements have no sensors, and a device with coils and no sensor gets no fault (the Oct 19 rule). Waiting For Pallet To Leave Far / Near Pick trips on the pallet still on its seat OR its escapement not retracted, one rung per seat. 13 alarms; one program changed by <code>scripts/apply1163_v0183.cjs</code>, the other 44 byte-identical to 0.18.2; shape checker 0, import simulation PASS, regression pass.</td><td>Jason, ' + SHORT + ': &ldquo;Devices that do not have sensors do not get cylinder faults. Alarms 6-11 must be removed. Alarms 16 and 17 must be reformatted. After Status.TimeoutFlt, PalletAtPickUpstream NO OR PickEscapementUpstreamRetracted NC for alarm 16. 17 follows same format.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>');
    must(h.includes('<tr><td>' + VERSION + '</td>'), 'head row');
  }
  bk = rep(bk, 'TC_PalletPick fault times (Dec 3): escapement timers 5 s (the lift value); parts still in a pallet', 'TC_PalletPick fault times (Dec 3): parts still in a pallet', 'ask 70');
  bk = rep(bk, 'pallets leaving the seats 30 s; PNP clear 30 s', 'a pallet leaving its seat or its escapement not retracting 30 s; PNP clear 30 s', 'ask 70 b');
  const tc = meta[PROG] || fail('meta');
  tc.notes = rep(tc.notes, 'everything else is a sealed fault - lift and escapement moves 5 s, parts still in a pallet and the process position 5 s, each pallet leaving its seat 30 s, PNP clear 30 s.', 'everything else is a sealed fault - lift moves 5 s, parts still in a pallet and the process position 5 s, each pallet leaving its seat or its escapement not retracting 30 s, PNP clear 30 s; the sensorless escapements have no fault of their own.', 'meta notes');
  fs.writeFileSync(headF, h); fs.writeFileSync(backF, bk); fs.writeFileSync(metaF, JSON.stringify(meta, null, 2) + '\n');
  const cfg = JSON.parse(fs.readFileSync(B + '/intake.json', 'utf8'));
  const html = OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.html';
  const s = run(['scripts/sequenceOfOperation.cjs', D + '/' + M + '.L5X', '--out', html, '--head', headF, '--meta', metaF, '--front', frontF, '--back', backF, '--foot', 'If a device or step is wrong, fix the code, not this sheet.', '--programs', cfg.programs, '--title', cfg.title, '--subtitle', 'Cover note and sequence of operation - v' + VERSION]);
  console.log(s.out.trim().split('\n').slice(-1).join('\n')); must(s.code === 0, 'sequenceOfOperation');
  const docx = D + '/' + M + '_CoverNote.docx';
  const w = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (B + '/w8_convert.ps1').replace(/\//g, '\\'), '-Html', html.replace(/\//g, '\\'), '-Docx', docx.replace(/\//g, '\\'), '-Pdf', (OUT + '/' + JOB + '_CoverNote_v' + VERSION + '.pdf').replace(/\//g, '\\')], { encoding: 'utf8' });
  const wout = (w.stdout || '') + (w.stderr || '');
  console.log(wout.trim().split('\n').slice(-2).join('\n'));
  must(/saved /.test(wout), 'cover note conversion failed (is Word open?)');
  fs.copyFileSync(docx, H_ + '/' + M + '_CoverNote_v' + VERSION + '_' + ISO + '.docx');
  console.log('cover note stamped _v' + VERSION + '_' + ISO + '\ndone: v' + VERSION);
}
