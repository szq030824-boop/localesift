(function () {
  "use strict";

  const reserved = new Set(("and break do else elseif end false for function goto if in " +
    "local nil not or repeat return then true until while").split(" "));
  const escapes = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v",
    "\\": "\\", '"': '"', "'": "'" };

  // Parse only static catalog literals. No Lua runtime, variable lookup or calls.
  function parse(text) {
    if (typeof text !== "string") throw new TypeError("Expected Lua source text.");
    let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    const ranges = new Map();

    function fail(message, offset = pos) {
      const lines = text.slice(0, offset).split(/\r\n|\n\r|[\r\n]/);
      const line = lines.length;
      const column = lines.at(-1).length + 1;
      const error = new SyntaxError("Lua line " + line + ", column " + column + ": " + message);
      error.line = line;
      error.column = column;
      throw error;
    }

    function match(pattern) {
      pattern.lastIndex = pos;
      const result = pattern.exec(text);
      if (result) pos = pattern.lastIndex;
      return result;
    }

    function longBlock(comment) {
      const start = pos;
      const opener = match(/\[(=*)\[/y);
      if (!opener) return null;
      const closer = "]" + opener[1] + "]";
      const end = text.indexOf(closer, pos);
      if (end < 0) fail(comment ? "Unterminated block comment." : "Unterminated long string.", start);
      const value = comment ? "" : text.slice(pos, end)
        .replace(/\r\n|\n\r|\r/g, "\n").replace(/^\n/, "");
      pos = end + closer.length;
      return value;
    }

    function skipTrivia() {
      while (pos < text.length) {
        match(/[ \t\v\f\r\n]+/y);
        if (!text.startsWith("--", pos)) break;
        pos += 2;
        if (longBlock(true) === null) match(/[^\r\n]*/y);
      }
    }

    function quoted() {
      const start = pos;
      const quote = text[pos++];
      let value = "";
      while (pos < text.length) {
        const char = text[pos++];
        if (char === quote) return value;
        if (char === "\n" || char === "\r") fail("Unescaped newline in string.", pos - 1);
        if (char !== "\\") {
          value += char;
          continue;
        }
        const backslash = pos - 1;
        const code = text[pos];
        if (Object.hasOwn(escapes, code)) {
          value += escapes[code];
          pos++;
        } else if (match(/\r\n|\n\r|[\r\n]/y)) {
          value += "\n";
        } else if (match(/z[ \t\v\f\r\n]*/y)) {
          // Lua's \z consumes following whitespace.
        } else if (code === "u") {
          const unicode = match(/u\{([a-fA-F0-9]+)\}/y);
          const point = unicode ? parseInt(unicode[1], 16) : NaN;
          if (!(point <= 0x10ffff) || (point >= 0xd800 && point <= 0xdfff)) {
            fail("Invalid Unicode escape.", backslash);
          }
          value += String.fromCodePoint(point);
        } else if (code === "x" || /[0-9]/.test(code)) {
          // Consecutive byte escapes encode UTF-8, e.g. \228\189\160 for 你.
          let bytes = "";
          pos = backslash;
          let byte;
          while ((byte = match(/\\(?:x([0-9a-fA-F]{2})|(\d{1,3}))/y))) {
            const number = byte[1] ? parseInt(byte[1], 16) : Number(byte[2]);
            if (number > 255) fail("Byte escape exceeds 255.", byte.index);
            bytes += "%" + number.toString(16).padStart(2, "0");
          }
          if (!bytes) fail("Invalid byte escape.", backslash);
          try { value += decodeURIComponent(bytes); }
          catch { fail("Byte escapes must encode UTF-8.", backslash); }
        } else fail("Unknown string escape.", backslash);
      }
      fail("Unterminated quoted string.", start);
    }

    function scan() {
      skipTrivia();
      const start = pos;
      const token = (kind, value) => ({ kind, value, start, end: pos });
      if (pos === text.length) return token("eof");
      const char = text[pos];
      if (char === "'" || char === '"') return token("string", quoted());
      if (char === "[") {
        const value = longBlock(false);
        if (value !== null) return token("string", value);
      }
      if ("{}[]=,;-".includes(char)) {
        pos++;
        return token(char);
      }
      const name = match(/[a-zA-Z_][a-zA-Z0-9_]*/y);
      if (name) return token(reserved.has(name[0]) ? name[0] : "name", name[0]);
      const numeric = match(/0[xX][\da-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y);
      if (numeric) {
        const number = Number(numeric[0]);
        if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) {
          fail("Number is out of range.", start);
        }
        return token("number", number);
      }
      fail("Unexpected character. Only static Lua tables are supported.");
    }

    let current = scan();
    function take(kind) {
      if (current.kind !== kind) fail("Expected " + kind + ".", current.start);
      const previous = current;
      current = scan();
      return previous;
    }
    function accept(kind) {
      return current.kind === kind && take(kind);
    }

    function literal(pointer, depth) {
      const { start, kind } = current;
      if (kind === "{") return table(pointer, depth + 1);
      let value;
      let end = current.end;
      if (kind === "string" || kind === "number") value = take(kind).value;
      else if (kind === "true" || kind === "false") value = take(kind).kind === "true";
      else if (accept("-")) {
        const number = take("number");
        end = number.end;
        value = -number.value;
      } else fail("Expected a static string, number, boolean or table.", start);
      ranges.set(pointer, { start, end });
      return value;
    }

    function table(pointer, depth) {
      if (depth > 128) fail("Table nesting exceeds 128 levels.", current.start);
      const start = take("{").start;
      const fields = new Map();
      let mode;
      while (current.kind !== "}") {
        const offset = current.start;
        let key;
        let nextMode;
        if (current.kind === "name") {
          key = take("name").value;
          nextMode = "object";
          take("=");
        } else if (accept("[")) {
          if (current.kind === "number") {
            const index = take("number").value;
            if (!Number.isInteger(index) || index < 1) fail("Array indices start at 1.", offset);
            key = index - 1;
            nextMode = "indexed";
          } else {
            key = take("string").value;
            nextMode = "object";
          }
          take("]");
          take("=");
        } else {
          if (current.kind === "eof") fail("Unterminated table.", start);
          key = fields.size;
          nextMode = "list";
        }
        if (depth === 1 && nextMode !== "object") fail("The root must be a named table.", offset);
        if (mode && nextMode !== mode) fail("Cannot mix named, indexed and list fields.", offset);
        mode = nextMode;
        if (fields.has(key)) fail("Duplicate table key.", offset);
        const escaped = String(key).replace(/~/g, "~0").replace(/\//g, "~1");
        fields.set(key, literal(pointer + "/" + escaped, depth));
        if (!accept(",") && !accept(";")) break;
      }
      const end = take("}").end;
      ranges.set(pointer, { start, end });
      if (mode === "list" || mode === "indexed") {
        // Check density before allocating, regardless of the largest supplied index.
        for (const key of fields.keys()) {
          if (key >= fields.size) fail("Array indices must be consecutive from 1.", start);
        }
        return Array.from({ length: fields.size }, (_, index) => fields.get(index));
      }
      // Object.fromEntries defines own properties even for "__proto__".
      return Object.fromEntries(fields);
    }

    let variable;
    if (accept("local")) {
      variable = take("name").value;
      take("=");
    } else accept("return");
    const data = table("", 1);
    accept(";");
    if (variable) {
      take("return");
      const result = take("name");
      if (result.value !== variable) fail("Return the declared table name.", result.start);
      accept(";");
    }
    if (current.kind !== "eof") fail("Unexpected text after the table.", current.start);
    return { data, locate: pointer => ranges.get(pointer) || null };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { parse };
  else globalThis.LocaleSiftLua = { parse };
})();
