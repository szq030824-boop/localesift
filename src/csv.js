(function () {
  "use strict";

  // Read one record at a time. Positions refer to the original UTF-16 string,
  // including the BOM, outer quotes and doubled quotes when present.
  function parse(text, column = "") {
    if (typeof text !== "string") throw new TypeError("CSV input must be a string.");
    let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    let line = 1;

    function invalid(at, message) {
      throw new SyntaxError("CSV line " + at + ": " + message);
    }

    function newline() {
      if (text[pos] === "\r" && text[pos + 1] === "\n") pos++;
      pos++;
      line++;
    }

    function record() {
      const cells = [];
      while (true) {
        const start = pos;
        const firstLine = line;
        let value;
        if (text[pos] === '"') {
          pos++;
          while (true) {
            if (pos === text.length) invalid(firstLine, "Unclosed quoted field.");
            if (text[pos] === '"') {
              pos++;
              if (text[pos] !== '"') break;
              pos++; // A doubled quote represents a literal quote.
            } else if (text[pos] === "\n" || text[pos] === "\r") {
              newline();
            } else {
              pos++;
            }
          }
          value = text.slice(start + 1, pos - 1).replaceAll('""', '"');
          if (pos < text.length && !/[,\r\n]/.test(text[pos])) {
            invalid(line, "Unexpected character after closing quote.");
          }
        } else {
          while (pos < text.length && !/[,\r\n]/.test(text[pos])) {
            if (text[pos] === '"') invalid(line, "Quote inside an unquoted field.");
            pos++;
          }
          value = text.slice(start, pos);
        }
        cells.push({ start, end: pos, value });
        if (text[pos] === ",") {
          pos++; // The next field may be empty, even at the end of the file.
          continue;
        }
        if (pos < text.length) newline();
        return cells;
      }
    }

    const headers = record().map(cell => cell.value);
    const columns = headers.slice(1);
    if (!columns.length) invalid(1, "Expected a key column and at least one value column.");
    if (columns.some(name => !name.trim())) invalid(1, "Empty value column name.");
    if (new Set(headers).size !== headers.length) invalid(1, "Duplicate column name.");
    if (column === "" || column == null) column = columns[0];
    const selected = columns.indexOf(column) + 1;
    if (!selected) {
      const error = new SyntaxError("CSV line 1: Unknown value column. Check the CSV header.");
      error.code = "CSV_COLUMN_NOT_FOUND";
      error.columns = columns;
      throw error;
    }

    const data = {};
    const ranges = new Map();
    while (pos < text.length) {
      const firstLine = line;
      const row = record();
      if (row.length !== headers.length) {
        invalid(firstLine, "Expected " + headers.length + " fields, found " + row.length + ".");
      }
      const key = row[0].value;
      if (!key.trim()) invalid(firstLine, "Empty translation key.");
      if (Object.hasOwn(data, key)) invalid(firstLine, "Duplicate translation key.");
      const { start, end, value } = row[selected];
      // Keep all keys literal, even "__proto__", dots and slashes.
      Object.defineProperty(data, key, { value, enumerable: true, writable: true, configurable: true });
      const pointer = "/" + key.replaceAll("~", "~0").replaceAll("/", "~1");
      ranges.set(pointer, { start, end });
    }
    return { data, columns, column, locate: pointer => ranges.get(pointer) ?? null };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { parse };
  else globalThis.LocaleSiftCSV = { parse };
})();
