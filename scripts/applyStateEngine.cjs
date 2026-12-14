'use strict';
// Bring an L5X up to the current State_Engine_128Max standard, 5.2 (2026-12-14: StateDurationHistory[i] is the ms of
// StateHistory[i]; 5.1 verified 2026-11-13; 5.0 was 2026-10-26):
//   - a pre-5.0 or 5.0 file: replaces the AOI and the StateLogicStatus UDT with the 5.0 standard, widens every
//     StateLogicStatus tag and AOI instance tag to the 5.0 data image, then applyDurationHistory.cjs takes it to 5.2
//     (CurrentStateDuration instead of StateDuration[128], StateDurationHistory DINT[10] per program, 5-arg call)
//   - a 5.1 / 5.2 file: AOI and UDT compared with the 5.2 standard, replaced only when the logic differs
//   - replaces the standard AOIs the dial template owns (LightControl, Jason 2026-11-03) when their logic differs
//   - MovingAverage 1.1 (2026-12-14): AOI replaced and every instance tag widened - applyMovingAverage.cjs
// Source of truth: plc-reference/standard/aoi/{State_Engine_128Max,StateLogicStatus,MovingAverage}.L5X (the _v5.0 copies
//   are the widening step's image) and plc-reference/training-material/SDC Standard Templates/SoftwareStandardization.L5X
//
// usage: node scripts/applyStateEngine.cjs <in.L5X> [--out <out.L5X>] [--check]
//   --check  report only, write nothing (exit 1 when the file is behind the standard)

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const inFile = args.find(a => !a.startsWith('--'));
const outIdx = args.indexOf('--out');
const outFile = outIdx >= 0 ? args[outIdx + 1] : inFile;
const checkOnly = args.includes('--check');
if (!inFile) { console.error('usage: node scripts/applyStateEngine.cjs <in.L5X> [--out <out.L5X>] [--check]'); process.exit(2); }

const { upgrade, isCurrent } = require('./applyDurationHistory.cjs');

let xml = fs.readFileSync(inFile, 'utf8');
const on51 = isCurrent(xml);   // already 5.1: compare with the 5.1 standard; otherwise bring to 5.0 first, then upgrade

const STD = path.join(__dirname, '..', 'plc-reference', 'standard', 'aoi');
const stdAoiFile = fs.readFileSync(path.join(STD, on51 ? 'State_Engine_128Max.L5X' : 'State_Engine_128Max_v5.0.L5X'), 'utf8');
const stdUdtFile = fs.readFileSync(path.join(STD, on51 ? 'StateLogicStatus.L5X' : 'StateLogicStatus_v5.0.L5X'), 'utf8');

const AOI_RE = /<AddOnInstructionDefinition [^>]*Name="State_Engine_128Max"[^>]*>[\s\S]*?<\/AddOnInstructionDefinition>/;
const UDT_RE = /<DataType [^>]*Name="StateLogicStatus"[^>]*>[\s\S]*?<\/DataType>/;

const stdAoi = (stdAoiFile.match(AOI_RE) || [])[0];
const stdUdt = (stdUdtFile.match(UDT_RE) || [])[0];
if (!stdAoi || !stdUdt) { console.error('standard AOI/UDT not found under ' + STD); process.exit(2); }
const noTarget = s => s.replace(' Use="Target"', '');

const ZEROS = Array(128).fill('0').join(',');
const DEC_ARRAY = '<ArrayMember Name="StateDuration" DataType="DINT" Dimensions="128" Radix="Decimal">\n'
  + Array.from({ length: 128 }, (_, i) => `<Element Index="[${i}]" Value="0"/>`).join('\n')
  + '\n</ArrayMember>';

const report = { aoi: 'absent', udt: 'absent', statusTags: 0, statusTagsCurrent: 0, engineTags: 0, engineTagsCurrent: 0, upgrade: on51 ? '5.2' : '' };

// 1. AOI definition
if (AOI_RE.test(xml)) {
  const cur = xml.match(AOI_RE)[0];
  const curDate = (cur.match(/EditedDate="([^"]+)"/) || [])[1];
  const stdDate = (stdAoi.match(/EditedDate="([^"]+)"/) || [])[1];
  // Same logic = current. A project re-saved in Studio re-stamps EditedDate / SoftwareRevision and drops the export-only
  // <Dependencies> block (1163, 2026-10-30: every export since v0.2 carries Jason's 14:49 copy of the 13:47 standard).
  const logic = s => s.replace(/\s(EditedDate|SoftwareRevision|Use)="[^"]*"/g, '').replace(/<Dependencies>[\s\S]*?<\/Dependencies>/, '').replace(/\s+/g, ' ').replace(/\s+>/g, '>').replace(/> </g, '><').trim();
  if (curDate === stdDate) report.aoi = 'current';
  else if (logic(cur) === logic(stdAoi)) report.aoi = `current (same logic, Studio re-stamped ${curDate})`;
  else { xml = xml.replace(AOI_RE, () => require('./applyMovingAverage.cjs').spliceAoi(cur, stdAoi)); report.aoi = `replaced (${curDate} -> ${stdDate})`; }   // logic under the file's own header, no Dependencies block
}

// 1b. Standard AOIs whose source of truth is the dial template (Jason, 2026-11-03: "The LightControl AOI was also
//     updated" - V5.3 resets the horn counter when the fault clears). Logic-only changes: parameters and local tags must
//     match, or the instance tag data image would be wrong and the file is left alone with a warning.
const TEMPLATE = path.join(__dirname, '..', 'plc-reference', 'training-material', 'SDC Standard Templates', 'SoftwareStandardization.L5X');
const TEMPLATE_AOIS = ['LightControl'];
report.templateAois = [];
{
  const tpl = fs.readFileSync(TEMPLATE, 'utf8');
  const logic = s => s.replace(/\s(EditedDate|SoftwareRevision|Use)="[^"]*"/g, '').replace(/<Dependencies>[\s\S]*?<\/Dependencies>/, '').replace(/\s+/g, ' ').replace(/\s+>/g, '>').replace(/> </g, '><').trim();
  const shape = s => (s.match(/<(?:Parameter|LocalTag) Name="[^"]+"[^>]*DataType="[^"]+"/g) || []).map(m => m.replace(/\s(Required|Visible|Description|ExternalAccess)="[^"]*"/g, '')).join('|');
  for (const name of TEMPLATE_AOIS) {
    const re = new RegExp('<AddOnInstructionDefinition [^>]*Name="' + name + '"[^>]*>[\\s\\S]*?</AddOnInstructionDefinition>');
    const std = (tpl.match(re) || [])[0];
    if (!std) { console.warn(name + ' not in the template ' + TEMPLATE); continue; }
    const cur = (xml.match(re) || [])[0];
    if (!cur) { report.templateAois.push(name + ' absent'); continue; }
    const curDate = (cur.match(/EditedDate="([^"]+)"/) || [])[1], stdDate = (std.match(/EditedDate="([^"]+)"/) || [])[1];
    if (curDate === stdDate || logic(cur) === logic(std)) { report.templateAois.push(name + ' current'); continue; }
    if (shape(cur) !== shape(std)) { console.warn(name + ': parameters or local tags differ from the template - instance data would need rebuilding, left alone'); report.templateAois.push(name + ' SHAPE DIFFERS'); continue; }
    xml = xml.replace(re, () => noTarget(std));
    report.templateAois.push(name + ` replaced (${curDate} -> ${stdDate})`);
  }
}

// 1c. MovingAverage 1.1 (Jason, 2026-12-14: 1.0 read 0.0747 with Input 1.0): the AOI replaced from
//     plc-reference/standard/aoi/MovingAverage.L5X and every instance tag widened for its two new locals - applyMovingAverage.cjs
{
  const { upgrade: upgradeMovingAverage } = require('./applyMovingAverage.cjs');
  let r;
  try { r = upgradeMovingAverage(xml); } catch (e) { console.error(e.message); process.exit(1); }
  xml = r.xml;
  report.movingAverage = r.report;
}

// 2. UDT
if (UDT_RE.test(xml)) {
  const cur = xml.match(UDT_RE)[0];
  if (/Member Name="(StateDuration|CurrentStateDuration)"/.test(cur)) report.udt = 'current';
  else { xml = xml.replace(UDT_RE, () => noTarget(stdUdt)); report.udt = 'replaced'; }
}

// 3. Tags of type StateLogicStatus (program Status tags, any InOut/Public copies)
xml = xml.replace(/<Tag [^>]*DataType="StateLogicStatus"[^>]*>[\s\S]*?<\/Tag>/g, tag => {
  if (/Name="(StateDuration|CurrentStateDuration)"/.test(tag)) { report.statusTagsCurrent++; return tag; }
  if (/Dimensions=/.test(tag.split('\n')[0])) { console.warn('array of StateLogicStatus not handled: ' + tag.split('\n')[0]); return tag; }
  let t = tag.replace(/\],(-?\d+),(-?\d+)\]\]\]>/, (m, p, q) => `],${p},${q},[${ZEROS}]]]]>`);
  t = t.replace(/(<DataValueMember Name="TransitionTimerDone" DataType="BOOL" Value="0"\/>)\r?\n<\/Structure>/, `$1\n${DEC_ARRAY}\n</Structure>`);
  if (t === tag) { console.warn('StateLogicStatus tag data not recognised: ' + tag.split('\n')[0]); return tag; }
  report.statusTags++;
  return t;
});

// 4. AOI instance tags (localStatus is the 6th element of the L5K: [EnableIn,[timer],i,prev,[timer],[status],size])
xml = xml.replace(/<Tag [^>]*DataType="State_Engine_128Max"[^>]*>[\s\S]*?<\/Tag>/g, tag => {
  // localStatus is [[128 bools],PreviousState,bits(,[128 durations])] followed by HistoryArraySize (5.0),
  // or [[128 bools],PreviousState,bits,CurrentStateDuration] followed by HistoryArraySize,DurationArraySize (5.1)
  if (/\],-?\d+,-?\d+,\[[-\d,\s]*\]\],-?\d+\]\]\]>/.test(tag) || /\],-?\d+,-?\d+,-?\d+\],-?\d+,-?\d+\]\]\]>/.test(tag)) { report.engineTagsCurrent++; return tag; }
  const t = tag.replace(/\],(-?\d+),(-?\d+)\],(-?\d+)\]\]\]>/, (m, p, q, s) => `],${p},${q},[${ZEROS}]],${s}]]]>`);
  if (t === tag) { console.warn('State_Engine_128Max tag data not recognised: ' + tag.split('\n')[0]); return tag; }
  report.engineTags++;
  return t;
});

// 5. 5.0 -> 5.1 (StateDuration[128] -> CurrentStateDuration + StateDurationHistory per program); a 5.1 file skips this
if (!on51) {
  let r;
  try { r = upgrade(xml); } catch (e) { console.error(e.message); process.exit(1); }
  xml = r.xml;
  report.upgrade = `5.0 -> 5.1 (${r.report.statusTags} programs)`;
}

// 5b. A 5.1 file may still carry programs built without the per-program history (1163 v0.15: the six S12 / S13 programs shipped
//     without the StateDurationHistory tag and the fifth argument - Jason, 2026-11-16). Add both per program, nothing else.
report.programs51 = 0;
if (on51) {
  const CALL_OLD = 'State_Engine_128Max(StateEngine,Control,Status,StateHistory);', CALL_NEW = 'State_Engine_128Max(StateEngine,Control,Status,StateHistory,StateDurationHistory);';
  xml = xml.replace(/<Program\b[^>]*>[\s\S]*?<\/Program>/g, (prog) => {
    if (!/State_Engine_128Max\(/.test(prog)) return prog;
    // a program that already passes its own DINT[10] as the fifth argument is on 5.1 whatever it named the tag (1163 v0.15 returned:
    // Jason typed StateHistoryDuration in one program); say so, leave it to the job's apply script to rename
    const own = /State_Engine_128Max\(StateEngine,Control,Status,StateHistory,([A-Za-z_][A-Za-z0-9_]*)\)/.exec(prog);
    if (own && own[1] !== 'StateDurationHistory' && new RegExp('<Tag Name="' + own[1] + '" TagType="Base" DataType="DINT" Dimensions="10"').test(prog)) {
      console.warn(((prog.match(/<Program Name="([^"]+)"/) || [])[1] || "?") + ': fifth argument is ' + own[1] + ', not StateDurationHistory - on 5.1, rename it');
      return prog;
    }
    let p = prog, changed = false;
    if (!/<Tag Name="StateDurationHistory" /.test(p)) {
      const m = /<Tag Name="StateHistory" TagType="Base" DataType="SINT" Dimensions="10"[^>]*>[\s\S]*?<\/Tag>/.exec(p);
      if (!m) { console.warn('no StateHistory tag to derive StateDurationHistory from: ' + prog.split('\n')[0]); return prog; }
      const dur = m[0].replace('<Tag Name="StateHistory" TagType="Base" DataType="SINT"', '<Tag Name="StateDurationHistory" TagType="Base" DataType="DINT"').replace('<Array DataType="SINT"', '<Array DataType="DINT"');
      p = p.replace(m[0], () => m[0] + '\n' + dur); changed = true;
    }
    if (p.includes(CALL_OLD)) { p = p.split(CALL_OLD).join(CALL_NEW); changed = true; }
    if (changed) report.programs51++;
    return p;
  });
}

const ma = report.movingAverage;
const behind = report.programs51 > 0 || /replaced/.test(report.aoi) || report.udt === 'replaced' || report.statusTags || report.engineTags || report.templateAois.some(s => /replaced/.test(s)) || !on51 || /replaced/.test(ma.aoi) || ma.tags > 0;
console.log(`${path.basename(inFile)}: AOI ${report.aoi}; UDT ${report.udt}; Status tags widened ${report.statusTags} (current ${report.statusTagsCurrent}); engine tags widened ${report.engineTags} (current ${report.engineTagsCurrent}); template AOIs: ${report.templateAois.join(', ') || 'none'}; State_Engine ${report.upgrade}${report.programs51 ? '; ' + report.programs51 + ' program(s) given StateDurationHistory + the fifth argument' : ''}; MovingAverage AOI ${ma.aoi}, tags widened ${ma.tags} (current ${ma.tagsCurrent})`);
if (checkOnly) process.exit(behind ? 1 : 0);
if (behind) { fs.writeFileSync(outFile, xml); console.log('written ' + outFile); }
else console.log('already current, nothing written');
