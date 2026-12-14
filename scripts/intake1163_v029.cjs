#!/usr/bin/env node
'use strict';
/**
 * intake1163_v029.cjs — the document side of 1163 v0.29 (Jason's 2026-12-14 whole-project return of 0.28, taken in as is):
 * L2_S10 / L2_S14 CoilStarted{Side} now unlatches on SpikeGripper{Side}Opened alone (0.26 had state 43 in parallel).
 *   - playbook held-part latch rule rewritten (it said state OR bit; Jason has removed the state three times)
 *   - cover note meta (S10 / S14 recovery note, S03 HoldingTube note stale since 0.27) and ask 121 (the latches that still carry a state)
 *   - recovery document script to 0.29 (regenerate with node scripts/doc1163_s10_recovery.cjs)
 *   - today's lesson line: HoldingCap lives in L2_S06-S09, not S04
 * Then: node scripts/returnIntake.cjs --job 1163 --returned <file> --version 0.29 --base 0.28 --quote .. --row ..
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163/build-inputs/out';
const LESSONS = 'X:/Electrical Dept/SDC Engineer/Lessons/jperry/lessons.md';

const fail = (m) => { console.error('FAIL: ' + m); process.exit(1); };
const rep1 = (s, from, to, what) => { const i = s.indexOf(from); if (i < 0) fail('not found: ' + what); if (s.indexOf(from, i + 1) >= 0) fail('not unique: ' + what); return s.slice(0, i) + to + s.slice(i + from.length); };
const repAll = (s, from, to, what, n) => { const k = s.split(from).length - 1; if (k !== n) fail(what + ': expected ' + n + ' got ' + k); return s.split(from).join(to); };
const patch = (f, fn) => { const a = fs.readFileSync(f, 'utf8'); const b = fn(a); if (a === b) fail('no change ' + f); fs.writeFileSync(f, b); console.log('patched ' + f); };

// lesson line of today: HoldingCap is in L2_S06-S09
patch(LESSONS, (s) => rep1(s,
  'L2_S04_SpikePNP HoldingPart (43) / HoldingCap (31) and L2_S11 HoldingPart (31) still carry the state branch - ask 121.',
  'L2_S04_SpikePNP HoldingPart (43), L2_S06-S09 SoftCapGripper HoldingCap (31) and L2_S11_MacaroniLoadPNP HoldingPart (31) still carry the state branch - ask 121.', 'lesson line'));

// playbook: the held-part latch rule
patch(path.join(ROOT, 'docs/sdc-engineer/PLAYBOOK.md'), (s) => rep1(s,
  '- A held-part latch (HoldingPart, HoldingCap, PartLoaded, CoilStarted) unlatches on the open state OR the gripper opened bit in parallel - `[XIC(Status.State[31]) ,XIC(Gripper{Side}Opened) ] OTU(HoldingPart{Side})`; a state after the open is never the unlatch (the held close branch and the open command would both be on).',
  '- A held-part latch (HoldingPart, HoldingTube, HoldingCap, CoilStarted) unlatches on the gripper opened bit ALONE - `[XIC(Status.State[13]) XIC(Work{Side}) OTL(HoldingPart{Side}) ,XIC(Gripper{Side}Opened) OTU(HoldingPart{Side}) ]`; never a state in the unlatch branch, alone or in parallel with the bit (Jason removed the state on S21 HoldingA Dec 8, S03 HoldingTube 0.27, S10 / S14 CoilStarted 0.29). Before delivery grep every `OTU(Holding` / `OTU(CoilStarted` rung for `Status.State[`.', 'playbook latch rule'));

// cover note meta: S10 / S14 recovery note, S03 HoldingTube note (stale since 0.27)
patch(OUT + '/1163_CoverNote_meta.json', (s) => {
  s = repAll(s, 'CoilStarted{Side} latched at 13, cleared at 43 or on the spike gripper opened bit, holds Work{Side}',
    'CoilStarted{Side} latched at 13, cleared on the spike gripper opened bit alone (0.29), holds Work{Side}', 'S10 / S14 recovery note', 2);
  s = rep1(s, 'HoldingTube per side survives every stop and is cleared at 43 or when the gripper opens',
    'HoldingTube per side survives every stop and is cleared when the gripper opens (0.27)', 'S03 HoldingTube note');
  JSON.parse(s);
  return s;
});

// cover note back: ask 121
patch(OUT + '/1163_CoverNote_back.html', (s) => {
  const row120 = s.match(/<tr><td>120<\/td>.*?<\/tr>\n/); if (!row120) fail('ask 120 row');
  if (s.includes('<tr><td>121</td>')) fail('ask 121 already there');
  return s.replace(row120[0], row120[0] +
    '<tr><td>121</td><td>The coilers\u2019 <code>CoilStarted{Side}</code> now unlatches on the spike gripper opened bit alone (0.29). <code>L2_S04_SpikePNP</code> HoldingPart (state 43), <code>L2_S06</code>&ndash;<code>S09</code> HoldingCap (31) and <code>L2_S11_MacaroniLoadPNP</code> HoldingPart (31) still unlatch on the state in parallel with the bit &ndash; say if they take the same form.</td><td>Jason</td></tr>\n');
});

// recovery document script -> 0.29
patch(path.join(ROOT, 'scripts/doc1163_s10_recovery.cjs'), (s) => {
  s = rep1(s, "VERSION = '0.26.1'", "VERSION = '0.29'", 'VERSION');
  s = rep1(s, 'Coil Recovery (v0.26.1)</title>', 'Coil Recovery (v0.29)</title>', 'title');
  s = rep1(s, '<p class="sub">v0.26.1, Dec 11 2026 &middot;', '<p class="sub">v0.29, Dec 14 2026 &middot;', 'sub');
  s = rep1(s, "c('OTL') + ' at 13 (spike gripper confirmed closed), ' + c('OTU') + ' at 43 or ' + c('SpikeGripper{Side}Opened') + ' (S04 HoldingPart form)'",
    "c('OTL') + ' at 13 (spike gripper confirmed closed), ' + c('OTU') + ' on ' + c('SpikeGripper{Side}Opened') + ' alone (0.29; 0.26 had 43 in parallel)'", 'R03 CoilStarted row');
  s = rep1(s, '<p>0.26.1 (Jason&rsquo;s answers on 0.26):',
    '<p>0.29 (Jason, Dec 14): <code>CoilStarted{Side}</code> unlatches on <code>SpikeGripper{Side}Opened</code> alone; the state 43 branch is gone (one rung per side per coiler, nothing else moved). A held-part latch never unlatches on a state.</p>\n<p>0.26.1 (Jason&rsquo;s answers on 0.26):', '0.29 paragraph');
  return s;
});
console.log('done: now node scripts/doc1163_s10_recovery.cjs, then returnIntake 0.29');
