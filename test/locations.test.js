"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { locate } = require("../src/locations.js");

function selected(text, pointer) {
  const range = locate(text, pointer);
  return range && text.slice(range.start, range.end);
}

test("ranges include quotes, escapes and complete containers, excluding outer whitespace", () => {
  const value = '{"items": [ false, { "text": "😀 \\"{,}:\\"\\\\ " }, null, -2.0e+7 ], "ok":true}';
  const text = " \r\n " + value + " \t\n";
  assert.equal(selected(text, ""), value);
  assert.equal(selected(text, "/items"), '[ false, { "text": "😀 \\"{,}:\\"\\\\ " }, null, -2.0e+7 ]');
  assert.equal(selected(text, "/items/0"), "false");
  assert.equal(selected(text, "/items/1"), '{ "text": "😀 \\"{,}:\\"\\\\ " }');
  assert.equal(selected(text, "/items/1/text"), '"😀 \\"{,}:\\"\\\\ "');
  assert.equal(selected(text, "/items/2"), "null");
  assert.equal(selected(text, "/items/3"), "-2.0e+7");
  assert.deepEqual(locate(text, "/ok"), { start: text.indexOf("true"), end: text.indexOf("true") + 4 });
  assert.equal(selected("  42\n", ""), "42");
});

test("decoded keys, empty keys and JSON Pointer escapes match literally", () => {
  const text = '{"\\u0061/b":{"~1":{"":{"\\n":1}}},"__proto__":{"constructor":[]}, "01":{}}';
  assert.equal(selected(text, "/a~1b/~01//\n"), "1");
  assert.equal(selected(text, "/__proto__/constructor"), "[]");
  assert.equal(selected(text, "/01"), "{}");
  assert.equal(selected('{"": "[ ]"}', "/"), '"[ ]"');
});

test("paths with invalid syntax, wrong ancestors or noncanonical array indices are absent", () => {
  const text = '{"a":[{"k":1}],"b":{"c":2},"~2":3}';
  for (const path of ["a", "#/a", "/~2", "/~", "/c", "/b/k", "/a/1", "/a/00", "/a/-", "/a/0/k/0"]) {
    assert.equal(locate(text, path), null, path);
  }
});

test("the last occurrence wins, including when it replaces an entire branch", () => {
  const text = '{"x":{"k":1},"x":{"k":2,"\\u006b":3},"a":[4],"a":{}}';
  assert.equal(selected(text, "/x/k"), "3");
  assert.equal(selected(text, "/x"), '{"k":2,"\\u006b":3}');
  assert.equal(locate(text, "/a/0"), null);
  assert.equal(locate('{"x":{"k":1},"x":2}', "/x/k"), null);
});

test("deep arrays do not consume the JavaScript call stack", () => {
  const depth = 12000;
  const text = "[".repeat(depth) + "1" + "]".repeat(depth);
  assert.deepEqual(locate(text, "/0".repeat(depth)), { start: depth, end: depth + 1 });
});

test("the classic script exposes the editor API without a module loader", () => {
  const context = {};
  vm.runInNewContext(readFileSync(require.resolve("../src/locations.js"), "utf8"), context);
  assert.equal(context.LocaleSiftLocations.locate('{"id":0}', "/id").start, 6);
});
