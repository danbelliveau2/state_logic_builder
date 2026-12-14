#!/usr/bin/env node
'use strict';
/**
 * applyMovingAverage.cjs — bring an L5X to MovingAverage 1.1 (Jason, 2026-12-14: 1.0 read 0.0747 with Input 1.0, WindowSize 10):
 *   1.0 kept a running Sum and a Count that never fell, so a WindowSize change left stale samples and a too-large divisor in
 *   the average for good, and the REAL sum drifted. 1.1 sums the buffer every call and restarts on a WindowSize change.
 *   Two new local tags (LastWindowSize INT, i DINT): every instance tag's L5K image takes ",0,0" before its closing bracket.
 *
 *   node scripts/applyMovingAverage.cjs <in.L5X> [--out <out.L5X>] [--check]
 *   --check  report only (exit 1 when the file is behind)
 *
 *   const { upgrade, isCurrent } = require('./applyMovingAverage.cjs');   // applyStateEngine.cjs chains it
 *
 * Source of truth: plc-reference/standard/aoi/MovingAverage.L5X. Works on a controller file or a program export (tags only).
 */
const fs = require('fs');
const path = require('path');

const STD = path.join(__dirname, '..', 'plc-reference', 'standard', 'aoi', 'MovingAverage.L5X');
const AOI_RE = /<AddOnInstructionDefinition [^>]*Name="MovingAverage"[^>]*>[\s\S]*?<\/AddOnInstructionDefinition>/;
const TAG_RE = /<Tag [^>]*DataType="MovingAverage"[^>]*>[\s\S]*?<\/Tag>/g;
const OLD_TAIL = /\]\]\]\]>/;                       // ...buffer],struct]  then ]]> of the CDATA (1.0 image)
const NEW_TAIL = /\],-?\d+,-?\d+\]\]\]>/;            // ...buffer],LastWindowSize,i]  (1.1 image)
const logic = (s) => s.replace(/\s(EditedDate|SoftwareRevision|Use)="[^"]*"/g, '').replace(/<Dependencies>[\s\S]*?<\/Dependencies>/, '').replace(/\s+/g, ' ').replace(/\s+>/g, '>').replace(/> </g, '><').trim();

function stdAoi() {
  const m = fs.readFileSync(STD, 'utf8').match(AOI_RE);
  if (!m) throw new Error('applyMovingAverage: standard AOI not found at ' + STD);
  return m[0].replace(' Use="Target"', '');
}

/** The standard's description, revision note, parameters, locals and routines under the FILE's own open tag (its CreatedBy,
 *  SoftwareRevision and attribute wrapping stay as Studio wrote them) with the standard's Revision and EditedDate; the
 *  export-only <Dependencies> block is dropped (Studio drops it on save; it only churned the diff - Jason, 2026-12-14). */
function spliceAoi(cur, std) {
  const OPEN = /<AddOnInstructionDefinition [^>]*>/;
  const rev = (std.match(/ Revision="([^"]*)"/) || [])[1], date = (std.match(/EditedDate="([^"]*)"/) || [])[1];
  const open = cur.match(OPEN)[0].replace(/ Revision="[^"]*"/, ' Revision="' + rev + '"').replace(/EditedDate="[^"]*"/, 'EditedDate="' + date + '"');
  const EOL = /\r\n/.test(cur) ? '\r\n' : '\n';   // the file's line ending (Studio exports CRLF; the standard copies are LF)
  return std.replace(OPEN, () => open).replace(/\r?\n<Dependencies>[\s\S]*?<\/Dependencies>/, '').replace(' Use="Target"', '').replace(/\r?\n/g, EOL);
}

/** true when the AOI (if present) carries the 1.1 locals and every instance tag has the 1.1 image */
function isCurrent(xml) {
  const aoi = (xml.match(AOI_RE) || [])[0];
  if (aoi && !/LocalTag Name="LastWindowSize"/.test(aoi)) return false;
  return (xml.match(TAG_RE) || []).every((t) => NEW_TAIL.test(t));
}

/** Upgrade one L5X string. Returns { xml, report }. */
function upgrade(src) {
  const fail = (m) => { throw new Error('applyMovingAverage: ' + m); };
  let x = src;
  const report = { aoi: 'absent', tags: 0, tagsCurrent: 0 };
  const cur = (x.match(AOI_RE) || [])[0];
  if (cur) {
    const std = stdAoi();
    if (logic(cur) === logic(std)) report.aoi = 'current';
    else {
      const shape = (s) => (s.match(/<(?:Parameter|LocalTag) Name="[^"]+"[^>]*DataType="[^"]+"/g) || []).map((m) => m.replace(/\s(Required|Visible|ExternalAccess)="[^"]*"/g, '')).join('|');
      const old = /LocalTag Name="LastWindowSize"/.test(cur);
      if (old && shape(cur) !== shape(std)) fail('AOI parameters or local tags differ from the standard beyond the 1.1 shape');
      x = x.replace(AOI_RE, () => spliceAoi(cur, std));
      report.aoi = 'replaced (' + ((cur.match(/Revision="([^"]+)"/) || [])[1] || '?') + ' -> ' + ((std.match(/Revision="([^"]+)"/) || [])[1] || '?') + ')';
    }
  }
  x = x.replace(TAG_RE, (tag) => {
    if (NEW_TAIL.test(tag)) { report.tagsCurrent++; return tag; }
    if ((tag.match(/\]\]\]\]>/g) || []).length !== 1) fail('instance tag image not recognised: ' + tag.split('\n')[0]);
    report.tags++;
    return tag.replace(OLD_TAIL, '],0,0]]]>');
  });
  return { xml: x, report };
}

module.exports = { upgrade, isCurrent, spliceAoi };

if (require.main === module) {
  const args = process.argv.slice(2);
  const inFile = args.find((a) => !a.startsWith('--'));
  const outIdx = args.indexOf('--out');
  const outFile = outIdx >= 0 ? args[outIdx + 1] : inFile;
  const checkOnly = args.includes('--check');
  if (!inFile) { console.error('usage: node scripts/applyMovingAverage.cjs <in.L5X> [--out <out.L5X>] [--check]'); process.exit(2); }
  const src = fs.readFileSync(inFile, 'utf8');
  let r;
  try { r = upgrade(src); } catch (e) { console.error(e.message); process.exit(1); }
  const behind = r.xml !== src;
  console.log(`${path.basename(inFile)}: MovingAverage AOI ${r.report.aoi}; instance tags widened ${r.report.tags} (current ${r.report.tagsCurrent})`);
  if (checkOnly) process.exit(behind ? 1 : 0);
  if (behind) { fs.writeFileSync(outFile, r.xml); console.log('written ' + outFile); } else console.log('already current, nothing written');
}
