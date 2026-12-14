"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { audit } = require("../src/audit.js");

function compare(source, target) {
  return audit({ message: source }, { message: target });
}

test("accepts JSON objects and identifies which root is invalid", () => {
  for (const invalid of [null, [], "text", 0, false, undefined, new Date()]) {
    assert.throws(() => audit(invalid, {}), { name: "TypeError", message: /^Source/ });
    assert.throws(() => audit({}, invalid), { name: "TypeError", message: /^Target/ });
  }
  assert.deepEqual(audit(Object.create(null), {}), []);
});

test("reports missing or extra subtrees once and does not descend into a type mismatch", () => {
  const source = { menu: { open: "Open", close: "Close" }, nav: ["Home"] };
  const target = { nav: { home: "首页" }, title: { top: "标题" } };
  assert.deepEqual(audit(source, target), [
    { code: "missing", path: "/menu", detail: "Missing object in translation." },
    { code: "type", path: "/nav", detail: "Expected array, found object." },
    { code: "extra", path: "/title", detail: "Unexpected object in translation." },
  ]);
});

test("compares arrays by numeric index and objects by sorted key", () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ label: "Item " + i }));
  const source = { z: "End", list: items, a: "Start" };
  const target = { list: items.slice(0, 11).map(() => ({ label: "条目" })) };
  target.list[10].label = null;
  target.list[2].label = " ";
  const expected = [
    ["/a", "missing"], ["/list/2/label", "empty"], ["/list/10/label", "type"],
    ["/list/11", "missing"], ["/z", "missing"],
  ];
  assert.deepEqual(audit(source, target).map(f => [f.path, f.code]), expected);
  assert.equal(audit(target, source).find(f => f.path === "/list/11").code, "extra");
});

test("escapes JSON Pointer segments and treats inherited names as ordinary keys", () => {
  const source = JSON.parse('{"__proto__":null,"constructor":0,"toString":false,"":{"~/a.b~1":"ok"}}');
  const target = JSON.parse('{"":{},"prototype":null}');
  assert.deepEqual(audit(source, target).map(f => [f.path, f.code]), [
    ["//~0~1a.b~01", "missing"], ["/__proto__", "missing"], ["/constructor", "missing"],
    ["/prototype", "extra"], ["/toString", "missing"],
  ]);
});

test("compares JSON types including null, without judging literal values", () => {
  assert.deepEqual(compare([null, true, 1, "Yes"], [null, false, 2, "是"]), []);
  assert.deepEqual(compare([null, {}, false], [0, [], "no"]).map(f => f.detail), [
    "Expected null, found number.", "Expected object, found array.",
    "Expected boolean, found string.",
  ]);
});

test("reports blank translations once, with no duplicate placeholder warning", () => {
  for (const blank of ["", " \t\u3000\n"]) {
    assert.deepEqual(compare("Hi {name}", blank).map(f => f.code), ["empty"]);
    assert.deepEqual(compare("", blank), []);
    assert.deepEqual(compare(blank, "Text"), []);
  }
});

test("matches simple named tokens across languages and ignores surrounding whitespace", () => {
  const a = "Hi {{ user.name }}: ${order-id} {0} {名字} {foo_bar}";
  const b = "{名字} {foo_bar} { 0 } ${order-id} {{user.name}}";
  assert.deepEqual(compare(a, b), []);
});

test("distinguishes token syntax, case, counts and unexpected markers", () => {
  assert.deepEqual(compare("{x} {x} {x} {{y}}", "{x} ${y} {X}"), [{
    code: "placeholder", path: "/message",
    detail: "Missing {x} ×2, {{y}}. Unexpected ${y}, {X}.",
  }]);
  assert.equal(compare("{a}", "{{a}}")[0].code, "placeholder");
  assert.equal(compare("Message", "消息 {new}")[0].code, "placeholder");
});

test("does not extract partial tokens from malformed braces or code blocks", () => {
  assert.deepEqual(compare("{{a} {b}} {{{c}}} { const n = 1 } {}", "text"), []);
  assert.equal(compare("{{a}}", "{{a}")[0].code, "placeholder");
});

test("numbered printf arguments can reorder but cannot change type or count", () => {
  assert.deepEqual(compare("%1$s has %2$04d points", "%2$d 分，%1$s"), []);
  assert.equal(compare("%1$s %2$d", "%2$s %1$d")[0].code, "placeholder");
  assert.equal(compare("%1$s %1$s", "%1$s")[0].detail, "Missing %1$s.");
});

test("unnumbered printf arguments preserve order, ignoring width and precision", () => {
  assert.deepEqual(compare("%s %04d %.2f", "%s %d %f"), []);
  assert.match(compare("%s %d", "%d %s")[0].detail, /%s \(argument 1\)/);
  assert.match(compare("%s %s", "%s")[0].detail, /argument 2/);
});

test("escaped percent signs do not create phantom placeholders", () => {
  assert.deepEqual(compare("%%s 25% discount %%1$d", "折扣 25%"), []);
  assert.deepEqual(compare("%%%s", "%s"), []);
  assert.equal(compare("%%s", "%s")[0].code, "placeholder");
});

test("accepts frozen inputs and handles shared references without mutating them", () => {
  const shared = Object.freeze({ a: "Hi" });
  const source = Object.freeze({ x: shared, y: shared });
  const target = Object.freeze({ x: {}, y: { a: "你好" } });
  assert.deepEqual(audit(source, target).map(f => f.path), ["/x/a"]);
});

test("handles deep catalogs iteratively and rejects paired circular references", () => {
  let source = "Text";
  let target = "";
  for (let i = 0; i < 12000; i++) {
    source = { k: source };
    target = { k: target };
  }
  assert.equal(audit(source, target)[0].path, "/k".repeat(12000));
  source.loop = source;
  target.loop = target;
  assert.throws(() => audit(source, target), /cycles/);
});

test("bounds the number of markers listed in a finding", () => {
  const detail = compare("%s".repeat(10000), "Text")[0].detail;
  assert.match(detail, /…/);
  assert.ok(detail.length < 100);
  assert.deepEqual(compare("%" + "0".repeat(50000), "Text"), []);
});

test("classic browser script exposes only the LocaleSift namespace", () => {
  const browser = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../src/audit.js"), "utf8"), browser);
  assert.deepEqual(Object.keys(browser), ["LocaleSift"]);
  const source = { hello: "Hey {{name}}" };
  const target = { hello: "你好" };
  assert.equal(JSON.stringify(browser.LocaleSift.audit(source, target)), JSON.stringify(audit(source, target)));
});
