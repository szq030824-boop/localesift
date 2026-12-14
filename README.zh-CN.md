# LocaleSift

[English](README.md) · [贡献指南](CONTRIBUTING.md) · [MIT 许可证](LICENSE)

LocaleSift 用基准 JSON 文件检查译文。例如，原文是 `Hello, {name}!`，译文写成了 `你好，{user}！`，它会指出占位符的变化，并定位到需要修改的值。离线编辑器和命令行共用[同一套检查规则](src/audit.js)。

## 在浏览器里试用

1. [下载单文件编辑器](https://github.com/szq030824-boop/localesift/releases/latest/download/localesift.html)，双击即可离线使用。如果下载了完整源码，解压后打开 `index.html`，并保留同目录下的文件夹。
2. 把 [en.json](examples/en.json) 拖进原文区，把 [zh-CN.json](examples/zh-CN.json) 拖进译文区。也可以选择文件或粘贴 JSON。两侧都能编辑，修改后会自动检查。
3. 筛选占位符问题，点击 `/trip/welcome` 即可选中译文。把 `{user}` 改为 `{name}`，这条提示就会消失。如果译文缺少某个键，点击对应问题会选中原文里的值。
4. 保存修改后的译文，或导出 JSON 报告。可以用[修正后的示例](examples/zh-CN.fixed.json)核对结果。

编辑器支持简体中文和英文，文件在本地处理。需要单个离线文件时，运行 `node scripts/pack.js`，然后复制生成的 `dist/localesift.html` 即可。

## 用命令行批量检查

需要 Node.js 20 或更高版本，无需安装依赖。在仓库根目录运行以下命令。

```sh
node bin/localesift.js examples/en.json examples/zh-CN.json examples/zh-CN.fixed.json
```

第一份译文特意保留了五类问题各一处，因此这条命令会返回退出码 `1`。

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

使用 `--allow-extra` 可忽略译文中多出的键和数组元素。默认输出文本（`--format text`）。使用 `--format github` 可生成 GitHub Actions 错误标注，使用 `--format json` 可输出与编辑器结构相同的 JSON 报告。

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

退出码 `0` 表示检查通过，`1` 表示发现问题，`2` 表示参数或输入有误。输入出错时，命令行会把错误信息写入标准错误流，不输出部分报告。

### 接入 GitHub Actions

如果在自己的项目中把 LocaleSift 放在了 `tools/localesift` 目录下，可以在检出代码并配置好 Node.js 后添加以下步骤。请按实际情况调整文件路径。

```yaml
- name: Check translations
  run: node tools/localesift/bin/localesift.js locales/en.json locales/fr.json locales/zh-CN.json --format github
```

## 检查范围

- 输入文件应为 UTF-8 编码的 JSON，顶层必须是对象。嵌套对象按键名匹配，数组按下标匹配。整段内容缺失或多出时只报告一次。路径采用 JSON Pointer 格式，键名里的 `/` 写作 `~1`，`~` 写作 `~0`。
- 只有原文包含非空白字符时，空白译文才会被标记。工具会检查 JSON 类型，不判断翻译质量，也不比较数字和布尔值的具体取值。
- `{name}`、`{{user.id}}`、`${count}` 等占位符需要保留原有的拼写、定界符和出现次数。具名占位符和 `%1$s` 等带编号的参数可以调换位置。`%s %d` 等未编号参数需要保持顺序。`%%` 表示字面量百分号。
- 工具只识别常见占位符，不解析 ICU 复数规则，也不完整校验格式表达式。重复键按 `JSON.parse` 的行为处理，只保留最后一个值。
