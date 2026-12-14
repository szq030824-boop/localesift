"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { parse } = require("../src/csv.js");

test("first field is always the key and the first value column is the default", () => {
  const text = "TextID,en,zh-CN,ja\nui.start,Start,开始,開始\nhp,0001,0002,0003";
  for (const choice of [undefined, "", null]) {
    const { data, columns, column } = parse(text, choice);
    assert.deepEqual(columns, ["en", "zh-CN", "ja"]);
    assert.equal(column, "en");
    assert.deepEqual(data, { "ui.start": "Start", hp: "0001" });
  }
  assert.deepEqual(parse(text, "zh-CN").data, { "ui.start": "开始", hp: "0002" });
  assert.equal(parse(text, "ja").column, "ja");
  assert.throws(() => parse(text, "TextID"), /line 1: Unknown value column/);
  assert.throws(() => parse(text, "fr"), /line 1: Unknown value column/);
});

test("BOM, quoted headers, commas, doubled quotes and embedded line endings survive", () => {
  const text = '\uFEFF"键",en,"中文,简体"\r\n"npc,1","Say ""hi""","你好，""朋友""\r\n下一行"\r\n';
  assert.deepEqual(parse(text).data, { "npc,1": 'Say "hi"' });
  const { data, locate } = parse(text, "中文,简体");
  assert.equal(data["npc,1"], '你好，"朋友"\r\n下一行');
  const { start, end } = locate("/npc,1");
  assert.equal(text.slice(start, end), '"你好，""朋友""\r\n下一行"');
});

test("empty fields include final cells with and without a trailing line break", () => {
  for (const eol of ["\n", "\r\n", "\r"]) {
    for (const ending of ["", eol]) {
      const text = ["key,en,zh", 'a,,""', "b,1,"].join(eol) + ending;
      const zh = parse(text, "zh");
      assert.deepEqual(zh.data, { a: "", b: "" });
      assert.deepEqual(parse(text).data, { a: "", b: "1" });
      const at = text.length - ending.length;
      assert.deepEqual(zh.locate("/b"), { start: at, end: at });
      assert.equal(zh.locate("/a").end - zh.locate("/a").start, 2);
    }
  }
});

test("JSON Pointers escape literal slashes and tildes, offsets use UTF-16", () => {
  const text = ",en,zh\n🎮,Game,游戏\nfx.~1/a,💎, 奖励 ";
  const { data, locate } = parse(text, "zh");
  assert.equal(data["fx.~1/a"], " 奖励 ");
  assert.deepEqual(locate("/fx.~01~1a"), { start: text.indexOf(" 奖励 "), end: text.length });
  for (const absent of ["", "/fx.~1/a", "/fx.~01/a", "/missing", "/🎮/0"]) {
    assert.equal(locate(absent), null);
  }
});

test("special object property names are safe ordinary translation keys", () => {
  const { data } = parse("id,value\n__proto__,ready\nconstructor,ok\ntoString,done");
  assert.equal(data.__proto__, "ready");
  assert.equal(data.constructor, "ok");
  assert.equal(data.toString, "done");
  assert.equal(Object.getPrototypeOf(data), Object.prototype);
  assert.equal(Object.keys(data).length, 3);
});

test("missing columns, duplicate headers, blank keys and uneven records are errors", () => {
  for (const [text, reason] of [
    ["", /line 1: Expected a key column/],
    ["key", /line 1: Expected a key column/],
    ["id,en, ", /line 1: Empty value column/],
    ['id,en,"en"', /line 1: Duplicate column/],
    ["id,id", /line 1: Duplicate column/],
    ["id,en\n ,Start", /line 2: Empty translation key/],
    ['id,en\nfirst,"a\nb"\n"first",c', /line 4: Duplicate translation key/],
    ["id,en,ja\na,1", /line 2: Expected 3 fields, found 2/],
    ["id,en\na,1,2", /line 2: Expected 2 fields, found 3/],
  ]) assert.throws(() => parse(text), reason);
  assert.throws(() => parse(42), TypeError);
});

test("strict quoting errors report physical lines, even in unselected columns", () => {
  const prefix = 'id,en,zh\r\na,"one\r\ntwo",甲\r\nb,three,';
  assert.throws(() => parse(prefix + 'x"y'), /line 4: Quote inside/);
  assert.throws(() => parse(prefix + '"a\nb'), /line 4: Unclosed quoted/);
  assert.throws(() => parse(prefix + '"a\nb"c'), /line 5: Unexpected character/);
});

test("the browser and CLI expose the same CSV parser API", () => {
  const browser = {};
  vm.runInNewContext(readFileSync(require.resolve("../src/csv.js"), "utf8"), browser);
  assert.deepEqual(Object.keys(browser), ["LocaleSiftCSV"]);
  const text = "id,en,zh\na,yes,是";
  const result = browser.LocaleSiftCSV.parse(text, "zh");
  assert.equal(result.data.a, "是");
  assert.equal(result.locate("/a").start, text.indexOf("是"));
});

test("a renamed CSV column offers valid choices without switching languages", () => {
  const csv = require("../src/csv.js");
  assert.throws(() => csv.parse("key,en,zh-Hans\nstart,Start,开始", "zh-CN"), error => {
    assert.equal(error.code, "CSV_COLUMN_NOT_FOUND");
    assert.deepEqual(error.columns, ["en", "zh-Hans"]);
    return true;
  });
});
