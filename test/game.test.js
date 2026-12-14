"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { audit } = require("../src/audit.js");

function compare(left, right) {
  return audit({ menu: { "hp/level": left } }, { menu: { "hp/level": right } });
}

test("localized spans can move while keeping rich text arguments and nesting", () => {
  const source = "<b>Rank</b> <color=#f90><size=120%>Gold</size></color> <link=\"guild\">Guild</link>";
  const target = "<LINK=\"guild\">公会</link> <B>段位</b> <color=#f90><size=120%>黄金</size></color>";
  assert.deepEqual(compare(source, target), []);
});

test("format tags, links and inline icons preserve argument values and counts", () => {
  for (const [before, after] of [
    ["<color=#ff0>Coin</color>", "<color=#f00>金币</color>"],
    ["<size=16>Equip</size>", "<size=18>装备</size>"],
    ['<link="Loot">Loot</link>', '<link="loot">掉落</link>'],
    ['<sprite name="red gem">', '<sprite name="blue gem">'],
    ["<sprite=2>", "<sprite=3>"],
    ["<b>x</b><b>y</b>", "<b>甲乙</b>"],
    ["Stage<br>1", "第一关"],
    ["Go", "<i>出发</i>"]
  ]) {
    assert.deepEqual(compare(before, after).map(item => item.code), ["markup"]);
  }
  assert.deepEqual(compare("A<br><sprite=4>B", "甲<BR /><sprite=4/>乙"), []);
});

test("unmatched, crossed and unclosed tags are attributed to the correct side", () => {
  const source = "<b><i>Start</i></b>";
  assert.match(compare(source, "<b><i>出发</b></i>")[0].detail, /Unmatched <\/b> in translation/);
  assert.match(compare(source, "<b><i>出发</i>")[0].detail, /Unclosed <b> in translation/);
  assert.match(compare("Start</i>", "出发")[0].detail, /Unmatched <\/i> in source/);
  assert.match(compare("<b>HP", "<b>HP")[0].detail, /Unclosed <b> in source/);
  assert.equal(compare("<br>", "<br></br>")[0].code, "markup");
});

test("ordinary dialogue and literal tags inside noparse do not require matching markup", () => {
  assert.deepEqual(compare("<player> HP < 20, level > 5", "生命值偏低"), []);
  assert.deepEqual(compare("<button>Go</button> <bonus=1>", "开始"), []);
  assert.deepEqual(compare("<noparse><b> and </i></noparse>", "<noparse>标签</noparse>"), []);
});

test("actual and escaped tabs and line endings are compared by semantic count", () => {
  assert.deepEqual(compare("A\r\nB\nC\rD\tE", "甲\\n乙\\r\\n丙\\t丁\n戊"), []);
  const [issue] = compare("A\nB\\nC", "甲\t乙");
  assert.deepEqual(issue, {
    code: "control", path: "/menu/hp~1level", detail: "Missing line break ×2. Unexpected tab."
  });
  assert.deepEqual(compare("A\\tB", "甲乙").map(i => i.code), ["control"]);
});

test("escaped backslashes are kept literal and unrelated sequences are ignored", () => {
  assert.deepEqual(compare("A\\\\nB\\\\tC\\xFF\\s", "普通文本"), []);
  assert.deepEqual(compare("A\\\\\\nB", "甲\n乙"), []);
  assert.deepEqual(compare("A\\\\B", "甲\\乙"), []);
});

test("a single path can have independent issues while blank translations are reported once", () => {
  const original = "<b>{count}</b>\nCoins";
  const issues = compare(original, "金币");
  assert.deepEqual(issues.map(i => i.code), ["placeholder", "markup", "control"]);
  assert.ok(issues.every(i => i.path === "/menu/hp~1level"));
  assert.deepEqual(compare(original, "  \n\t").map(i => i.code), ["empty"]);
});

test("nesting is iterative, incomplete tags have bounded scans and diagnostics stay short", () => {
  const start = "<b>".repeat(12000);
  const end = "</b>".repeat(12000);
  assert.deepEqual(compare(start + "Win" + end, start + "胜利" + end), []);
  assert.deepEqual(compare("<color=".repeat(30000), "text"), []);
  const [issue] = compare("<link=" + "a".repeat(40000) + ">Apply</link>", "申请");
  assert.equal(issue.code, "markup");
  assert.ok(issue.detail.length < 140);
});
