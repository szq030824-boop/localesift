# LocaleSift

**[Try the online editor](https://szq030824-boop.github.io/localesift/)** · [Download the offline editor](https://github.com/szq030824-boop/localesift/releases/latest/download/localesift.html) · [简体中文](README.zh-CN.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

Check game dialogue, menus and rewards before shipping a language pack. LocaleSift compares **Lua, CSV and JSON** catalogs and points to the value that needs attention. The bilingual browser editor processes files locally. The CLI uses the [same checks](src/audit.js).

## Try a game translation

1. Open the [online editor](https://szq030824-boop.github.io/localesift/). Load [game.csv](examples/game.csv) and compare two columns of the same table. Choose `en` as the source and `zh-CN` as the translation. Each pane highlights its selected language. Edits to a linked sheet appear on both sides. Choose **Separate files** to edit independently.
2. Select a finding to jump to its value. At `/quest.welcome`, replace `{name}` with `{player}`. The placeholder warning should clear as you edit.
3. Restore the color tag around the coin reward and the line break in the battle prompt. Compare your file with [game.fixed.csv](examples/game.fixed.csv), which passes all checks.
4. Save the edited translation in its original format or export a JSON report.

You can paste these rows from the sample table directly into the editor. The line break inside the quoted English prompt is intentional.

```csv
key,en,zh-CN
quest.welcome,"Welcome back, {player}!",欢迎回来，{name}！
reward.coins,Received <color=#FFD45A>{count} coins</color>,获得了 {count} 枚金币
battle.ready,"Ready?
Tap to begin",准备好了吗？点击开始
```

For two files, drop [game.en.lua](examples/game.en.lua) and [game.zh-CN.lua](examples/game.zh-CN.lua) into the source and translation panes. You can also paste text. Filter the results by issue type. Selecting a missing key takes you to its value in the source.

To work offline, open the [single HTML file](https://github.com/szq030824-boop/localesift/releases/latest/download/localesift.html) locally. From a source checkout, open `index.html` with its folders in place or run `node scripts/pack.js` to create `dist/localesift.html`.

## Input formats

Use UTF-8 files. The CLI selects the format by file extension.

| Format | Structure | Example |
| --- | --- | --- |
| Lua | A static table such as `return { title = "Play" }`. Nested tables and quoted string keys are supported. LocaleSift reads data without executing Lua. Export computed translations as a static table first. | [English](examples/game.en.lua) · [Chinese](examples/game.zh-CN.lua) |
| CSV | Comma-separated values with a header row. The first column holds unique, nonempty keys. Choose a language by its header, defaulting to the first value column. Quote cells containing commas or newlines and double embedded quotes. | [Three columns](examples/game.csv) |
| JSON | A top-level object with nested objects or arrays. When a key occurs twice, `JSON.parse` keeps the last value. | [English](examples/en.json) · [Chinese](examples/zh-CN.json) · [Corrected](examples/zh-CN.fixed.json) |

Paths use JSON Pointer. A dot in a key is literal, so a CSV key `quest.welcome` maps to `/quest.welcome`. A nested JSON or Lua entry under `quest` and then `welcome` maps to `/quest/welcome`. Inside a key, `~1` represents a slash and `~0` represents a tilde.

## Run the CLI

Use Node.js 20 or newer. Run each command from the repository root with no dependencies to install. The first two examples report the same three problems and exit with code `1`. The corrected CSV exits with code `0`.

```sh
node bin/localesift.js examples/game.en.lua examples/game.zh-CN.lua
node bin/localesift.js examples/game.csv --source-column en --target-column zh-CN
node bin/localesift.js examples/game.fixed.csv --source-column en --target-column zh-CN
```

To check multiple targets against the same source, pass their paths after the source file.

```sh
node bin/localesift.js examples/en.json examples/zh-CN.json examples/zh-CN.fixed.json
```

The first JSON translation deliberately includes five issues, so this command exits with code `1`.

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

| Code | What to inspect |
| --- | --- |
| `missing` / `extra` | A key or array item exists on only one side. A missing or extra subtree produces a single finding. |
| `type` | Corresponding values have different types, such as a boolean and a string. CSV cell values are strings. |
| `empty` | The translation is empty or whitespace only, although the source has text. |
| `placeholder` | Preserve the spelling, syntax and count of tokens like `{player}`, `{{user.id}}` and `${count}`. Named and numbered tokens such as `%1$s` can move. Plain `%s %d` arguments must keep their order. `%%` is a literal percent sign. |
| `markup` | Check common rich-text tags such as `<b>` and `<color=#FFD45A>` for lost formatting, changed parameters or broken nesting. |
| `control` | Compare line breaks and tabs, including literal `\n` and `\t` sequences. |

Objects match by key and arrays by index. The checker cannot judge translation quality, compare the meaning of numeric or boolean values, interpret full ICU plural rules or simulate every game engine's text renderer.
