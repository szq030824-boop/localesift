(function () {
  "use strict";

  /**
   * Locate a JSON Pointer in validated JSON text, returning the half-open
   * UTF-16 range used by textarea.setSelectionRange(), or null if absent.
   */
  function locate(text, pointer) {
    if (pointer !== "" && (!pointer.startsWith("/") || /~(?![01])/.test(pointer))) {
      return null;
    }
    const parts = pointer === "" ? [] : pointer.slice(1).split("/")
      .map(part => part.replace(/~1/g, "/").replace(/~0/g, "~"));

    // Ignore separators outside strings. Only decode keys, so escapes and
    // formatting in the original document never change the selected offsets.
    const tokens = /"(?:[^"\\]|\\.)*"|[{}\[\]]|[^\s{}\[\]",:]+/g;
    const stack = [];
    let result = null;
    let match;
    while ((match = tokens.exec(text))) {
      const token = match[0];
      if (token === "}" || token === "]") {
        const frame = stack.pop();
        if (frame.matches && stack.length === parts.length) {
          result = { start: frame.start, end: tokens.lastIndex };
        }
        continue;
      }

      const parent = stack.at(-1);
      let matches = true;
      if (parent) {
        if (!parent.array && parent.key === undefined) {
          parent.key = JSON.parse(token);
          continue;
        }
        const key = parent.array ? String(parent.index++) : parent.key;
        parent.key = undefined;
        matches = parent.matches && key === parts[stack.length - 1];
      }

      // Replacing an ancestor with a duplicate key also discards all previous
      // descendant matches, following JSON.parse's last-key-wins behavior.
      if (matches) result = null;
      if (token === "{" || token === "[") {
        stack.push({ matches, array: token === "[", index: 0, start: match.index });
      } else if (matches && stack.length === parts.length) {
        result = { start: match.index, end: tokens.lastIndex };
      }
    }
    return result;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { locate };
  else globalThis.LocaleSiftLocations = { locate };
})();
