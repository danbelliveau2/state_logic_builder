#!/usr/bin/env node
'use strict';
/**
 * build1163_v035.cjs — 1163 v0.35: the L1 indexer revised (Jason, 2026-12-18). Indexer and tracking only; no L1 station program.
 *   Drive 2198-H008-ERS2 (template sd01_Indexer form), motor VPL-A0752E-P (name only; Jason re-selects it in Studio), rotary
 *   transmission 50:1, scaling 40 nests per 23 load revs, unwind 10 nests. 10 nests, 5 stations (Macaroni Load, Macaroni Insert,
 *   Y Site Insert, Vision Inspection, Unload), a station works ONE nest: L1Tracking_Station carries one NestNum (the 1160 form),
 *   one p_StationPosition table [0,1,2,3,4,5], R05 one loop per station judging the two parts of its nest, R10 one line per station,
 *   StationCompleteTimes[6] with five placeholder rungs, HMI nest indicators [11], cleanout chain of ten nests, g_L1StationList[6].
 *   Base: the v0.34 stamp. L2, Supervisor, Alarms, Safety and every other program byte-identical.
 *   v0.35.1 (Jason's return, same day): ConfigData word [35] is the AC input voltage and stays the job's 230 (the first cut copied the
 *   template's 460); the motor data loads only when the CE re-selects the motor in Studio - the script writes the name, Jason's export carries the data.
 *   node scripts/build1163_v035.cjs [--dry]
 *   then: node scripts/returnIntake.cjs --job 1163 --returned generated/1163/out/1163_v0.35.L5X --version 0.35 --base 0.34
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/l5xBuild.cjs');
const { fail, must, cdataOf, rungList, rungText, setRungText, setRungComment, newRung, programBody, getRoutine, putRungs, tagXml, countOf, rep1, moduleXml, openTag, descXml } = H;

const ROOT = path.join(__dirname, '..');
const D = 'X:/Electrical Dept/SDC Engineer/Deliveries/1163', B = D + '/build-inputs', OUT = B + '/out', HIST = D + '/_history';
const TEMPLATE = 'X:/Electrical Dept/SDC Engineer/Deliveries/SoftwareStandardization V5.3/SoftwareStandardization.L5X';
const VERSION = '0.35', SHORT = 'Dec 18', ISO = new Date().toISOString().slice(0, 10);
const DRY = process.argv.includes('--dry');
const PROGDIR = path.join(ROOT, 'generated', '1163', 'build', 'programs');
const STAMP = (() => { const c = fs.readdirSync(HIST).filter((f) => /^1163_Haemonetics_v0\.34_\d{4}-\d{2}-\d{2}\.L5X$/.test(f)).sort(); return c.length ? HIST + '/' + c[c.length - 1] : fail('no v0.34 stamp'); })();
const base = fs.readFileSync(STAMP, 'utf8');
let x = base;
const log = [];

const NESTS = 10, STATIONS = 5, UNLOAD = 5;
const POS = [0, 1, 2, 3, 4, 5];
const NAMES = ['L1S00 Indexer: ', 'L1S01 Macaroni Load: ', 'L1S02 Macaroni Insert: ', 'L1S03 Y Site Insert: ', 'L1S04 Vision Inspection: ', 'L1S05 Unload: '];
const DRIVE = 'sd21_L1Indexer', AXIS = 'a21_L1Indexer';
const SCT_BITS = [7, 8, 9, 12, 13]; // R03 StationCompleteTimes rungs, stations 1..5

// ---------- local helpers (build1163L1.cjs forms) ----------
const norm = (s) => s.replace(/\s+/g, '');
const repAll = (src, from, to, what, n) => { const c = countOf(src, from); must(n == null ? c > 0 : c === n, what + ': expected ' + (n == null ? '>0' : n) + ', found ' + c); return src.split(from).join(to); };
const replaceProgram = (name, body) => { const old = programBody(x, name) || fail('program ' + name); x = rep1(x, old, body, name + ' body'); };
const editRoutineIn = (body, rn, fn) => putRungs(body, rn, fn(rungList(getRoutine(body, rn) || fail('no routine ' + rn))));
const stLines = (lines) => '<STContent>\n' + lines.map((l, i) => '<Line Number="' + i + '">\n<![CDATA[' + l + ']]>\n</Line>').join('\n') + '\n</STContent>';
const putST = (body, rn, lines) => { const re = new RegExp('(<Routine\\b[^>]*\\bName="' + rn + '"[^>]*>\\s*)<STContent>[\\s\\S]*?</STContent>'); must(re.test(body), 'ST routine ' + rn); return body.replace(re, (m, p) => p + stLines(lines)); };
const getST = (body, rn) => { const m = new RegExp('<Routine\\b[^>]*\\bName="' + rn + '"[^>]*>\\s*<STContent>([\\s\\S]*?)</STContent>').exec(body) || fail('ST routine ' + rn); return [...m[1].matchAll(/<Line Number="\d+">\s*<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((q) => q[1]); };
const REAL0 = '0.00000000e+000';
function arrayTag(name, type, radix, vals, dims, opts) {
  const o = opts || {};
  const v = Array.from({ length: dims }, (_, i) => vals[i] != null ? vals[i] : 0);
  const l5 = (n) => type === 'REAL' ? (n === 0 ? REAL0 : H.l5kReal(n)) : String(n);
  const dec = (n) => type === 'REAL' ? (n === 0 ? '0.0' : String(n)) : String(n);
  return openTag(name, type, ' Dimensions="' + dims + '" Radix="' + radix + '"' + (o.usage ? ' Usage="' + o.usage + '"' : '')) + descXml(o.desc) +
    '<Data Format="L5K">\n<![CDATA[[' + v.map(l5).join(',') + ']]]>\n</Data>\n<Data Format="Decorated">\n<Array DataType="' + type + '" Dimensions="' + dims + '" Radix="' + radix + '">\n' +
    v.map((n, i) => '<Element Index="[' + i + ']" Value="' + dec(n) + '"/>').join('\n') + '\n</Array>\n</Data>\n</Tag>';
}
const dintArrayTag = (name, vals, dims, opts) => arrayTag(name, 'DINT', 'Decimal', vals, dims, opts);
const realArrayTag = (name, vals, dims, opts) => arrayTag(name, 'REAL', 'Float', vals, dims, opts);
const stringsOf = (listXml) => [...listXml.matchAll(/<DataValueMember Name="DATA" DataType="STRING[0-9]*" Radix="ASCII">\s*<!\[CDATA\[(?:'([^']*)')?\]\]>/g)].map((m) => m[1] || '');
const ctrlStringArray = (name, vals, dims) => H.stringArrayTag(name, vals, dims).replace('<Tag Name="' + name + '" TagType="Base"', '<Tag Name="' + name + '" Class="Standard" TagType="Base"');
function splitTop(s) {
  s = s.trim(); must(s[0] === '[' && s[s.length - 1] === ']', 'L5K array');
  const out = []; let depth = 0, cur = '', q = false;
  for (let i = 1; i < s.length - 1; i++) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === "'") q = false; continue; }
    if (ch === "'") { q = true; cur += ch; continue; }
    if (/\s/.test(ch)) continue;
    if (ch === '[') depth++; else if (ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function block(s, from, open, close) {
  const i = s.indexOf(from); must(i >= 0, 'block ' + from.slice(0, 60));
  let depth = 0, j = i;
  const reO = new RegExp('<' + open + '[\\s>]', 'g'), reC = new RegExp('</' + close + '>', 'g');
  for (;;) {
    reO.lastIndex = j; reC.lastIndex = j;
    const o = reO.exec(s), c = reC.exec(s); must(c, 'unclosed ' + open);
    if (o && o.index < c.index) { depth++; j = o.index + 1; } else { depth--; j = c.index + c[0].length; if (depth === 0) return s.slice(i, j); }
  }
}
const removeTag = (body, name) => { const t = tagXml(body, name) || fail('tag ' + name); const i = body.indexOf(t); must(body.indexOf(t, i + 1) < 0, name + ' once'); let j = i + t.length; if (body[j] === '\r') j++; if (body[j] === '\n') j++; return body.slice(0, i) + body.slice(j); };
const sameShape = (name, gen) => must(norm(gen) === norm(tagXml(x, name) || tagXml(programBody(x, 'L1_Tracking'), name) || tagXml(programBody(x, 'L1_S00_IndexerNoSP'), name) || tagXml(programBody(x, 'HMI'), name)), 'generator does not reproduce ' + name);

// ═══ 1. UDTs ═════════════════════════════════════════════════════════════════
const udtBlock = (n) => (new RegExp('<DataType Name="' + n + '"[\\s\\S]*?</DataType>').exec(x) || [null])[0] || fail('UDT ' + n);
{
  let u = udtBlock('L1Tracking_Data');
  let u2 = rep1(rep1(u, 'DataType="L1Tracking_Nest" Dimension="19"', 'DataType="L1Tracking_Nest" Dimension="11"', 'Nest dim'), 'DataType="L1Tracking_Station" Dimension="9"', 'DataType="L1Tracking_Station" Dimension="6"', 'Station dim');
  x = rep1(x, u, u2, 'L1Tracking_Data');
  u = udtBlock('L1Tracking_Part_Assy_Stat');
  u2 = rep1(u, 'DataType="L1Tracking_Process_Op_Result" Dimension="9"', 'DataType="L1Tracking_Process_Op_Result" Dimension="6"', 'Part Station dim');
  x = rep1(x, u, u2, 'L1Tracking_Part_Assy_Stat');
  u = udtBlock('L1Tracking_Station');
  const memB = (/<Member Name="NestNumB"[\s\S]*?<\/Member>\n?/.exec(u) || [null])[0] || fail('NestNumB member');
  u2 = u.replace(memB, '');
  u2 = u2.replace(/(<Member Name=")NestNumA("[^>]*>\s*<Description>\s*<!\[CDATA\[)[^\]]*(\]\]>)/, (m, p, q, r) => p + 'NestNum' + q + 'Nest Number At Station' + r);
  must(countOf(u2, 'Name="NestNum"') === 1 && !/NestNum[AB]/.test(u2) && countOf(u2, '<Member ') === countOf(u, '<Member ') - 1, 'L1Tracking_Station members');
  x = rep1(x, u, u2, 'L1Tracking_Station');
  log.push('UDTs: L1Tracking_Data Nest[11] Station[6], Part_Assy_Stat Station[6], L1Tracking_Station one NestNum');
}

// ═══ 2. L1_Tracking ══════════════════════════════════════════════════════════
{
  let T = programBody(x, 'L1_Tracking') || fail('L1_Tracking');
  const T0 = T;
  // p_Data: transform the v0.34 data, proving the transform reproduces v0.34 at the old dims first
  const pData = tagXml(T, 'p_Data');
  const l5kOf = (tag) => cdataOf((/<Data Format="L5K">([\s\S]*?)<\/Data>/.exec(tag) || [])[1]);
  const decOf = (tag) => (/<Data Format="Decorated">\s*([\s\S]*?)\s*<\/Data>\s*<\/Tag>/.exec(tag) || [])[1];
  const [nestsL5K, stationsL5K] = splitTop(l5kOf(pData)).map(splitTop);
  must(nestsL5K.length === 19 && stationsL5K.length === 9, 'p_Data L5K shape ' + nestsL5K.length + '/' + stationsL5K.length);
  const stParts = splitTop(stationsL5K[0]); must(stParts.length === 4 && stParts[1] === '0' && stParts[2] === '0', 'station L5K [op,A,B,perform]');
  const STATION_OLD = stationsL5K[0], STATION_NEW = '[' + [stParts[0], '0', stParts[3]].join(',') + ']';
  const nestParts = splitTop(nestsL5K[0]); must(nestParts.length === 3, 'nest L5K [op,part,perform]');
  const partParts = splitTop(nestParts[1]); must(partParts.length === 6 && splitTop(partParts[1]).length === 9 && splitTop(partParts[1]).every((e) => e === '[0]'), 'part L5K');
  const partL5K = (nSt) => '[' + [partParts[0], '[' + Array(nSt).fill('[0]').join(',') + ']', ...partParts.slice(2)].join(',') + ']';
  const nestL5K = (nSt) => '[' + [nestParts[0], partL5K(nSt), nestParts[2]].join(',') + ']';
  const dataL5K = (nNest, nSt, station) => '[[' + Array(nNest).fill(nestL5K(nSt)).join(',') + '],[' + Array(nSt).fill(station).join(',') + ']]';
  must(norm(dataL5K(19, 9, STATION_OLD)) === norm(l5kOf(pData)), 'L5K transform does not reproduce v0.34 p_Data');
  const dec = decOf(pData);
  const nestArr = block(dec, '<ArrayMember Name="Nest"', 'ArrayMember', 'ArrayMember');
  const stationArr = block(dec, '<ArrayMember Name="Station" DataType="L1Tracking_Station"', 'ArrayMember', 'ArrayMember');
  const nestEl0 = block(nestArr, '<Element Index="[0]">', 'Element', 'Element');
  const stationEl0 = block(stationArr, '<Element Index="[0]">', 'Element', 'Element');
  const reIndex = (el, i) => el.replace('<Element Index="[0]">', '<Element Index="[' + i + ']">');
  const nestEl = (nSt) => { // the PartStatus Station array inside the nest element
    const inner = block(nestEl0, '<ArrayMember Name="Station" DataType="L1Tracking_Process_Op_Result"', 'ArrayMember', 'ArrayMember');
    const e0 = block(inner, '<Element Index="[0]">', 'Element', 'Element');
    const rebuilt = '<ArrayMember Name="Station" DataType="L1Tracking_Process_Op_Result" Dimensions="' + nSt + '">\n' + Array.from({ length: nSt }, (_, i) => reIndex(e0, i)).join('\n') + '\n</ArrayMember>';
    return nestEl0.replace(inner, rebuilt);
  };
  const stationElNew = (() => { const line = (/<DataValueMember Name="NestNumB"[^>]*\/>\n?/.exec(stationEl0) || [null])[0] || fail('NestNumB value'); return stationEl0.replace(line, '').replace('<DataValueMember Name="NestNumA"', '<DataValueMember Name="NestNum"'); })();
  const dataDec = (nNest, nSt, nestE, stationE) => '<Structure DataType="L1Tracking_Data">\n<ArrayMember Name="Nest" DataType="L1Tracking_Nest" Dimensions="' + nNest + '">\n' + Array.from({ length: nNest }, (_, i) => reIndex(nestE, i)).join('\n') +
    '\n</ArrayMember>\n<ArrayMember Name="Station" DataType="L1Tracking_Station" Dimensions="' + nSt + '">\n' + Array.from({ length: nSt }, (_, i) => reIndex(stationE, i)).join('\n') + '\n</ArrayMember>\n</Structure>';
  must(norm(dataDec(19, 9, nestEl(9), stationEl0)) === norm(dec), 'Decorated transform does not reproduce v0.34 p_Data');
  const pDataNew = '<Tag Name="p_Data" TagType="Base" DataType="L1Tracking_Data" Usage="Public" Constant="false" ExternalAccess="Read/Write" OpcUaAccess="None">\n<Data Format="L5K">\n<![CDATA[' + dataL5K(NESTS + 1, STATIONS + 1, STATION_NEW) + ']]>\n</Data>\n<Data Format="Decorated">\n' + dataDec(NESTS + 1, STATIONS + 1, nestEl(STATIONS + 1), stationElNew) + '\n</Data>\n</Tag>';
  must(norm(pDataNew.replace(/<Data Format="L5K">[\s\S]*?<\/Data>\s*<Data Format="Decorated">[\s\S]*$/, '')) === norm(pData.replace(/<Data Format="L5K">[\s\S]*?<\/Data>\s*<Data Format="Decorated">[\s\S]*$/, '')), 'p_Data tag head');
  T = rep1(T, pData, pDataNew, 'p_Data');
  // ZeroPartAssyStat: the part record, Station[6]
  const zero = tagXml(T, 'ZeroPartAssyStat');
  must(norm(l5kOf(zero)) === norm(partL5K(9)), 'ZeroPartAssyStat L5K is the v0.34 part record');
  const zInner = block(zero, '<ArrayMember Name="Station" DataType="L1Tracking_Process_Op_Result"', 'ArrayMember', 'ArrayMember');
  const zE0 = block(zInner, '<Element Index="[0]">', 'Element', 'Element');
  const zeroNew = zero.replace(l5kOf(zero), partL5K(STATIONS + 1)).replace(zInner, '<ArrayMember Name="Station" DataType="L1Tracking_Process_Op_Result" Dimensions="' + (STATIONS + 1) + '">\n' + Array.from({ length: STATIONS + 1 }, (_, i) => reIndex(zE0, i)).join('\n') + '\n</ArrayMember>');
  T = rep1(T, zero, zeroNew, 'ZeroPartAssyStat');
  // arrays and the position table
  must(norm(dintArrayTag('ResetTimersA', [], 19)) === norm(tagXml(T, 'ResetTimersA')) && norm(dintArrayTag('ResetTimersB', [], 9)) === norm(tagXml(T, 'ResetTimersB')), 'ResetTimers generator');
  T = rep1(T, tagXml(T, 'ResetTimersA'), dintArrayTag('ResetTimersA', [], NESTS + 1), 'ResetTimersA');
  T = rep1(T, tagXml(T, 'ResetTimersB'), dintArrayTag('ResetTimersB', [], STATIONS + 1), 'ResetTimersB');
  must(norm(dintArrayTag('p_StationPositionA', [0, 1, 3, 0, 5, 0, 0, 0, 8], 9, { usage: 'Public', desc: 'Upstream Part Position' })) === norm(tagXml(T, 'p_StationPositionA')), 'p_StationPositionA generator');
  T = removeTag(T, 'p_StationPositionB');
  T = rep1(T, tagXml(T, 'p_StationPositionA'), dintArrayTag('p_StationPosition', POS, STATIONS + 1, { usage: 'Public', desc: 'Station Position' }), 'p_StationPosition');
  // unload nest numbers: one per trigger kind
  for (const k of ['FailureNestNumB', 'SuccessNestNumB']) T = removeTag(T, k);
  for (const k of ['FailureNestNumA', 'SuccessNestNumA']) T = rep1(T, tagXml(T, k), tagXml(T, k).replace('Name="' + k + '"', 'Name="' + k.slice(0, -1) + '"'), k + ' tag');
  let hits = 0;
  T = editRoutineIn(T, 'R01_Inputs', (r) => r.map((rg) => {
    const t = rungText(rg);
    if (t.startsWith('MOVE(p_Data.Station[8].NestNumA,FailureNestNumA)')) { hits++; return setRungComment(setRungText(rg, 'MOVE(p_Data.Station[' + UNLOAD + '].NestNum,FailureNestNum);'), 'Nest Number At The Unload Station - Reject'); }
    if (t.startsWith('MOVE(p_Data.Station[8].NestNumA,SuccessNestNumA)')) { hits++; return setRungComment(setRungText(rg, 'MOVE(p_Data.Station[' + UNLOAD + '].NestNum,SuccessNestNum);'), 'Nest Number At The Unload Station - Good'); }
    return rg;
  }));
  must(hits === 2, 'R01 unload rungs ' + hits);
  for (const k of ['FailureNestNum', 'SuccessNestNum']) { T = repAll(T, k + 'A', k, 'R02 ' + k + 'A'); T = repAll(T, k + 'B', k, 'R02 ' + k + 'B'); }
  // R05: one loop per station, the two parts of its nest
  const side = (s) => [
    '	//' + (s === 'A' ? 'Upstream Part (A)' : 'Downstream Part (B)'),
    '	NestSuccess := 0;',
    '	NestFailure := 0;',
    '	//Check stations at or before this one by physical position (p_StationPosition)',
    '	FOR StationNum2 := 0 TO p_StationQty BY 1 DO',
    '		IF p_Data.Nest[MyNestNum].PartStatus.PartLoaded' + s + ' AND (p_StationPosition[StationNum2] <= p_StationPosition[StationNum]) THEN',
    '			IF (p_Data.Nest[MyNestNum].PartStatus.Station[StationNum2].Failure' + s + ' AND NOT p_Data.Nest[MyNestNum].PartStatus.Station[StationNum2].Lockout' + s + ') THEN',
    '				NestFailure := 1;',
    '				NestSuccess := 0;',
    '				EXIT;',
    '			ELSIF (p_Data.Nest[MyNestNum].PartStatus.Station[StationNum2].Success' + s + ' OR p_Data.Nest[MyNestNum].PartStatus.Station[StationNum2].Lockout' + s + ') THEN',
    '				NestFailure := 0;',
    '				NestSuccess := 1;',
    '			END_IF;',
    '		END_IF;',
    '	END_FOR;',
    '	IF (NestSuccess) THEN',
    '		p_Data.Nest[MyNestNum].PartStatus.Bad' + s + ' := 0;',
    '		p_Data.Nest[MyNestNum].PartStatus.Good' + s + ' := 1;',
    '	ELSIF (NestFailure) THEN',
    '		p_Data.Nest[MyNestNum].PartStatus.Bad' + s + ' := 1;',
    '		p_Data.Nest[MyNestNum].PartStatus.Good' + s + ' := 0;',
    '	ELSE',
    '		p_Data.Nest[MyNestNum].PartStatus.Bad' + s + ' := 0;',
    '		p_Data.Nest[MyNestNum].PartStatus.Good' + s + ' := 0;',
    '	END_IF;'];
  T = putST(T, 'R05_PartOverallStatus', [
    '//Overall part status for the two parts in the nest at every station - A upstream, B downstream',
    '//A station number with position 0 is not used and is skipped',
    'FOR StationNum := 1 TO p_StationQty BY 1 DO',
    'IF (p_StationPosition[StationNum] > 0) THEN',
    '	MyNestNum := p_Data.Station[StationNum].NestNum;',
    ...side('A'),
    ...side('B'),
    'END_IF;',
    'END_FOR;']);
  for (const k of ['StationNum', 'StationNum2', 'MyNestNum', 'NestSuccess', 'NestFailure']) must(tagXml(T, k), 'L1_Tracking tag ' + k);
  for (const s of ['NestNumA', 'NestNumB', 'p_StationPositionA', 'p_StationPositionB', 'FailureNestNumA', 'FailureNestNumB', 'SuccessNestNumA', 'SuccessNestNumB', 'Station[8]', 'Dimensions="19"', 'Dimensions="9"']) must(countOf(T, s) === 0, 'L1_Tracking leftover ' + s);
  // 11: Nest array + ResetTimersA (tag header and Array element); 6: Station array + 11 nest Station arrays + ZeroPartAssyStat + ResetTimersB x2 + p_StationPosition x2
  must(countOf(T, 'Dimensions="11"') === 3 && countOf(T, 'Dimensions="6"') === 17, 'L1_Tracking dims: 11 x' + countOf(T, 'Dimensions="11"') + ', 6 x' + countOf(T, 'Dimensions="6"'));
  must(countOf(T, '<Tag Name=') === countOf(T0, '<Tag Name=') - 3, 'L1_Tracking tag count -3');
  replaceProgram('L1_Tracking', T);
  fs.mkdirSync(PROGDIR, { recursive: true }); fs.writeFileSync(path.join(PROGDIR, 'L1_Tracking.xml'), T);
  log.push('L1_Tracking: p_Data Nest[11] / Station[6], p_StationPosition [' + POS.join(',') + '], unload Station[' + UNLOAD + '].NestNum, R05 one loop per station, ' + (countOf(T0, '<Tag Name=') - 3) + ' tags');
}

// ═══ 3. L1_S00_IndexerNoSP ═══════════════════════════════════════════════════
{
  let S = programBody(x, 'L1_S00_IndexerNoSP') || fail('L1_S00');
  const S0 = S;
  must(norm(realArrayTag('StationCompleteTimes', [], 9)) === norm(tagXml(S, 'StationCompleteTimes')), 'StationCompleteTimes generator');
  S = rep1(S, tagXml(S, 'StationCompleteTimes'), realArrayTag('StationCompleteTimes', [], STATIONS + 1), 'StationCompleteTimes');
  let removed = 0;
  S = editRoutineIn(S, 'R03_StateLogic', (r) => {
    const keep = r.filter((rg) => { const hit = /DIV\(CycleTimer\.ACC,1000,StationCompleteTimes\[/.test(rungText(rg)); if (hit) removed++; return !hit; });
    for (const b of SCT_BITS) must(!keep.some((rg) => rungText(rg).includes('ONS(ONS.' + b + ')')), 'ONS.' + b + ' in use');
    return [...keep, ...SCT_BITS.map((b, i) => newRung(i === 0 ? 'Record Ok To Index For Each Station - Replace AlwaysOff With The Station q_StationComplete' : '', 'XIC(g_MachineBasic.AlwaysOff)ONS(ONS.' + b + ')DIV(CycleTimer.ACC,1000,StationCompleteTimes[' + (i + 1) + ']);'))];
  });
  must(removed === 4, 'R03 placeholder rungs removed ' + removed);
  for (const b of SCT_BITS) must(countOf(S, 'ONS(ONS.' + b + ')') === 1, 'ONS.' + b + ' once');
  const TR = '\\L1_Tracking.';
  S = putST(S, 'R10_CalcDialStationNestNums', [
    '//Nest number at every station: one index moves one nest; a station works one nest, which carries two parts (A upstream, B downstream)',
    '//Station[0] is the nest one index upstream of station 1 - the nest arriving next, which S01 reads as its incoming nest',
    '//p_StationPosition gives the physical position each station works; position 0 = unused station number',
    'NewNestNum := ((TRUNC(iq_IndexerAxis.ActualPosition + OnStationTolNests) + (' + TR + 'p_NestQty - 1)) MOD ' + TR + 'p_NestQty) + 1;',
    'IF (' + TR + 'p_Data.Station[1].NestNum = NewNestNum) THEN',
    '	NestsShiftedPulse := 0;',
    'ELSE',
    '	' + TR + 'p_Data.Station[1].NestNum := NewNestNum;',
    '	NestsShiftedPulse := 1;',
    'END_IF;',
    'FOR StationNum := 0 TO ' + TR + 'p_StationQty BY 1 DO',
    '	' + TR + 'p_Data.Station[StationNum].NestNum := (NewNestNum - 1 - (' + TR + 'p_StationPosition[StationNum] - 1) + ' + TR + 'p_NestQty) MOD ' + TR + 'p_NestQty + 1;',
    'END_FOR;']);
  for (const s of ['NestNumA', 'NestNumB', 'p_StationPositionA', 'p_StationPositionB', 'Dimensions="9"']) must(countOf(S, s) === 0, 'L1_S00 leftover ' + s);
  must(countOf(S, 'StationCompleteTimes[') === countOf(S0, 'StationCompleteTimes[') + 1 && countOf(S, 'Dimensions="6"') === countOf(S0, 'Dimensions="6"') + 2, 'L1_S00 StationCompleteTimes: refs ' + countOf(S, 'StationCompleteTimes[') + ' (was ' + countOf(S0, 'StationCompleteTimes[') + '), dim6 x' + countOf(S, 'Dimensions="6"'));
  must(rungList(S).length === rungList(S0).length + 1 && countOf(S, '<Tag Name=') === countOf(S0, '<Tag Name='), 'L1_S00 rung +1, tags equal');
  replaceProgram('L1_S00_IndexerNoSP', S);
  fs.writeFileSync(path.join(PROGDIR, 'L1_S00_IndexerNoSP.xml'), S);
  log.push('L1_S00_IndexerNoSP: R10 one NestNum per station, StationCompleteTimes[6] with rungs 1-5 (ONS ' + SCT_BITS.join('/') + '), ' + rungList(S).length + ' rungs');
}

// ═══ 4. HMI: indicators [11], cleanout chain of ten ══════════════════════════
{
  let hmi = programBody(x, 'HMI') || fail('HMI');
  for (const k of ['HMI_L1NestIndicatorA', 'HMI_L1NestIndicatorB']) {
    must(norm(dintArrayTag(k, [], 19)) === norm(tagXml(hmi, k)), k + ' generator');
    hmi = rep1(hmi, tagXml(hmi, k), dintArrayTag(k, [], NESTS + 1), k);
  }
  const chain = (n) => Array.from({ length: n }, (_, i) => 'XIO(\\L1_Tracking.p_Data.Nest[' + (i + 1) + '].PartStatus.PartLoadedA)XIO(\\L1_Tracking.p_Data.Nest[' + (i + 1) + '].PartStatus.PartLoadedB)').join('');
  hmi = editRoutineIn(hmi, 'R03_CleanoutMode', (r) => r.map((rg) => rungText(rg).includes(chain(18)) ? setRungText(rg, rep1(rungText(rg), chain(18), chain(NESTS), 'cleanout chain')) : rg));
  must(countOf(hmi, 'PartLoadedA)') === NESTS && countOf(hmi, 'PartLoadedB)') === NESTS && countOf(hmi, 'Nest[' + NESTS + '].PartStatus.PartLoadedB)ONS(ONS.2)') === 1, 'HMI cleanout chain');
  must(countOf(hmi, 'FOR NestNum := 1 TO \\L1_Tracking.p_NestQty BY 1 DO') === 1, 'HMI R02 L1 loop self-sizes');
  replaceProgram('HMI', hmi);
  log.push('HMI: HMI_L1NestIndicatorA / B[11], cleanout waits on ten L1 nests');
}

// ═══ 5. controller: station list, drive, axis ════════════════════════════════
{
  const old = tagXml(x, 'g_L1StationList') || fail('g_L1StationList');
  const vals = stringsOf(old); must(vals.length === 9 && vals[0] === NAMES[0] && vals.slice(1).every((v) => v === ''), 'g_L1StationList v0.34 values');
  must(norm(ctrlStringArray('g_L1StationList', vals, 9)) === norm(old), 'g_L1StationList generator');
  x = rep1(x, old, ctrlStringArray('g_L1StationList', NAMES, STATIONS + 1), 'g_L1StationList');
  // drive: the V5.3 template sd01_Indexer (2198-H008-ERS2) form, name / IP / exchange id kept
  const m = moduleXml(x, DRIVE);
  let m2 = rep1(m, 'CatalogNumber="2198-H040-ERS2" Vendor="1" ProductType="45" ProductCode="5"', 'CatalogNumber="2198-H008-ERS2" Vendor="1" ProductType="45" ProductCode="2"', 'module header');
  m2 = rep1(m2, '[380,3,257,5,430572647,', '[380,3,257,2,430572775,', 'ConfigData words 3-4');
  // word [35] is the AC input voltage (230 on this job, 460 on the template's drive) - the job's, never the template's (Jason, v0.35.1 return)
  must(/,0,0,1,0,0,230,-65536,/.test(m2), 'ConfigData word 35 = 230 V');
  m2 = rep1(m2, '<CatNum>2198-H040-ERS2</CatNum>', '<CatNum>2198-H008-ERS2</CatNum>', 'module CatNum');
  const tpl = moduleXml(fs.readFileSync(TEMPLATE, 'utf8'), 'sd01_Indexer');
  const sub = (s, name, ip) => norm(s.split(name).join('MOD').replace(ip, 'IP').replace(/DataExchangeId="[^"]*"/, 'DEX').replace(/,0,0,1,0,0,(230|460),-65536,/, ',0,0,1,0,0,V,-65536,'));
  must(sub(m2, DRIVE, '10.68.167.110') === sub(tpl, 'sd01_Indexer', '10.1.60.20'), 'sd21 is not the template H008 form');
  x = rep1(x, m, m2, 'sd21 module');
  // axis: motor name, scaling, unwind
  const a = tagXml(x, AXIS) || fail(AXIS);
  const MR = Number((/MotionResolution="(\d+)"/.exec(a) || [])[1]); must(MR === 400000 && /ConversionConstant="100000\.0"/.test(a) && /PositionScalingNumerator="4\.0"/.test(a), 'a21 v0.34 scaling (400000 x 1 / 4 = 100000)');
  const CC = MR * 23 / 40; must(CC === 230000, 'conversion constant ' + CC);
  let a2 = a;
  for (const [from, to] of [['MotorCatalogNumber="VPL-A1003F-P"', 'MotorCatalogNumber="VPL-A0752E-P"'], ['PositionScalingNumerator="4.0"', 'PositionScalingNumerator="40.0"'], ['PositionScalingDenominator="1.0"', 'PositionScalingDenominator="23.0"'],
    // Control Scaling, From Calculator: ConversionConstant = MotionResolution x denominator / numerator (counts per nest); unwind = nests x that
    ['ConversionConstant="100000.0"', 'ConversionConstant="' + CC + '.0"'],
    ['PositionUnwind="1800000"', 'PositionUnwind="' + NESTS * CC + '"'], ['PositionUnwindNumerator="18.0"', 'PositionUnwindNumerator="' + NESTS + '.0"']]) a2 = rep1(a2, from, to, AXIS + ' ' + from);
  must(/TransmissionRatioInput="50"/.test(a2) && /TransmissionRatioOutput="1"/.test(a2) && /PositionUnits="nests"/.test(a2) && /LoadType="Rotary Transmission"/.test(a2) && /MotionScalingConfiguration="Control Scaling"/.test(a2), 'a21 kept attributes');
  x = rep1(x, a, a2, 'a21 axis');
  log.push('sd21_L1Indexer 2198-H008-ERS2 (template form), a21_L1Indexer VPL-A0752E-P, 40 nests / 23 load revs, 50:1, ' + CC + ' counts per nest, unwind 10 nests = ' + NESTS * CC + '; g_L1StationList[6]');
}

// ═══ 6. guards ═══════════════════════════════════════════════════════════════
{
  const names = [...base.matchAll(/<Program\b[^>]*?\sName="([^"]+)"/g)].map((q) => q[1]);
  const edited = ['L1_Tracking', 'L1_S00_IndexerNoSP', 'HMI'];
  for (const n of names) if (!edited.includes(n)) must(programBody(x, n) === programBody(base, n), 'program changed: ' + n);
  for (const n of [...base.matchAll(/<Module Name="([^"]+)"/g)].map((q) => q[1])) if (n !== DRIVE) must(moduleXml(x, n) === moduleXml(base, n), 'module changed: ' + n);
  const strip = (s) => s.replace(/<Programs>[\s\S]*<\/Programs>/, '').replace(moduleXml(s, DRIVE), '').replace(tagXml(s, AXIS), '').replace(tagXml(s, 'g_L1StationList'), '')
    .replace(/<DataType Name="L1Tracking_(Data|Part_Assy_Stat|Station)"[\s\S]*?<\/DataType>/g, '').replace(/ExportDate="[^"]*"/, '');
  must(strip(x) === strip(base), 'something outside the named items changed');
  must(countOf(x, '<DataType Name="L1Tracking_') === 5 && countOf(x, '<DataType Name="L2Tracking_') === 5, 'UDT count');
  const L1 = programBody(x, 'L1_Tracking') + programBody(x, 'L1_S00_IndexerNoSP') + udtBlock('L1Tracking_Data') + udtBlock('L1Tracking_Part_Assy_Stat') + udtBlock('L1Tracking_Station');
  for (const s of ['NestNumA', 'NestNumB', 'p_StationPositionA', 'p_StationPositionB', 'Dimension="19"', 'Dimensions="19"', 'Dimension="9"', 'Dimensions="9"']) must(countOf(L1, s) === 0, 'L1 leftover ' + s);
  must(programBody(x, 'L2_Tracking') === programBody(base, 'L2_Tracking') && programBody(x, 'L2_S00_IndexerNoSP') === programBody(base, 'L2_S00_IndexerNoSP'), 'L2 untouched');
  for (const t of [...programBody(x, 'L1_S00_IndexerNoSP').matchAll(/<Text>\s*<!\[CDATA\[([\s\S]*?)\]\]>/g), ...programBody(x, 'L1_Tracking').matchAll(/<Text>\s*<!\[CDATA\[([\s\S]*?)\]\]>/g), ...programBody(x, 'HMI').matchAll(/<Text>\s*<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((q) => q[1])) {
    let paren = 0; const legs = [];
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (ch === '(') paren++; else if (ch === ')') paren--; else if (paren) continue;
      else if (ch === '[' && !/[A-Za-z0-9_\].]/.test(t[i - 1] || '')) legs.push(1);
      else if (ch === ',' && legs.length) legs[legs.length - 1]++;
      else if (ch === ']' && legs.length && !/[A-Za-z0-9_]/.test(t[i - 1] || '')) must(legs.pop() > 1, 'single-leg branch in ' + t.slice(0, 120));
    }
  }
  const d = (/<Description>\s*<!\[CDATA\[([^\]]*)/.exec(tagXml(programBody(x, 'L1_Tracking'), 'p_StationPosition')) || [])[1] || ''; must(d && d.length <= 30, 'p_StationPosition description');
  log.push('untouched: ' + (names.length - 3) + ' programs, every other module, L2 tracking and indexer byte-identical to the v0.34 stamp');
}
const NOW = new Date();
x = x.replace(/ExportDate="[^"]*"/, 'ExportDate="' + NOW.toDateString().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1 $2 $3') + ' ' + NOW.toTimeString().slice(0, 8) + ' ' + NOW.getFullYear() + '"');
const OUTFILE = path.join(ROOT, 'generated/1163/out/1163_v' + VERSION + '.L5X');
fs.mkdirSync(path.dirname(OUTFILE), { recursive: true });
fs.writeFileSync(OUTFILE, x);
console.log('wrote ' + OUTFILE);
for (const l of log) console.log('  - ' + l);

// ═══ 7. gates ════════════════════════════════════════════════════════════════
const run = (args) => { const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const lint = run(['scripts/shapeLint.cjs', path.join(PROGDIR, 'L1_S00_IndexerNoSP.xml'), path.join(PROGDIR, 'L1_Tracking.xml')]);
console.log('- shape lint: ' + (lint.code === 0 ? '0 findings' : 'FINDINGS\n' + lint.out.trim().split('\n').slice(-25).join('\n')));
const eng = run(['scripts/applyStateEngine.cjs', OUTFILE, '--out', OUTFILE]);
console.log('- state engine: ' + eng.out.trim().split('\n').pop());
const vres = run(['scripts/validate1160.cjs', OUTFILE, '--baseline', STAMP, '--json', OUTFILE.replace(/\.L5X$/, '.validate.json')]);
const verdict = (vres.out.match(/VERDICT: [^\n]*/) || ['VERDICT: (none)'])[0].trim();
console.log('- import simulation: ' + verdict + ' - ' + ((vres.out.match(/NEW vs baseline: [^\n]*/) || [''])[0].trim()));
if (!/PASS/.test(verdict)) console.log(vres.out.split('\n').filter((l) => /error|ERROR|NEW/.test(l)).slice(0, 40).join('\n'));
const rg = run(['scripts/regressStudioImport1163.cjs']);
console.log('- regression: ' + (rg.code === 0 ? 'pass' : 'FAIL') + ' - ' + rg.out.trim().split('\n').pop());
must(lint.code === 0 && eng.code === 0 && /PASS/.test(verdict) && rg.code === 0, 'a gate failed');
if (DRY) { console.log('--dry: cover note sources, contract and plan untouched'); process.exit(0); }

// ═══ 8. cover note sources, contract, plan ═══════════════════════════════════
{
  const once = (s, from, to, what) => rep1(s, from, to, what);
  const headF = OUT + '/1163_CoverNote_head.html', backF = OUT + '/1163_CoverNote_back.html', metaF = OUT + '/1163_CoverNote_meta.json', ledF = OUT + '/cost_ledger.md';
  let h = fs.readFileSync(headF, 'utf8');
  if (!h.includes('<tr><td>' + VERSION + '</td>')) {
    h = once(h, '</table>\n<h2>What I was given</h2>', '<tr><td>' + VERSION + '</td><td>' + SHORT + '</td><td>L1 indexer revised (Jason, Dec 18): drive <b>2198-H008-ERS2</b> (the V5.3 template sd01_Indexer form), motor <b>VPL-A0752E-P</b> (name only &ndash; re-select it in Studio so the ratings load), rotary transmission 50:1, scaling <b>40 nests per 23 load revs</b>, unwind <b>10 nests</b>. Ten nests, five stations (Macaroni Load, Macaroni Insert, Y Site Insert, Vision Inspection, Unload), a station works ONE nest: <code>L1Tracking_Station</code> carries one <code>NestNum</code> (the 1160 form), one <code>p_StationPosition</code> table [0,1,2,3,4,5], R05 one loop per station judging the two parts of its nest, R10 one line per station, <code>StationCompleteTimes</code>[6] with five placeholder rungs, <code>HMI_L1NestIndicatorA / B</code>[11], cleanout chain of ten nests, <code>g_L1StationList</code>[6] with the station names. No L1 station program. L2, Supervisor, Alarms and Safety untouched.</td><td>Jason, Dec 18: &ldquo;Changes to L1 Indexer. New drive part number is 2198-H008-ERS2. New motor part number is VPL-A0752E-PJ12AA. 50:1 gearbox, scaling is 40 nests per 23 motor revs ... Station quantity changed to 5. Nest quantity changed to 10. Stations now only work on one nest at a time. Each nest still carries two parts. Part tracking can now be simplified.&rdquo; &ldquo;station 1 macaroni load station 2 macaroni insert station 3 y site insert station 4 vision inspection station 5 unload. Rotary transmission ratio is 50:1. Scaling is 40 nests per 23 load rev.&rdquo; &ldquo;I do not want S01 through S05 programs built yet, just the indexer and tracking mods.&rdquo;</td></tr>\n</table>\n<h2>What I was given</h2>', 'head row');
    h = once(h, '<b>L1 indexer</b> (18 nests, one nest per index, two parts per nest &ndash; A upstream, B downstream &ndash; 8 active positions: S01, S02 on positions 2/3, S04 on 4/5, S08 robot unload; stations not built)', '<b>L1 indexer</b> (10 nests, one nest per index, two parts per nest &ndash; A upstream, B downstream &ndash; five stations on positions 1&ndash;5: Macaroni Load, Macaroni Insert, Y Site Insert, Vision Inspection, Unload; stations not built)', 'head platform');
    h = once(h, '<b>sd21_L1Indexer</b> .110 (2198-H040-ERS2 with integrated safety, cloned from sd01)', '<b>sd21_L1Indexer</b> .110 (2198-H008-ERS2 with integrated safety, the V5.3 template form)', 'head hardware');
    h = once(h, 'VPL-A1003F-P, 50:1, 1 unit = 1 nest, 18-nest unwind (motor and gearbox to confirm)', 'VPL-A0752E-P (re-select in Studio), rotary transmission 50:1, 40 nests per 23 load revs, 10-nest unwind', 'head axes');
    fs.writeFileSync(headF, h);
  }
  let bk = fs.readFileSync(backF, 'utf8');
  if (!bk.includes('<tr><td>124</td>')) {
    bk = once(bk, 'Nest[19] with two parts per nest (PartLoadedA / B, GoodA / B, BadA / B, FailureTypeA / B, FailureMessageA / B, Station[9] of AttemptA / B, SuccessA / B, FailureA / B, LockoutA / B), Station[9] with NestNumA (upstream part) and NestNumB (downstream part). <code>p_StationPositionA</code> = [0,1,3,0,5,0,0,0,8], <code>p_StationPositionB</code> = [0,1,2,0,4,0,0,0,8]: a station on two positions reads A from the upstream nest and B from the downstream one; position 0 = unused station. R05 judges each part over the stations at or before its own position (Lockout counts as passed, a Failure ends the scan). Good and reject triggers on AlwaysOff until L1_S08 exists; both read Station[8]. No Recycle / Sample.',
      'Nest[11] with two parts per nest (PartLoadedA / B, GoodA / B, BadA / B, FailureTypeA / B, FailureMessageA / B, Station[6] of AttemptA / B, SuccessA / B, FailureA / B, LockoutA / B), Station[6] with one NestNum (0.35: a station works one nest, the 1160 form). <code>p_StationPosition</code> = [0,1,2,3,4,5]; position 0 = unused station. R05 takes the nest at each station and judges part A then part B over the stations at or before its position (Lockout counts as passed, a Failure ends the scan). Good and reject triggers per part on AlwaysOff until L1_S05_Unload exists; both read Station[5].NestNum. No Recycle / Sample.', 'back tracking');
    bk = once(bk, '<code>HMI_L1NestIndicatorA / B</code>[19] added', '<code>HMI_L1NestIndicatorA / B</code>[11] added', 'back hmi');
    const askRow = (n, t, w) => { const re = new RegExp('<tr><td>' + n + '</td><td>[\\s\\S]*?</td><td>[^<]*</td></tr>'); must(re.test(bk), 'ask ' + n); bk = bk.replace(re, '<tr><td>' + n + '</td><td>' + t + '</td><td>' + w + '</td></tr>'); };
    askRow(29, 'Closed (0.35, Jason Dec 18): L1 indexer drive <code>sd21_L1Indexer</code> is a 2198-H008-ERS2 at 10.68.167.110, motor VPL-A0752E-PJ12AA, rotary transmission 50:1, 40 nests per 23 load revs, 10-nest unwind. The IP tab (device 60) and the heat-load tab still count an H040 at .110.', 'Jason / Vipin');
    askRow(31, 'HMI tags to follow: <code>HMI_NestIndicator</code> is now <code>HMI_L2NestIndicator</code>, plus <code>HMI_L1NestIndicatorA</code> / <code>B</code>[11] (0.35, ten nests) for the two parts of each L1 nest.', 'HMI');
    askRow(32, 'L1 indexer with no stations: stations-complete on its delay alone, actuators-safe and pause on AlwaysOff, <code>StationCompleteTimes</code>[1&ndash;5] rungs on AlwaysOff (0.35) &ndash; each L1 station build replaces its term (the v0.1 form). <code>i_EmptyNestA / B</code> (the two part sensors at station 5, the unload) unconnected until the station 5 I/O is known.', 'Jason');
    const i123 = bk.indexOf('<tr><td>123</td>'); must(i123 > 0, 'ask 123 row');
    const anchor = i123 + bk.slice(i123).indexOf('</tr>') + 5;
    bk = bk.slice(0, anchor) + '\n<tr><td>124</td><td>Motor <code>VPL-A0752E-P</code> (0.35) is written by name only; the axis still carries the VPL-A1003F database values (11.49 A, 5500 rpm, 4.18 N&middot;m, inertia, limits). Re-select the motor in Studio so its data loads, and keep the recomputed speed / accel limits or restore the H040 values.</td><td>Jason</td></tr>' +
      '\n<tr><td>125</td><td>The five L1 stations are assumed on five consecutive nest positions 1&ndash;5 (<code>p_StationPosition</code> = [0,1,2,3,4,5]; nests 6&ndash;10 in transit). If a station sits further round the loop, only the table changes.</td><td>Jason</td></tr>' + bk.slice(anchor);
    fs.writeFileSync(backF, bk);
  }
  const meta = JSON.parse(fs.readFileSync(metaF, 'utf8'));
  if (meta.L1_S00_IndexerNoSP && !/0\.35/.test(meta.L1_S00_IndexerNoSP.notes)) {
    const e = meta.L1_S00_IndexerNoSP;
    e.does = 'Waits for the stations to report complete, checks every actuator is clear, indexes one nest, and publishes the nest number at every station from the position table. No L1 station exists yet: stations-complete runs on its delay alone, actuators-safe and pause sit on AlwaysOff.';
    e.devices = 'a21_L1Indexer &ndash; 2198-H008-ERS2 / VPL-A0752E-P (re-select in Studio, Ask 124), rotary transmission 50:1, 40 nests per 23 load revs &ndash; servo indexer, 1 unit = 1 nest, 10-nest unwind &middot; i_EmptyNestA / i_EmptyNestB &ndash; the two part positions of the nest at station 5 (unload) empty before the index';
    e.notes = 'L2_S00_IndexerNoSP re-pointed to L1_Tracking: NestsPerIndex 1, R10 one NestNum per station (0.35: a station works one nest), Station[0] = the nest arriving at station 1, StationCompleteTimes[6] with placeholder rungs for stations 1-5. Alarm prefix g_L1StationList[0] = &ldquo;L1S00 Indexer: &rdquo;; [1..5] = Macaroni Load, Macaroni Insert, Y Site Insert, Vision Inspection, Unload.';
    e.extra = Object.assign({}, e.extra, { Deviation: 'D017 Open &ndash; two parts per nest on the dial family (Jason); the split-station tables are gone in 0.35', Logic: '8 &ndash; template clone; drive, motor and scaling per Jason Dec 18', Ask: '30, 32, 124, 125' });
    fs.writeFileSync(metaF, JSON.stringify(meta, null, 2));
  }
  const led = fs.readFileSync(ledF, 'utf8');
  if (!led.includes('| ' + VERSION + ' |')) fs.writeFileSync(ledF, led.trimEnd() + '\n| ' + VERSION + ' | ' + ISO + ' | L1 indexer revised: H008 drive, VPL-A0752E motor, 40/23 scaling, 10 nests, 5 stations, one NestNum per station (3 UDTs, L1_Tracking, L1_S00, HMI, station list); no review | see the session usage panel; one session, no agents | 0.00 | none |\n');
  const cf = B + '/plan/NAMES_CONTRACT_L2S01_EA.md';
  let c = fs.readFileSync(cf, 'utf8');
  if (!c.includes('| 0.35 |')) c = once(c, '| 0.8.1 | `g_L2StationList`[17] is the L2 station-name table (was g_StationList); L2_S00 R03 rung 6 = L2S10 StationCompleteTimes[10] |',
    '| 0.8.1 | `g_L2StationList`[17] is the L2 station-name table (was g_StationList); L2_S00 R03 rung 6 = L2S10 StationCompleteTimes[10] |\n| 0.35 | L1 revised (Jason 2026-12-18): 10 nests, 5 stations, a station works ONE nest. `L1Tracking_Data` Nest[11] / Station[6]; `L1Tracking_Station` (OpStatus, **NestNum**, PerformData); `L1Tracking_Part_Assy_Stat.Station[6]`; `L1_Tracking` `p_StationPosition`[6] = [0,1,2,3,4,5] (replaces the A / B tables), `FailureNestNum` / `SuccessNestNum` from Station[5].NestNum, R05 one loop per station; `L1_S00` R10 one line per station, `StationCompleteTimes`[6] rungs 1-5 (ONS 7/8/9/12/13); `g_L1StationList`[6] = L1S00 Indexer, L1S01 Macaroni Load, L1S02 Macaroni Insert, L1S03 Y Site Insert, L1S04 Vision Inspection, L1S05 Unload; `HMI_L1NestIndicatorA / B`[11]. Hardware: `sd21_L1Indexer` 2198-H008-ERS2 (template form), `a21_L1Indexer` VPL-A0752E-P, rotary transmission 50:1, 40 nests per 23 load revs, unwind 10. Stations (not built): `L1_S01_MacaroniLoad` .. `L1_S04_VisionInspection`, `L1_S05_Unload`; StaNum n / StaNumPre n-1; one `NestNumCurrent` = `Station[n].NestNum`; AttemptA / SuccessA and ...B written on the same nest |', 'contract row');
  fs.writeFileSync(cf, c);
  console.log('cover note sources: revision row ' + VERSION + ', platform / hardware / axes, tracking row, asks 29 / 31 / 32 / 124 / 125, meta L1_S00, cost_ledger, contract row');
}
console.log('next: node scripts/returnIntake.cjs --job 1163 --returned "' + OUTFILE + '" --version ' + VERSION + ' --base 0.34');
