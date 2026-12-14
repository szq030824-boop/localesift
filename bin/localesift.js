#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');
const { version } = require('../package.json');
const { audit } = require('../src/audit.js');

const help = `Usage: localesift SOURCE.json TARGET.json [TARGET2.json ...] [options]

Compare one or more translations against a reference JSON object.

  --format text|json|github   Text (default), JSON or GitHub Actions annotations
  --allow-extra               Ignore keys and array items found only in a target
  --                          Treat all remaining arguments as file paths
  -h, --help                  Show this help
  -v, --version               Show the version

Example: localesift en.json fr.json zh.json --format github
Exit codes: 0 clean, 1 discrepancies, 2 invalid arguments or input.`;

function parseArgs(args) {
  const files = [];
  let format = 'text';
  let allowExtra = false;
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
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option ${arg}. Use --help for usage.`);
    } else {
      files.push(arg);
    }
  }
  if (files.length < 2) throw new Error('Specify a source and at least one target. Use --help for usage.');
  return { files, format, allowExtra };
}

function loadLocale(file) {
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
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    // Recent Node versions may include part of a translation in the error.
    const location = error.message.match(/(?:line \d+ column \d+|position \d+)/g)?.at(-1);
    throw new Error(`${file}: invalid JSON${location ? ' at ' + location : ''}`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${file}: expected a JSON object at the root`);
  }
  return value;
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
  for (const { target, issues } of report.results) {
    if (format === 'text') console.log(`[${issues.length ? 'FAIL' : 'OK'}] ${logText(target)}`);
    for (const { code, path, detail } of issues) {
      const message = `${path || '(root)'} — ${detail}`;
      if (format === 'github') {
        const file = annotationData(target).replaceAll(':', '%3A').replaceAll(',', '%2C');
        console.log(`::error file=${file},title=LocaleSift (${code})::${annotationData(message)}`);
      } else {
        console.log(`  [${code}] ${logText(message)}`);
      }
    }
  }
  const count = report.results.length;
  console.log(`${report.total} issue${report.total === 1 ? '' : 's'} across ${count} target${count === 1 ? '' : 's'}.`);
}

function main(args) {
  const { files, format, allowExtra, info } = parseArgs(args);
  if (info) {
    console.log(info);
    return 0;
  }
  const [source, ...targets] = files;
  const reference = loadLocale(source);
  // Only emit a report once every file has been read and checked successfully.
  const results = targets.map(target => {
    const issues = audit(reference, loadLocale(target));
    return { target, issues: allowExtra ? issues.filter(issue => issue.code !== 'extra') : issues };
  });
  const total = results.reduce((sum, result) => sum + result.issues.length, 0);
  printReport({ source, results, total }, format);
  return total ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`localesift: ${logText(error.message)}`);
  process.exitCode = 2;
}
