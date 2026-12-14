"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { audit } = require("../src/audit.js");
const { locate } = require("../src/locations.js");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const page = read("index.html");

test("controls, labels and icon references resolve to unique IDs", () => {
  const ids = Array.from(page.matchAll(/\bid="([^"]+)"/g), item => item[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of page.matchAll(/(?:href="#|for="|aria-labelledby=")([^"]+)"/g)) {
    assert.ok(ids.includes(id), id);
  }
  for (const [, id] of read("web/app.js").matchAll(/\$\("#([\w-]+)"\)/g)) {
    assert.ok(ids.includes(id), id);
  }
});

test("the browser script references exist and parse as classic JavaScript", () => {
  const files = Array.from(page.matchAll(/<script src="([^"]+)"/g), item => item[1]);
  assert.deepEqual(files, ["src/audit.js", "src/locations.js", "src/lua.js", "src/csv.js", "src/catalog.js", "web/app.js"]);
  for (const file of files) new vm.Script(read(file), { filename: file });
});

test("the original JSON fixtures still have five navigable findings", () => {
  const source = read("examples/en.json");
  const target = read("examples/zh-CN.json");
  const issues = audit(JSON.parse(source), JSON.parse(target));
  assert.deepEqual(issues.map(i => i.code).sort(), ["empty", "extra", "missing", "placeholder", "type"]);
  for (const issue of issues) {
    assert.ok(locate(issue.code === "missing" ? source : target, issue.path));
  }
  assert.deepEqual(audit(JSON.parse(source), JSON.parse(read("examples/zh-CN.fixed.json"))), []);
});

test("both panels and the example switcher offer exactly the three supported formats", () => {
  const samples = Array.from(page.matchAll(/data-sample="(\w+)"/g), m => m[1]);
  assert.deepEqual(samples, ["lua", "csv", "json"]);
  const panels = Array.from(page.matchAll(/<select class="format">(.+?)<\/select>/g), m => m[1]);
  assert.equal(panels.length, 2);
  for (const panel of panels) {
    assert.deepEqual(Array.from(panel.matchAll(/value="(\w+)"/g), m => m[1]), samples);
  }
  assert.equal(page.match(/class="column-bar"/g).length, 2);
  assert.equal(page.match(/accept="\.json,\.lua,\.csv,/g).length, 2);
});

test("classic scripts parse the game examples and locate each finding across formats", () => {
  const browser = { TextDecoder };
  for (const [, file] of page.matchAll(/<script src="(src\/[^"]+)"/g)) {
    vm.runInNewContext(read(file), browser, { filename: file });
  }
  const { parse } = browser.LocaleSiftCatalog;
  const en = parse(read("examples/game.en.lua"), "lua");
  const zh = parse(read("examples/game.zh-CN.lua"), "lua");
  const csv = read("examples/game.csv");
  const reference = parse(csv, "csv", "en");
  const translated = parse(csv, "csv", "zh-CN");
  for (const [a, b] of [[en, zh], [reference, translated], [en, translated]]) {
    const findings = browser.LocaleSift.audit(a.data, b.data);
    assert.deepEqual(Array.from(findings, issue => issue.code).sort(), ["control", "markup", "placeholder"]);
    for (const { path } of findings) {
      assert.ok(a.locate(path));
      assert.ok(b.locate(path));
    }
  }
  const fixed = parse(read("examples/game.fixed.csv"), "csv", "zh-CN");
  assert.equal(browser.LocaleSift.audit(reference.data, fixed.data).length, 0);
});
