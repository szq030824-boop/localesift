# Contributing to LocaleSift

## Report a mismatch

[Open an issue](https://github.com/szq030824-boop/localesift/issues/new) with two small, anonymized JSON objects, the result you expected and the finding you received. Include the CLI command and Node.js version, or your browser and the steps you took. For placeholder reports, name the formatting library that consumes the string.

## Make a change

Use Node.js 20 or newer. There are no dependencies to install. Start in the repository root.

```sh
node --test
node bin/localesift.js examples/en.json examples/zh-CN.fixed.json
node scripts/pack.js
```

The corrected example should exit with code `0`. Swap in `examples/zh-CN.json` to exercise all five issue types and exit code `1`.

- Keep comparison rules in [src/audit.js](src/audit.js) so both interfaces agree. Add a test for the failing case and a nearby input that should pass.
- For CLI changes, check stdout, stderr and the exit code. Preserve JSON Pointer paths across output formats.
- For editor changes, try both `index.html` and the generated `dist/localesift.html` offline. Check both languages, click a finding to select its value, edit it and verify the downloaded JSON. Commit the source files and leave generated files out of the pull request.

Describe the change and how you verified it in your pull request. Check the [CI workflow](.github/workflows/ci.yml) for automated checks. If behavior changes, update [README.md](README.md) and [README.zh-CN.md](README.zh-CN.md) together.

## Releases

Pushing a version tag such as `v0.1.0` publishes a GitHub release when all test jobs pass and the tag matches the version in `package.json`. It includes the offline HTML file and a SHA-256 checksum. Ordinary branch pushes and pull requests only run the tests and build.
