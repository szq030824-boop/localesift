#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');
const { version } = require('../package.json');
const { audit } = require('../src/audit.js');
const { detect, parse } = require('../src/catalog.js');
const { resolve } = require('node:path');

const help = `Usage: localesift SOURCE TARGET [TARGET2 ...] [options]
       localesift SHEET.csv --source-column NAME --target-column NAME [options]

Compare game translations in JSON objects, Lua tables or CSV files.
The first CSV column contains keys. The first value column is the default.

  --source-column NAME        Select the source CSV header
  --target-column NAME        Select this header in every CSV target
  --format text|json|github   Text (default), JSON or GitHub Actions annotations
  --allow-extra               Ignore keys and array items found only in a target
  --                          Treat all remaining arguments as file paths
  -h, --help                  Show this help
  -v, --version               Show the version

Examples:
  localesift en.json fr.lua zh.csv --format github
  localesift game.csv --source-column en --target-column zh-CN
Exit codes: 0 clean, 1 discrepancies, 2 invalid arguments or input.`;

function parseArgs(args) {
  const files = [];
  let format = 'text';
  let allowExtra = false;
  const columns = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') {
      files.push(...args.slice(i + 1));
      break;
    }
    if (arg === '--help' || arg === '-h') return { info: help };
    if (arg === '--version' || arg === '-v') return { info: version };
    if (arg === '--allow-extra') {
      allowExtra = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      format = arg === '--format' ? args[++i] : arg.slice('--format='.length);
      if (!['text', 'json', 'github'].includes(format)) {
        throw new Error('--format requires text, json or github');
      }
    } else if (/^--(?:source|target)-column(?:=|$)/.test(arg)) {
      const option = arg.split('=', 1)[0];
      const value = arg === option ? args[++i] : arg.slice(option.length + 1);
      if (!value?.trim() || (arg === option && value.startsWith('--'))) {
        throw new Error(`${option} requires a CSV header name`);
      }
      if (columns[option]) throw new Error(`Duplicate option ${option}`);
      columns[option] = value;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option ${arg}. Use --help for usage.`);
    } else {
      files.push(arg);
    }
  }
  const sourceColumn = columns['--source-column'];
  const targetColumn = columns['--target-column'];
  if (!files.length || (files.length === 1 && !(sourceColumn && targetColumn))) {
    throw new Error('Specify a source and at least one target, or a CSV with both column options. Use --help for usage.');
  }
  return { files, format, allowExtra, sourceColumn, targetColumn };
}

function readLocale(file) {
  let bytes;
  try {
    bytes = readFileSync(file);
  } catch (error) {
    throw new Error(`${file}: cannot read file (${error.code})`);
  }
  let text;
  try {
    // The decoder strips one UTF-8 BOM and rejects invalid byte sequences.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${file}: expected UTF-8 text`);
  }
  return { file, text, kind: detect(file, text) };
}

function selectLocale({ file, text, kind }, column) {
  try {
    return parse(text, kind, column);
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
}

// Make controls and the legacy Actions command prefix visible in untrusted text.
function logText(text) {
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]|#(?=#\[)/g,
    ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
}

function annotationData(text) {
  return logText(text).replaceAll('%', '%25');
}

function printReport(report, format) {
  if (format === 'json') {
    // Escape the legacy command prefix while keeping the JSON round-trippable.
    console.log(JSON.stringify(report, null, 2).replaceAll('##[', '\\u0023#['));
    return;
  }
  for (const { target, issues, targetColumn } of report.results) {
    const column = targetColumn ? ` [${targetColumn}]` : '';
    if (format === 'text') console.log(`[${issues.length ? 'FAIL' : 'OK'}] ${logText(target + column)}`);
    for (const { code, path, detail } of issues) {
      const message = `${path || '(root)'} — ${detail}`;
      if (format === 'github') {
        const file = annotationData(target).replaceAll(':', '%3A').replaceAll(',', '%2C');
        console.log(`::error file=${file},title=LocaleSift (${code})::${annotationData(column ? column.trimStart() + " " + message : message)}`);
      } else {
        console.log(`  [${code}] ${logText(message)}`);
      }
    }
  }
  const count = report.results.length;
  console.log(`${report.total} issue${report.total === 1 ? '' : 's'} across ${count} target${count === 1 ? '' : 's'}.`);
}

function main(args) {
  const { files, format, allowExtra, sourceColumn, targetColumn, info } = parseArgs(args);
  if (info) {
    console.log(info);
    return 0;
  }
  const [source, ...targets] = files;
  const input = readLocale(source);
  if (sourceColumn && input.kind !== 'csv') {
    throw new Error('--source-column requires a CSV source');
  }
  const reference = selectLocale(input, sourceColumn);
  if (!targets.length) targets.push(source);
  let hasCsvTarget = false;
  // Only emit a report once every file has been read and checked successfully.
  const results = targets.map(target => {
    const sameFile = resolve(source) === resolve(target);
    const current = sameFile ? input : readLocale(target);
    const translation = selectLocale(current, targetColumn);
    if (current.kind === 'csv') {
      hasCsvTarget = true;
      if (sameFile && translation.column === reference.column) {
        throw new Error(`${source}: select different CSV columns for the source and target`);
      }
    }
    const issues = audit(reference.data, translation.data);
    return {
      target,
      ...(translation.column && { targetColumn: translation.column }),
      issues: allowExtra ? issues.filter(issue => issue.code !== 'extra') : issues
    };
  });
  if (targetColumn && !hasCsvTarget) throw new Error('--target-column requires a CSV target');
  const total = results.reduce((sum, result) => sum + result.issues.length, 0);
  printReport({ source, ...(reference.column && { sourceColumn: reference.column }), results, total }, format);
  return total ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`localesift: ${logText(error.message)}`);
  process.exitCode = 2;
}
