#!/usr/bin/env node
'use strict';
/**
 * fixExamplesSingleCycle.cjs — the ungated SingleCycle unlatch rung (Jason, 2026-12-16, 1163 0.34 / template V5.3.4) on the files that still
 *   carried the gated form: the share Examples S05_ServoPNP, S08_FanucRobotPNP, S10_FlexFeedRobot (and their byte-identical repo copies in
 *   plc-reference/standard and plc-reference/verified) and the 2UP Linear Indexer delivery (seven rungs: S01 / S11 / S12 A and B, StateMachine).
 *   Before writing, each share file is snapshotted to the local reviewed-snapshots store (never the repo, never the X drive - Jason, 2026-09-09);
 *   the 2UP delivery also gets a _history stamp of the pre-fix file (delivery convention).
 * Guard per file: every OTU(SingleCycle) rung is the gated form before and the ungated form after; only those rungs change; rung count unchanged.
 *   node scripts/fixExamplesSingleCycle.cjs [--dry]
 */
const fs = require('fs');
const path = require('path');
const { fail, must, rungList, rungText } = require('./lib/l5xBuild.cjs');

const ROOT = path.join(__dirname, '..');
const SHARE = 'X:/Electrical Dept/SDC Engineer';
const SNAP = 'C:/Users/jperry/.claude/projects/C--SDC-SLB-Development-state-logic-builder/reviewed-snapshots';
const ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const count = (s, sub) => s.split(sub).length - 1;

const GATED = /^XIC\(SingleCycle\)\[XIO\(AutoIdle\) XIO\(HMI_LocalManualOverride\) ,(XIO\(\\(?:L2_)?Tracking\.p_Data\.Station\[StaNum\]\.OpStatus\.SingleCycle[AB]?\) ?)+,XIC\(q_AlarmActive\) ,XIC\(Status\.State\[4\]\) ONS\(ONS\.\d+\) \]OTU\(SingleCycle\);$/;
const UNGATED = /^\[XIO\(AutoIdle\) XIO\(HMI_LocalManualOverride\) ,(XIO\(\\(?:L2_)?Tracking\.p_Data\.Station\[StaNum\]\.OpStatus\.SingleCycle[AB]?\) ?)+,XIC\(q_AlarmActive\) ,XIC\(Status\.State\[4\]\) ONS\(ONS\.\d+\) \]OTU\(SingleCycle\);$/;
const setText = (r, t) => r.replace(/(<Text>\r?\n<!\[CDATA\[)[\s\S]*?(\]\]>\r?\n<\/Text>)/, (m, p, q) => p + t + q);

// share file, repo copy (same bytes), snapshot path, expected rung count, optional _history stamp
const FILES = [
  { share: SHARE + '/Examples/Servo PNP/S05_ServoPNP.L5X', repo: path.join(ROOT, 'plc-reference/standard/S05_ServoPNP.L5X'), snap: SNAP + '/Examples/Servo PNP/S05_ServoPNP__reviewed-' + ISO + '.L5X', want: 1 },
  { share: SHARE + '/Examples/Fanuc Robot PNP/S08_FanucRobotPNP.L5X', repo: path.join(ROOT, 'plc-reference/verified/S08_FanucRobotPNP.L5X'), snap: SNAP + '/Examples/Fanuc Robot PNP/S08_FanucRobotPNP__reviewed-' + ISO + '.L5X', want: 1 },
  { share: SHARE + '/Examples/SDC Flex Feeder Primary/S10_FlexFeedRobot.L5X', repo: path.join(ROOT, 'plc-reference/verified/S10_FlexFeedRobot.L5X'), snap: SNAP + '/Examples/SDC Flex Feeder Primary/S10_FlexFeedRobot__reviewed-' + ISO + '.L5X', want: 1 },
  { share: SHARE + '/Deliveries/2UP Linear Indexer/SoftwareStandardization2UP.L5X', repo: null, snap: SNAP + '/Deliveries/2UP Linear Indexer/SoftwareStandardization2UP__reviewed-' + ISO + '.L5X', want: 7, stamp: SHARE + '/Deliveries/2UP Linear Indexer/_history/SoftwareStandardization2UP_2026-10-05_pre-SingleCycle-fix.L5X' },
];

let edits = 0;
for (const f of FILES) {
  const src = fs.readFileSync(f.share, 'utf8');
  if (f.repo) must(fs.readFileSync(f.repo, 'utf8') === src, path.basename(f.share) + ': repo copy equals the share file');
  const rungs = rungList(src).filter((r) => /OTU\(SingleCycle\)/.test(rungText(r)));
  must(rungs.length === f.want, path.basename(f.share) + ': ' + f.want + ' unlatch rungs, got ' + rungs.length);
  let x = src;
  // per program: sibling programs (2UP A / A) carry byte-identical rungs, so the swap runs inside each program body
  const progs = [...src.matchAll(/<Program\b[^>]*?\sName="([^"]+)"[\s\S]*?<\/Program>/g)].map((m) => m[0]);
  must(progs.length >= 1, 'programs found');
  for (const body of progs) {
    const mine = rungList(body).filter((r) => /OTU\(SingleCycle\)/.test(rungText(r)));
    if (!mine.length) continue;
    let p = body;
    for (const r of mine) {
      const t = rungText(r);
      must(GATED.test(t), path.basename(f.share) + ': not the gated form: ' + t);
      const fixed = setText(r, t.replace(/^XIC\(SingleCycle\)/, ''));
      must(UNGATED.test(rungText(fixed)), 'fixed rung is the ungated form');
      must(count(p, r) === 1, 'rung occurs once in its program');
      p = p.replace(r, () => fixed);
    }
    must(count(x, body) === 1, 'program body occurs once');
    x = x.replace(body, () => p);
  }
  must(rungList(x).length === rungList(src).length, 'rung count unchanged');
  must(count(x, 'XIC(SingleCycle)[XIO(AutoIdle)') === 0, 'no gated rung left');
  const a = rungList(src), b = rungList(x);
  must(a.filter((r, i) => r !== b[i]).length === rungs.length, 'only the unlatch rungs differ');
  const noText = (s) => s.replace(/<Text>[\s\S]*?<\/Text>/g, '');
  must(noText(src) === noText(x), 'nothing but rung text changed');
  console.log(path.basename(f.share) + ': ' + rungs.length + ' rung(s) ungated' + (f.repo ? ' (share + repo copy)' : ''));
  edits += rungs.length;
  if (DRY) continue;
  fs.mkdirSync(path.dirname(f.snap), { recursive: true });
  if (!fs.existsSync(f.snap)) fs.copyFileSync(f.share, f.snap);
  if (f.stamp) { fs.mkdirSync(path.dirname(f.stamp), { recursive: true }); if (!fs.existsSync(f.stamp)) fs.copyFileSync(f.share, f.stamp); }
  fs.writeFileSync(f.share, x);
  if (f.repo) fs.writeFileSync(f.repo, x);
}
must(edits === 10, 'ten rungs in all, got ' + edits);
console.log((DRY ? '--dry: nothing written; ' : 'written; ') + edits + ' rungs across ' + FILES.length + ' files');
