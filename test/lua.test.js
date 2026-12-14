"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { parse } = require("../src/lua.js");

function rejects(source, pattern = /./) {
  assert.throws(() => parse(source), error => {
    assert.ok(error instanceof SyntaxError);
    assert.match(error.message, /^Lua line \d+, column \d+:/);
    assert.match(error.message, pattern);
    return true;
  });
}

test("Lua catalogs accept bare, returned and local tables with static values", () => {
  const source = '{ hud = { hp = "HP {n}", visible = false; }, ["角色"] = \'武士\', items = {"剑", "盾"}, }';
  const expected = { hud: { hp: "HP {n}", visible: false }, 角色: "武士", items: ["剑", "盾"] };
  for (const chunk of [source, "return " + source, "local strings = " + source + "; return strings;"]) {
    assert.deepEqual(parse(chunk).data, expected);
  }
  assert.deepEqual(parse("return {a=-.5, b=1e-3, c=0xAB, d=true, e={}, f=- 200}").data,
    { a: -0.5, b: 0.001, c: 171, d: true, e: {}, f: -200 });
});

test("Lua comments, escaped quotes, long strings and line endings are distinct", () => {
  const source = "\ufeff-- 🗡 game\r\nlocal inventory --[=[ ignores ]] } ]=]\n = {\r\n" +
    '  ["use"] = [==[\r\nUse ]] now\r\n-- keep this ]==], -- trailing\n' +
    "  a = 'tab\\tand\\z   \n  quote\\'!', b = \"\\\"word\\\"\\\\\", c = 'x\\\r\ny',\n" +
    "} --[[done]]\nreturn inventory";
  assert.deepEqual(parse(source).data, {
    use: "Use ]] now\n-- keep this ", a: "tab\tandquote'!", b: '"word"\\', c: "x\ny"
  });
});

test("Lua byte and Unicode escapes decode into text", () => {
  const source = '{ greeting = "\\228\\189\\160\\xe5\\xa5\\xbd\\u{1F3AE}", music="\\a\\b\\f\\r\\v\\n\\0" }';
  assert.deepEqual(parse(source).data, { greeting: "你好🎮", music: "\x07\b\f\r\v\n\0" });
  for (const escape of ["\\xF", "\\256", "\\xFF", "\\u{DFFF}", "\\u{110000}", "\\q"]) {
    rejects('{ message="' + escape + '" }', /escape/i);
  }
});

test("Lua UTF-16 ranges include the literal and escape JSON Pointer keys", () => {
  const text = '-- 🎮\n return { ["a~/"] = { [""] = { [2] = -1, [1] = "🙂", } }, x = [[hero]] };';
  const { data, locate } = parse(text);
  assert.deepEqual(data, { "a~/": { "": ["🙂", -1] }, x: "hero" });
  const extract = path => {
    const { start, end } = locate(path);
    return text.slice(start, end);
  };
  assert.equal(extract(""), text.slice(text.indexOf("{"), -1));
  assert.equal(extract("/a~0~1//0"), '"🙂"');
  assert.equal(extract("/a~0~1//1"), "-1");
  assert.equal(extract("/a~0~1/"), '{ [2] = -1, [1] = "🙂", }');
  assert.equal(extract("/x"), "[[hero]]");
  assert.equal(locate("/a~0~1//2"), null);
  assert.equal(locate("/unknown"), null);
});

test("Lua keys are own properties, including prototype and reserved names", () => {
  const { data } = parse('{ __proto__ = { good = true }, constructor = "", ["return"]="Back" }');
  assert.equal(Object.getPrototypeOf(data), Object.prototype);
  assert.equal(Object.hasOwn(data, "__proto__"), true);
  assert.equal(data.__proto__.good, true);
  assert.equal(data.good, undefined);
  assert.equal(data.constructor, "");
  assert.equal(data.return, "Back");
  rejects('{ a=1, ["\\97"]=2 }', /Duplicate/);
  rejects('{ a={ [1]="a", [1]="b" } }', /Duplicate/);
});

test("Lua input never accepts dynamic expressions or extra statements", () => {
  for (const chunk of ["", "return fetch()", "strings={}", "local t={} return u",
    "local t={} t.x=1 return t", "return {a=f()}", "return {a=1+2}", 'return {a="x".."y"}',
    "return {a=function() end}", "return {a=other.key}", "return {a=nil}", "return {} ; run()",
    "{[expr]=true}", "{return=1}", "return {} {}"]) rejects(chunk);
});

test("Lua malformed tables report line and column and reject ambiguous data", () => {
  assert.throws(() => parse('return {\r\n  key="ok",\r\n  key="again"\r\n}'),
    { name: "SyntaxError", line: 3, column: 3 });
  for (const chunk of ['{"a"}', "{a={1, key=2}}", "{a={[1]=1,2}}", "{a={[3]=1}}",
    "{a={[0]=1}}", "{a={[1.5]=1}}", "{a={[9007199254740991]=2}}", "{a=1e1000}",
    "{a=9007199254740992}", "{a=1 b=2}", "{a=1,", "{a='b}", "{a=[[no}", "--[[unterminated",
    "{a='x\ny'}", "{a=1,,}"]) rejects(chunk);
  rejects("{a=".repeat(2000) + "1" + "}".repeat(2000), /128/);
  assert.throws(() => parse(null), TypeError);
});

test("Lua browser entry point exposes the same parser without Node dependencies", () => {
  const browser = {};
  vm.runInNewContext(readFileSync(require.resolve("../src/lua.js"), "utf8"), browser);
  assert.deepEqual(Object.keys(browser), ["LocaleSiftLua"]);
  assert.equal(browser.LocaleSiftLua.parse('return { label = "Play" }').data.label, "Play");
});
