#!/usr/bin/env node
'use strict';
/**
 * stdAoi_2026-12-14.cjs — one-off that wrote the two standard AOI copies for 1163 v0.32 (Jason, 2026-12-14):
 *   plc-reference/standard/aoi/State_Engine_128Max.L5X  5.1 -> 5.2  (StateDurationHistory[i] is the ms of StateHistoryArray[i])
 *   plc-reference/standard/aoi/MovingAverage.L5X        1.0 -> 1.1  (from the standards-docs export; buffer summed every call)
 * Re-runnable: refuses when the target is already at the revision.
 */
const fs = require('fs');
const path = require('path');
const { toLogic52, REV_NOTE_51, REV_NOTE_52 } = require('../applyDurationHistory.cjs');

const ROOT = path.join(__dirname, '..', '..');
const AOI_DIR = path.join(ROOT, 'plc-reference', 'standard', 'aoi');
const NOW = new Date().toISOString();
const fail = (m) => { console.error('  !! ' + m); process.exit(1); };
const rep1 = (s, from, to, what) => { const n = typeof from === 'string' ? s.split(from).length - 1 : (s.match(new RegExp(from.source, 'g')) || []).length; if (n !== 1) fail(what + ': expected 1 match, got ' + n); return s.replace(from, () => to); };

// ---------- State_Engine_128Max 5.1 -> 5.2 ----------
{
  const f = path.join(AOI_DIR, 'State_Engine_128Max.L5X');
  let x = fs.readFileSync(f, 'utf8');
  if (/Revision="5\.2"/.test(x)) console.log('State_Engine_128Max already 5.2');
  else {
    const EOL = x.includes('\r\n') ? '\r\n' : '\n';
    x = rep1(x, 'TargetRevision="5.1 "', 'TargetRevision="5.2 "', 'target revision');
    x = rep1(x, /TargetLastEdited="[^"]*"/, 'TargetLastEdited="' + NOW + '"', 'target last edited');
    x = rep1(x, 'Revision="5.1"', 'Revision="5.2"', 'revision');
    x = rep1(x, /EditedDate="[^"]*"/, 'EditedDate="' + NOW + '"', 'edited date');
    x = rep1(x, REV_NOTE_51, REV_NOTE_51 + EOL + REV_NOTE_52, 'revision note');
    const ST_RE = /<STContent>([\s\S]*?)<\/STContent>/;
    const LINE_RE = /<Line Number="\d+">\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/Line>/g;
    const lines = [...x.match(ST_RE)[1].matchAll(LINE_RE)].map((m) => m[1]);
    toLogic52(lines);
    x = x.replace(ST_RE, () => '<STContent>' + EOL + lines.map((l, n) => '<Line Number="' + n + '">' + EOL + '<![CDATA[' + l + ']]>' + EOL + '</Line>').join(EOL) + EOL + '</STContent>');
    fs.writeFileSync(f, x);
    console.log('wrote ' + f + ' (5.2, ' + lines.length + ' ST lines)');
  }
}

// ---------- MovingAverage 1.0 -> 1.1 ----------
{
  const src = path.join(ROOT, 'plc-reference', 'standards-docs', 'Standards - Software', 'Allen Bradley', 'Programs', "AOI's", 'Moving Average', 'MovingAverage.L5X');
  const f = path.join(AOI_DIR, 'MovingAverage.L5X');
  if (fs.existsSync(f) && /Revision="1\.1"/.test(fs.readFileSync(f, 'utf8'))) console.log('MovingAverage already 1.1');
  else {
    let x = fs.readFileSync(src, 'utf8');
    const EOL = x.includes('\r\n') ? '\r\n' : '\n';
    const L = (a) => a.join(EOL);
    x = rep1(x, 'TargetRevision="1.0 "', 'TargetRevision="1.1 "', 'target revision');
    x = rep1(x, /TargetLastEdited="[^"]*"/, 'TargetLastEdited="' + NOW + '"', 'target last edited');
    x = rep1(x, ' Revision="1.0"', ' Revision="1.1"', 'revision'); // SchemaRevision="1.0" is the other match
    x = rep1(x, /EditedDate="[^"]*"/, 'EditedDate="' + NOW + '"', 'edited date');
    x = rep1(x, 'SoftwareRevision="v37.00">' + EOL + '<Parameters>', 'SoftwareRevision="v37.00">' + EOL + L([
      '<Description>',
      '<![CDATA[Moving average of the last WindowSize inputs (max 100)]]>',
      '</Description>',
      '<RevisionNote>',
      '<![CDATA[-1.0 running sum over a circular buffer 7/8/25',
      '-1.1 sum rebuilt from the buffer every call; a WindowSize change restarts the average 12/14/26]]>',
      '</RevisionNote>',
      '<Parameters>']), 'description');
    const local = (name, type, desc) => L([
      '<LocalTag Name="' + name + '" DataType="' + type + '" Radix="Decimal" ExternalAccess="None">',
      '<Description>',
      '<![CDATA[' + desc + ']]>',
      '</Description>',
      '<DefaultData Format="L5K">',
      '<![CDATA[0]]>',
      '</DefaultData>',
      '<DefaultData Format="Decorated">',
      '<DataValue DataType="' + type + '" Radix="Decimal" Value="0"/>',
      '</DefaultData>',
      '</LocalTag>']);
    x = rep1(x, '</LocalTags>', local('LastWindowSize', 'INT', 'WindowSize at the last call') + EOL + local('i', 'DINT', 'Loop index') + EOL + '</LocalTags>', 'local tags');
    const ST = [
      '(* Clamp WindowSize to the buffer *)',
      'IF WindowSize > 100 THEN',
      '    WindowSize := 100;',
      'ELSIF WindowSize < 1 THEN',
      '    WindowSize := 1;',
      'END_IF;',
      '',
      '(* A WindowSize change restarts the average *)',
      'IF WindowSize <> LastWindowSize THEN',
      '    Count := 0;',
      '    Index := 0;',
      '    LastWindowSize := WindowSize;',
      'END_IF;',
      '',
      '(* Store the new value *)',
      'Buffer[Index] := Input;',
      'IF Count < WindowSize THEN',
      '    Count := Count + 1;',
      'END_IF;',
      '',
      '(* Sum the samples held, from the buffer every call: no running-sum drift *)',
      'Sum := 0.0;',
      'FOR i := 0 TO Count - 1 DO',
      '    Sum := Sum + Buffer[i];',
      'END_FOR;',
      'Average := Sum / Count;',
      '',
      '(* Next slot *)',
      'Index := (Index + 1) MOD WindowSize;',
    ];
    x = rep1(x, /<STContent>[\s\S]*?<\/STContent>/, '<STContent>' + EOL + ST.map((l, n) => '<Line Number="' + n + '">' + EOL + '<![CDATA[' + l + ']]>' + EOL + '</Line>').join(EOL) + EOL + '</STContent>', 'ST');
    fs.writeFileSync(f, x);
    console.log('wrote ' + f + ' (1.1, ' + ST.length + ' ST lines)');
  }
}
