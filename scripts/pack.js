"use strict";

const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");

const root = resolve(__dirname, "..");
const read = file => readFileSync(join(root, file), "utf8");
let html = read("index.html");

function inline(tag, file) {
  const reference = tag === "style"
    ? '<link rel="stylesheet" href="' + file + '">'
    : '<script src="' + file + '"></script>';
  if (!html.includes(reference)) throw new Error("Missing reference in index.html: " + reference);
  const content = read(file);
  if (content.toLowerCase().includes("</" + tag)) {
    throw new Error("Unsafe inline closing tag in " + file);
  }
  // A replacement function preserves literal $ sequences in the source.
  html = html.replace(reference, () => "<" + tag + ">\n" + content + "\n</" + tag + ">");
}

inline("style", "web/style.css");
inline("script", "src/audit.js");
inline("script", "src/locations.js");
inline("script", "src/lua.js");
inline("script", "src/csv.js");
inline("script", "src/catalog.js");
inline("script", "web/app.js");

mkdirSync(join(root, "dist"), { recursive: true });
writeFileSync(join(root, "dist", "localesift.html"), html);
console.log("Built dist/localesift.html");
