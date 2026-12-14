# LocaleSift

[简体中文](README.zh-CN.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

LocaleSift compares JSON translations with a reference file. If a translator changes `Hello, {name}!` to `你好，{user}！`, it shows which placeholder changed and where to fix it. The offline editor and the command line share the [same checks](src/audit.js).

## Try it in a browser

1. [Download the single-file editor](https://github.com/szq030824-boop/localesift/releases/latest/download/localesift.html) and open it locally. From a source checkout, open `index.html` with the surrounding folders in place.
2. Drag [en.json](examples/en.json) into the source pane and [zh-CN.json](examples/zh-CN.json) into the translation pane. You can also choose files or paste JSON. Both panes are editable and checks run as you type.
3. Filter by `placeholder` and click `/trip/welcome` to select the translation. Change `{user}` to `{name}`. For a missing key, clicking the finding selects the source value instead.
4. Save the edited translation or export a JSON report. Compare your changes with [the corrected example](examples/zh-CN.fixed.json).

The editor runs locally in English or Simplified Chinese. To take a single file with you, run `node scripts/pack.js` and copy `dist/localesift.html`.

## Check several languages

Use Node.js 20 or newer. Run this from the repository root with no dependencies to install.

```sh
node bin/localesift.js examples/en.json examples/zh-CN.json examples/zh-CN.fixed.json
```

The first translation deliberately contains one example of each issue. This command exits with code `1`.

```text
[FAIL] examples/zh-CN.json
  [extra] /oldFare — Unexpected string in translation.
  [type] /trip/alert — Expected boolean, found string.
  [empty] /trip/bags — Translation is empty or whitespace only.
  [missing] /trip/departure — Missing string in translation.
  [placeholder] /trip/welcome — Missing {name}. Unexpected {user}.
[OK] examples/zh-CN.fixed.json
5 issues across 2 targets.
```

Use `--allow-extra` to permit target-only keys and array entries. Choose `--format text` (default), `--format github` for Actions annotations or `--format json` for a report. The CLI and editor use the same JSON structure.

```json
{
  "source": "en.json",
  "results": [
    {
      "target": "fr.json",
      "issues": [
        { "code": "missing", "path": "/save", "detail": "Missing string in translation." }
      ]
    }
  ],
  "total": 1
}
```

Exit codes are `0` for a clean check, `1` for findings and `2` for invalid options or input. On input errors the CLI writes a diagnostic to stderr and skips the report.

### GitHub Actions

With LocaleSift checked out under `tools/localesift` in your project, add this step after checkout and Node.js setup. Replace the file paths with your own.

```yaml
- name: Check translations
  run: node tools/localesift/bin/localesift.js locales/en.json locales/fr.json locales/zh-CN.json --format github
```

## What gets checked

- Use UTF-8 JSON with an object at the root. Nested objects match by key and arrays by index. A missing or extra subtree produces one finding. Paths use JSON Pointer, with `~1` for `/` and `~0` for `~` inside a key.
- A blank translation counts as empty only when its source has text. LocaleSift compares JSON types but does not grade translation quality or compare numeric and boolean values.
- Named placeholders such as `{name}`, `{{user.id}}` and `${count}` must keep their spelling, syntax and occurrence count. Named and numbered tokens like `%1$s` can move. Unnumbered printf tokens such as `%s %d` must keep their order. `%%` is a literal percent sign.
- The scanner recognizes common patterns. It does not parse ICU plurals or validate full formatting expressions. As with `JSON.parse`, only the last value of a duplicate key survives.
