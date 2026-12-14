// The CLI and the offline page use the same engine, without a build step.
(function () {
  "use strict";

  const absent = Symbol("absent");
  const named = /(\$\{|\{\{|\{)\s*([\p{L}\p{N}_][\p{L}\p{M}\p{N}_.-]*)\s*(\}\}?)/gu;
  const printf = /%%|%(?:([1-9]\d*)\$)?[-+#]*\d*(?:\.\d+)?([diuoxXfFeEgGcs])/g;

  function kind(value) {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    return typeof value;
  }

  function countMarkers(text, counts, delta) {
    function add(marker) {
      counts.set(marker, (counts.get(marker) || 0) + delta);
    }

    for (const match of text.matchAll(named)) {
      const [raw, open, name, close] = match;
      // Avoid treating a fragment of unmatched or triple braces as a valid token.
      if ((open === "{{") !== (close === "}}")) continue;
      if (text[match.index - 1] === "{" || text[match.index + raw.length] === "}") continue;
      add(open + name + close);
    }

    let argument = 0;
    for (const [raw, position, conversion] of text.matchAll(printf)) {
      if (raw === "%%") continue;
      // Formatting width and precision do not affect the arguments consumed.
      add(position ? "%" + position + "$" + conversion
        : "%" + conversion + " (argument " + (++argument) + ")");
    }
  }

  function summarize(counts) {
    const missing = [];
    const unexpected = [];
    for (const [marker, count] of counts) {
      if (!count) continue;
      const list = count > 0 ? missing : unexpected;
      // A pasted file can contain thousands of mismatches in a single string.
      if (list.length === 3) list.push("…");
      if (list.length < 3) {
        const label = marker.startsWith("<") && marker.length > 100 ? marker.slice(0, 99) + "…" : marker;
        list.push(Math.abs(count) === 1 ? label : label + " ×" + Math.abs(count));
      }
    }
    return [
      missing.length && "Missing " + missing.join(", ") + ".",
      unexpected.length && "Unexpected " + unexpected.join(", ") + ".",
    ].filter(Boolean).join(" ");
  }

  function markerDifference(source, target) {
    const counts = new Map();
    countMarkers(source, counts, 1);
    countMarkers(target, counts, -1);
    return summarize(counts);
  }

  // Only recognize known formatting tags. A character name like <player>
  // or a comparison like "HP < 10" is ordinary dialogue.
  const paired = new Set([
    "b", "i", "u", "s", "sup", "sub", "color", "size", "mark", "link", "a",
    "font", "material", "style", "align", "nobr", "noparse", "voffset", "rotate",
    "smallcaps", "lowercase", "uppercase", "cspace", "mspace"
  ]);
  const standalone = new Set(["br", "sprite", "quad", "space", "alpha", "page"]);
  const tag = /<(\/?)([a-z][a-z0-9-]*)(?=[\s=/>])([^<>\r\n]*)>/gi;

  function countTags(text, counts, delta, side) {
    const stack = [];
    for (const [, closing, rawName, rawArgs] of text.matchAll(tag)) {
      const name = rawName.toLowerCase();
      if (stack.at(-1) === "noparse" && !(closing && name === "noparse")) continue;
      if (!paired.has(name) && !standalone.has(name)) continue;
      const args = rawArgs.trim();
      if (closing) {
        if (args || stack.pop() !== name) return "Unmatched </" + name + "> in " + side + ".";
        continue;
      }

      // A break or sprite may have a trailing slash. Paired tags require
      // explicit closing tags. Preserve argument case and quoted text.
      let params = args;
      if (standalone.has(name)) {
        if (params.endsWith("/")) params = params.slice(0, -1).trimEnd();
      } else {
        stack.push(name);
      }
      const separator = params && !params.startsWith("=") ? " " : "";
      const key = "<" + name + separator + params + ">";
      counts.set(key, (counts.get(key) || 0) + delta);
    }
    return stack.length ? "Unclosed <" + stack.at(-1) + "> in " + side + "." : "";
  }

  function markupDifference(source, target) {
    const counts = new Map();
    // Whole phrases may move between languages. Validate nesting within
    // each string separately and compare tag counts with their arguments.
    return countTags(source, counts, 1, "source") ||
      countTags(target, counts, -1, "translation") || summarize(counts);
  }

  function countControls(text, counts, delta) {
    // Some catalogs store literal escapes, others contain decoded controls.
    // Consume doubled backslashes first so an escaped slash stays literal.
    for (const [token] of text.matchAll(/\r\n|[\r\n\t]|\\(?:\\|r\\n|[nt])/g)) {
      if (token === "\\\\") continue;
      const key = token === "\t" || token === "\\t" ? "tab" : "line break";
      counts.set(key, (counts.get(key) || 0) + delta);
    }
  }

  function controlDifference(source, target) {
    // An empty reference imposes no layout on a translation.
    if (!source.trim()) return "";
    const counts = new Map();
    countControls(source, counts, 1);
    countControls(target, counts, -1);
    return summarize(counts);
  }

  const checks = [
    ["placeholder", markerDifference],
    ["markup", markupDifference],
    ["control", controlDifference]
  ];

  function childPath(path, key) {
    return path + "/" + String(key).replace(/~/g, "~0").replace(/\//g, "~1");
  }

  /**
   * Compare two parsed JSON dictionaries. Each finding identifies one affected
   * path by RFC 6901 JSON Pointer. Objects sort by key, arrays by index.
   */
  function audit(source, target) {
    for (const [label, value] of [["Source", source], ["Target", target]]) {
      if (Object.prototype.toString.call(value) !== "[object Object]") {
        throw new TypeError(label + " must be a JSON object.");
      }
    }

    const results = [];
    const pending = [{ left: source, right: target, path: "" }];
    const leftParents = new WeakSet();
    const rightParents = new WeakSet();

    // Iterative traversal keeps deeply nested catalogs off the JS call stack.
    while (pending.length) {
      const { left, right, path, exit } = pending.pop();
      if (exit) {
        leftParents.delete(left);
        rightParents.delete(right);
        continue;
      }
      // Even identical strings can share an unbalanced formatting tag.
      if (left === right && !(typeof left === "string" && left.includes("<"))) continue;
      const expected = kind(left);
      const actual = kind(right);
      if (right === absent) {
        results.push({ code: "missing", path, detail: "Missing " + expected + " in translation." });
      } else if (left === absent) {
        results.push({ code: "extra", path, detail: "Unexpected " + actual + " in translation." });
      } else if (expected !== actual) {
        results.push({ code: "type", path, detail: "Expected " + expected + ", found " + actual + "." });
      } else if (expected === "string") {
        if (left.trim() && !right.trim()) {
          results.push({ code: "empty", path, detail: "Translation is empty or whitespace only." });
        } else {
          for (const [code, check] of checks) {
            const detail = check(left, right);
            if (detail) results.push({ code, path, detail });
          }
        }
      } else if (expected === "object" || expected === "array") {
        if (leftParents.has(left) || rightParents.has(right)) {
          throw new TypeError("JSON objects cannot contain cycles.");
        }
        leftParents.add(left);
        rightParents.add(right);
        pending.push({ left, right, exit: true });

        const keys = expected === "object"
          ? Array.from(new Set([...Object.keys(left), ...Object.keys(right)])).sort()
          : null;
        const length = keys ? keys.length : Math.max(left.length, right.length);
        for (let i = length - 1; i >= 0; i--) {
          const key = keys ? keys[i] : i;
          pending.push({
            left: Object.hasOwn(left, key) ? left[key] : absent,
            right: Object.hasOwn(right, key) ? right[key] : absent,
            path: childPath(path, key),
          });
        }
      }
    }
    return results;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { audit };
  else globalThis.LocaleSift = { audit };
})();
