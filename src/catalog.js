(function () {
  "use strict";

  const commonJS = typeof module !== "undefined" && module.exports;

  // Honor explicit extensions. For pasted text, distinguish bare Lua tables
  // from JSON objects before looking for a CSV header.
  function detect(filename, text = "") {
    const suffix = /\.(json|lua|csv)$/i.exec(filename || "");
    if (suffix) return suffix[1].toLowerCase();
    const start = text.trimStart();
    if (/^(?:--|(?:return|local)\b(?!\s*,)|[A-Za-z_]\w*\s*=\s*\{)/.test(start)) return "lua";
    if (start.startsWith("{")) {
      return /^\{\s*(?:--|\[|[A-Za-z_]\w*\s*=)/.test(start) ? "lua" : "json";
    }
    if (start.startsWith("[")) return "json";
    return /^[^\r\n]*,/.test(start) ? "csv" : "json";
  }

  function parse(text, format = detect("", text), column = "") {
    if (format === "csv") {
      const csv = commonJS ? require("./csv.js") : globalThis.LocaleSiftCSV;
      return csv.parse(text, column);
    }
    if (format === "lua") {
      const lua = commonJS ? require("./lua.js") : globalThis.LocaleSiftLua;
      const { data, locate } = lua.parse(text);
      return { data, locate, columns: [], column: "" };
    }
    if (format !== "json") throw new TypeError("Expected json, lua or csv.");

    let data;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch (error) {
      // Keep parser locations, but never include excerpts from the catalog in CI logs.
      const position = error.message.match(/line \d+ column \d+|position \d+/g)?.at(-1);
      throw new SyntaxError("invalid JSON" + (position ? " at " + position : ""));
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new TypeError("expected a JSON object at the root");
    }
    const locations = commonJS ? require("./locations.js") : globalThis.LocaleSiftLocations;
    return { data, locate: pointer => locations.locate(text, pointer), columns: [], column: "" };
  }

  if (commonJS) module.exports = { detect, parse };
  else globalThis.LocaleSiftCatalog = { detect, parse };
})();
