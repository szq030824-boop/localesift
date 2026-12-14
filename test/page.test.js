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
  assert.deepEqual(files, ["src/audit.js", "src/locations.js", "web/app.js"]);
  for (const file of files) new vm.Script(read(file), { filename: file });
});

test("the browser and CLI share the same example with five navigable findings", () => {
  const [source, target] = Array.from(page.matchAll(/<textarea [^>]+>([\s\S]*?)<\/textarea>/g), item => item[1]);
  assert.equal(source.trim(), read("examples/en.json").trim());
  assert.equal(target.trim(), read("examples/zh-CN.json").trim());
  const issues = audit(JSON.parse(source), JSON.parse(target));
  assert.deepEqual(issues.map(i => i.code).sort(), ["empty", "extra", "missing", "placeholder", "type"]);
  for (const issue of issues) {
    assert.ok(locate(issue.code === "missing" ? source : target, issue.path));
  }
  assert.deepEqual(audit(JSON.parse(source), JSON.parse(read("examples/zh-CN.fixed.json"))), []);
});
