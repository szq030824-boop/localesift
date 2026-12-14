'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { parse, detect } = require('../src/catalog.js');

test('adapter prioritizes file extensions and recognizes pasted game catalogs', () => {
  assert.equal(detect('HUD.LuA', '{}'), 'lua');
  assert.equal(detect('quests.en.csv', '{"save":"Save"}'), 'csv');
  assert.equal(detect('x.JSON', 'return {}'), 'json');
  assert.equal(detect('', '\uFEFF   {"name":"A", "score":0}'), 'json');
  assert.equal(detect('', '\nkey,English,Español\nkey1,One,Uno'), 'csv');
  assert.equal(detect('', '"name","value"\r\n"open","Open"'), 'csv');
  assert.equal(detect('', 'local,en,fr\nx,go,allez'), 'csv');
  assert.equal(detect('', ' -- catalog\nreturn {title = "Play"}'), 'lua');
  assert.equal(detect('', 'local t = {}; return t'), 'lua');
  assert.equal(detect('', 'return{a="b"}'), 'lua');
  assert.equal(detect('', '{ ["a.b"] = "Play" }'), 'lua');
  assert.equal(detect('', '{title="Play", desc="Now"}'), 'lua');
});

test('adapter keeps original JSON offsets, rejects bad objects and redacts errors', () => {
  const text = '\uFEFF {"🎮": {"a/b": "继续"}}';
  const result = parse(text, 'json', 'stale');
  const range = result.locate('/🎮/a~1b');
  assert.equal(text.slice(range.start, range.end), '"继续"');
  assert.deepEqual(result.columns, []);
  assert.equal(result.column, '');
  assert.equal(result.locate('/invisible'), null);
  assert.throws(() => parse('[]', 'json'), /JSON object/);
  assert.throws(() => parse('null', 'json'), /JSON object/);
  assert.throws(() => parse('{"a":secret-text}', 'json'), e => /invalid JSON/.test(e.message) && !e.message.includes('secret-text'));
  assert.throws(() => parse('hello', 'yaml'), /json, lua or csv/);
});

test('adapter runs as a browser script with lazily resolved parser globals', () => {
  const browser = {};
  vm.runInNewContext(readFileSync(require.resolve('../src/catalog.js'), 'utf8'), browser);
  assert.deepEqual(Object.keys(browser), ['LocaleSiftCatalog']);
  const adapter = browser.LocaleSiftCatalog;
  assert.equal(adapter.detect('ui.lua', ''), 'lua');
  browser.LocaleSiftLocations = require('../src/locations.js');
  assert.equal(adapter.parse('{"x":"A"}').locate('/x').start, 5);
  const locate = () => null;
  browser.LocaleSiftLua = { parse: text => ({ data: { text }, locate }) };
  browser.LocaleSiftCSV = { parse: (text, column) => ({ data: { text }, locate, columns: ['en', 'ja'], column }) };
  assert.equal(adapter.parse('return {}', 'lua').locate, locate);
  assert.equal(adapter.parse('return {}', 'lua').column, '');
  assert.equal(adapter.parse('key,en,ja', 'csv', 'ja').column, 'ja');
});

test('Lua and CSV values can be selected by the same JSON Pointer', () => {
  const lua = 'return { ["a/b~c"] = "Pick up" }';
  const csv = 'key,en,zh-CN\r\na/b~c,Pick up,拾取\r\n';
  for (const [text, format, column, raw] of [[lua, 'lua', '', '"Pick up"'], [csv, 'csv', 'zh-CN', '拾取']]) {
    const catalog = parse(text, format, column);
    const span = catalog.locate('/a~1b~0c');
    assert.equal(text.slice(span.start, span.end), raw);
    assert.equal(catalog.locate('/missing'), null);
  }
});

function runWithFiles(t, files) {
  const cwd = mkdtempSync(join(tmpdir(), 'localesift-formats-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text);
  const cli = join(__dirname, '..', 'bin', 'localesift.js');
  return (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 10000 });
    if (result.error) throw result.error;
    return result;
  };
}

test('CLI compares two columns of one CSV and records both headers', t => {
  const run = runWithFiles(t, { 'quest.csv': '\uFEFFkey,en,zh-CN,fr\r\ncoin,Get {count},获得 {n},Gagner {count}\r\n' });
  const bad = run('quest.csv', '--source-column', 'en', '--target-column=zh-CN', '--format=json');
  assert.equal(bad.status, 1, bad.stderr);
  const report = JSON.parse(bad.stdout);
  assert.equal(report.source, 'quest.csv');
  assert.equal(report.sourceColumn, 'en');
  assert.equal(report.results[0].target, 'quest.csv');
  assert.equal(report.results[0].targetColumn, 'zh-CN');
  assert.equal(report.total, 1);
  assert.equal(report.results[0].issues[0].code, 'placeholder');
  const good = run('quest.csv', '--source-column=en', '--target-column', 'fr');
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /\[OK\] quest\.csv \[fr\]/);
  const annotation = run('quest.csv', '--source-column=en', '--target-column=zh-CN', '--format', 'github');
  assert.match(annotation.stdout, /^::error file=quest\.csv,title=LocaleSift \(placeholder\)::\[zh-CN\] \/coin/);
});

test('CLI mixes CSV, JSON and Lua while keeping the JSON-only schema unchanged', t => {
  const run = runWithFiles(t, {
    'ui.json': '{"play":"Start","title":"Hello {name}"}',
    'fr.LUA': 'return { play = "Jouer", title = "Salut {name}" }',
    'hud.csv': 'id,en,ja\nplay,Start,開始\ntitle,Hello {name},ようこそ {name}\n'
  });
  const converted = run('ui.json', 'fr.LUA', 'hud.csv', '--target-column', 'ja', '--format', 'json');
  assert.equal(converted.status, 0, converted.stderr);
  assert.deepEqual(JSON.parse(converted.stdout), {
    source: 'ui.json', total: 0,
    results: [{ target: 'fr.LUA', issues: [] }, { target: 'hud.csv', targetColumn: 'ja', issues: [] }]
  });
  assert.equal(run('hud.csv', 'fr.LUA', '--source-column', 'en').status, 0);
  assert.equal(run('fr.LUA', 'ui.json', 'hud.csv').status, 0);
});

test('CLI rejects invalid CSV column selections and never emits partial reports', t => {
  const run = runWithFiles(t, {
    'ui.json': '{"x":"Title"}', 'ui.lua': 'return { x = "Title" }',
    'sheet.csv': 'key,en,zh\nx,Title,标题\n', 'bad.csv': 'key,en\nx,"unterminated',
    'bad.lua': 'return {x = compute()}'
  });
  for (const args of [
    ['sheet.csv', '--source-column', 'en'],
    ['sheet.csv', '--source-column=en', '--target-column=en'],
    ['sheet.csv', '--source-column=en', '--target-column=missing'],
    ['sheet.csv', '--source-column=en', '--target-column='],
    ['sheet.csv', '--source-column', '--target-column=zh'],
    ['sheet.csv', '--source-column=en', '--source-column=zh', '--target-column=zh'],
    ['ui.json', 'ui.lua', '--target-column=zh'],
    ['ui.lua', 'sheet.csv', '--source-column=en'],
    ['ui.json', 'ui.lua', 'bad.csv'], ['ui.json', 'ui.lua', 'bad.lua']
  ]) {
    const result = run(...args, '--format=json');
    assert.equal(result.status, 2, args.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^localesift: /);
    if (args[2]?.startsWith('bad.')) assert.ok(result.stderr.includes(args[2]));
  }
});
