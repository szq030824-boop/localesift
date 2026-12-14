# Contributing to LocaleSift

## Report a mismatch

[Open an issue](https://github.com/szq030824-boop/localesift/issues/new) with small, anonymized Lua, CSV or JSON samples, the result you expected and the finding you received. For a single CSV, include the header and the two column names. Include the CLI command and Node.js version, or your browser and the steps you took. For placeholder reports, name the formatting library that consumes the string.

## Make a change

Use Node.js 20 or newer. There are no dependencies to install. Start in the repository root.

```sh
node --test
node bin/localesift.js examples/en.json examples/zh-CN.fixed.json
node bin/localesift.js examples/game.fixed.csv --source-column en --target-column zh-CN
node scripts/pack.js
```

Both corrected examples should exit with code `0`. The uncorrected [game CSV](examples/game.csv) should report a placeholder change, a lost color tag and a missing line break. Compare `examples/game.en.lua` with `examples/game.zh-CN.lua` to reproduce those three findings in Lua. Both checks should exit with code `1`.

- Keep comparison rules in [src/audit.js](src/audit.js) so both interfaces agree. Add a test for the failing case and a nearby input that should pass.
- For parser changes, test quoted values and exact source selection ranges. Reject executable Lua and ambiguous CSV rows. Keep the parsers dependency-free so the offline editor can include them.
- For CLI changes, check stdout, stderr and the exit code. Preserve JSON Pointer paths across output formats.
- For editor changes, try both `index.html` and the generated `dist/localesift.html` offline. Check both languages, click a finding to select its value, edit it and verify the saved file and JSON report. Try a single CSV with two language columns, a pair of Lua tables and a nested JSON catalog. Commit the source files and leave generated files out of the pull request.

Describe the change and how you verified it in your pull request. Check the [CI workflow](.github/workflows/ci.yml) for automated checks. If behavior changes, update [README.md](README.md) and [README.zh-CN.md](README.zh-CN.md) together.

## Releases

Pushing a version tag such as `v0.2.0` publishes a GitHub release when all test jobs pass and the tag matches the version in `package.json`. It includes the offline HTML file and a SHA-256 checksum.
