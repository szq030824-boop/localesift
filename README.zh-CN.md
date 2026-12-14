# LocaleSift

**[在线体验](https://szq030824-boop.github.io/localesift/)** · [下载离线编辑器](https://github.com/szq030824-boop/localesift/releases/latest/download/localesift.html) · [English](README.md) · [贡献指南](CONTRIBUTING.md) · [MIT 许可证](LICENSE)

发布语言包前，检查游戏对白、菜单和奖励提示。LocaleSift 支持 **Lua、CSV 和 JSON**，能直接定位需要修改的文案。中英文网页版在浏览器本地处理文件，命令行版与它共用[同一套检查规则](src/audit.js)。

## 试着修复三处游戏文案问题

1. 打开[在线编辑器](https://szq030824-boop.github.io/localesift/)，载入 [game.csv](examples/game.csv)，选择同一张表中的 `en` 列作为原文，`zh-CN` 列作为译文。两侧高亮各自选中的列。同表联动时修改任意一侧都会同步到另一侧。要分别处理两个文件，请点击“取消联动”。
2. 点击 `/quest.welcome` 定位到译文，把 `{name}` 改回 `{player}`，占位符提示就会消失。
3. 为金币奖励补回颜色标签，为开战提示补回换行。可以对照[修正后的表格](examples/game.fixed.csv)检查，这张表能通过全部检查。
4. 按原格式保存修改后的译文，或导出 JSON 检查报告。

也可以直接粘贴下列示例。最后一条英文提示的双引号里有一个换行，复制时请保留。

```csv
key,en,zh-CN
quest.welcome,"Welcome back, {player}!",欢迎回来，{name}！
reward.coins,Received <color=#FFD45A>{count} coins</color>,获得了 {count} 枚金币
battle.ready,"Ready?
Tap to begin",准备好了吗？点击开始
```

如果每种语言各有一份文件，可以把 [game.en.lua](examples/game.en.lua) 和 [game.zh-CN.lua](examples/game.zh-CN.lua) 分别拖进原文区和译文区，也可以粘贴文本。支持按问题类型筛选。译文缺少某个键时，点击该问题会定位到原文里的值。

离线使用时，下载[单文件编辑器](https://github.com/szq030824-boop/localesift/releases/latest/download/localesift.html)并双击打开。如果已有完整源码，可保留目录结构直接打开 `index.html`，也可运行 `node scripts/pack.js` 生成 `dist/localesift.html`。

## 输入格式

请使用 UTF-8 编码。命令行版根据扩展名选择文件格式。

| 格式 | 文件结构 | 示例 |
| --- | --- | --- |
| Lua | 使用静态表，例如 `return { title = "开始游戏" }`，支持嵌套表和带引号的字符串键。工具只读取数据，不执行 Lua 代码。运行时拼接的文案需要先导出成静态表。 | [英文](examples/game.en.lua) · [中文](examples/game.zh-CN.lua) |
| CSV | 首行为表头，首列为非空且唯一的键。其余列按表头名选择语言，默认取键列之后的第一列。用英文逗号分隔字段，含逗号或换行的单元格用双引号包围，内部双引号写两次。 | [三列表格](examples/game.csv) |
| JSON | 顶层为对象，内部可以包含对象和数组。遇到重复键时，`JSON.parse` 仅保留最后一个值。 | [英文](examples/en.json) · [中文](examples/zh-CN.json) · [修正版](examples/zh-CN.fixed.json) |

路径采用 JSON Pointer 格式。CSV 键 `quest.welcome` 中的点号属于键名，路径为 `/quest.welcome`。JSON 或 Lua 中 `quest` 下嵌套的 `welcome` 路径为 `/quest/welcome`。键名里的斜杠写作 `~1`，波浪号写作 `~0`。

## 用命令行批量检查

需要 Node.js 20 或更高版本，无需安装依赖。在仓库根目录分别运行下列命令。前两条会报告相同的三处问题，退出码为 `1`。第三条检查修正后的 CSV，退出码为 `0`。

```sh
node bin/localesift.js examples/game.en.lua examples/game.zh-CN.lua
node bin/localesift.js examples/game.csv --source-column en --target-column zh-CN
node bin/localesift.js examples/game.fixed.csv --source-column en --target-column zh-CN
```

如果要用同一份原文检查多份译文，在原文路径后依次列出译文路径。

```sh
node bin/localesift.js examples/en.json examples/zh-CN.json examples/zh-CN.fixed.json
```

第一份 JSON 译文特意保留了五处问题，因此这条命令会返回退出码 `1`。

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

| 问题代码 | 检查内容 |
| --- | --- |
| `missing` / `extra` | 某一侧缺少键或数组元素。整段内容缺失或多出时只报告一次。 |
| `type` | 两侧的值类型不同，例如布尔值变成了字符串。CSV 单元格的值统一按字符串处理。 |
| `empty` | 原文有内容，译文为空或只有空白字符。 |
| `placeholder` | 保留 `{player}`、`{{user.id}}`、`${count}` 等占位符的拼写、定界符和出现次数。具名占位符和 `%1$s` 等带编号的参数可换序。`%s %d` 等未编号参数需要保持顺序。`%%` 表示字面量百分号。 |
| `markup` | 检查 `<b>`、`<color=#FFD45A>` 等常见富文本标签是否丢失、参数改变或嵌套错误。 |
| `control` | 比较换行和制表符的数量，包括文本中写出的 `\n` 和 `\t`。 |

对象按键名匹配，数组按下标匹配。工具不判断译文语义，不比较数字或布尔值的具体取值，也不完整解析 ICU 复数规则或模拟各款游戏引擎的文字渲染。
