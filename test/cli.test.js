'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { version } = require('../package.json');

const cli = join(__dirname, '..', 'bin', 'localesift.js');

function setup(t, files = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'localesift-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [name, contents] of Object.entries(files)) {
    writeFileSync(join(cwd, name), contents);
  }
  return (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 10000 });
    if (result.error) throw result.error;
    return result;
  };
}

test('help and version work without file paths', t => {
  const run = setup(t);
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: localesift/);
  const release = run('--version');
  assert.equal(release.status, 0);
  assert.equal(release.stdout.trim(), version);
});

test('rejects missing targets, invalid options and unknown formats', t => {
  const run = setup(t);
  for (const args of [['en.json'], ['--bogus'], ['--format'], ['--format', 'yaml']]) {
    const result = run(...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^localesift: /);
  }
});

test('reads UTF-8 with BOM, handles paths starting with a dash and prints a clean report', t => {
  const run = setup(t, {
    'source file.json': '\uFEFF{"welcome":"Hello, {name}!"}',
    '-zh.json': '\uFEFF{"welcome":"你好，{name}！"}'
  });
  const result = run('--', 'source file.json', '-zh.json');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\[OK\] -zh\.json/);
  assert.match(result.stdout, /0 issues across 1 target\./);
});

test('JSON preserves target order, clean targets and exact JSON Pointer paths', t => {
  const run = setup(t, {
    'en.json': '{"a/b~c":"Save"}',
    'fr.json': '{"a/b~c":"Enregistrer"}',
    'ja.json': '{}'
  });
  const result = run('en.json', 'fr.json', 'ja.json', '--format=json');
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const report = JSON.parse(result.stdout);
  assert.equal(report.source, 'en.json');
  assert.equal(report.total, 1);
  assert.deepEqual(report.results[0], { target: 'fr.json', issues: [] });
  assert.equal(report.results[1].target, 'ja.json');
  const [issue] = report.results[1].issues;
  assert.equal(issue.code, 'missing');
  assert.equal(issue.path, '/a~1b~0c');
  assert.ok(issue.detail);
});

test('--allow-extra ignores only extra findings and updates exit status and counts', t => {
  const run = setup(t, {
    'en.json': '{"a":"abc"}',
    'de.json': '{"a":"abc","b":"neu"}',
    'ja.json': '{"b":"xyz"}'
  });
  const strict = run('en.json', 'de.json');
  assert.equal(strict.status, 1);
  assert.match(strict.stdout, /\[extra\] \/b/);
  assert.equal(run('--allow-extra', 'en.json', 'de.json').status, 0);
  const mixed = run('en.json', 'ja.json', '--allow-extra', '--format', 'json');
  assert.equal(mixed.status, 1);
  const report = JSON.parse(mixed.stdout);
  assert.equal(report.total, 1);
  assert.deepEqual(report.results[0].issues.map(i => i.code), ['missing']);
});

test('bad inputs identify the file and suppress partial output', t => {
  const run = setup(t, {
    'en.json': '{"a":"abc"}',
    'de.json': '{}',
    'broken.json': '{"key":private-text}',
    'array.json': '[]',
    'binary.json': Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d])
  });
  for (const [name, pattern] of [
    ['absent.json', /cannot read/], ['broken.json', /invalid JSON/],
    ['array.json', /JSON object/], ['binary.json', /UTF-8/]
  ]) {
    const result = run('en.json', 'de.json', name, '--format', 'json');
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.includes(name));
    assert.match(result.stderr, pattern);
    assert.doesNotMatch(result.stderr, /private-text/);
  }
});

test('GitHub output escapes file properties and untrusted data without spawning extra commands', t => {
  const key = 'a%0A\r\n::warning::bad##[warning]\x1b';
  const run = setup(t, {
    'en.json': JSON.stringify({ [key]: 'hello' }),
    'a,b%.json': '{}'
  });
  const github = run('en.json', 'a,b%.json', '--format', 'github');
  assert.equal(github.status, 1);
  assert.match(github.stdout, /^::error file=a%2Cb%25\.json,title=LocaleSift \(missing\)::\/a%250A/);
  assert.equal(github.stdout.trim().split(/\r?\n/).length, 2);
  assert.doesNotMatch(github.stdout, /##\[|\x1b/);
  const json = run('en.json', 'a,b%.json', '--format', 'json');
  assert.doesNotMatch(json.stdout, /##\[/);
  assert.equal(JSON.parse(json.stdout).results[0].issues[0].path, '/' + key);
});
