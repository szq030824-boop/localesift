(function () {
  "use strict";

  const copy = {
    en: {
      title: "Game localization checker", sub: "Drop Lua, CSV or JSON files into the editors. Check variables, rich text and line breaks as you type.",
      privacy: "Files stay on your device", lang: "简体中文", example: "Try a sample", save: "Save translation",
      source: "Source", target: "Translation", open: "Open file", swap: "Swap source and translation",
      report: "Findings", export: "Export report", filter: "Filter findings", all: "All checks",
      issue: "Issue", path: "Key path", sourceVal: "Source value", targetVal: "Translation",
      missing: "Missing key", extra: "Extra key", type: "Type mismatch", empty: "Empty value", placeholder: "Placeholder",
      tip: "Select a finding to jump to its value. Missing keys open in the source.",
      more: "Show more", invalid: "Fix the input above to resume checks.", clean: "All seven checks passed.",
      object: "The top level must be a JSON object.", parse: "Invalid JSON", blank: "Paste Lua, CSV or JSON here.",
      utf: "Could not read this file. Choose a UTF-8 Lua, CSV or JSON file.", replace: "Replace both panes with the example?",
      markup: "Rich text", control: "Line break / tab", column: "Language", format: "format",
      chooseColumn: "The selected column was renamed or removed. Choose a column to continue.", choose: "Choose column",
      pair: "Compare columns", split: "Separate files", replaceOther: "Replace the other pane with this sheet and link edits?",
      same: "Choose two different language columns for this sheet.", parseError: "Check the input",
      jumpSource: "Select source value", jumpTarget: "Select translation value", fileLimit: "Choose one file for this pane."
    },
    zh: {
      title: "游戏多语言检查", sub: "拖入或粘贴 Lua、CSV、JSON 文案，实时检查占位符、富文本标签和换行。",
      privacy: "文件仅在本机处理", lang: "English", example: "试用示例", save: "保存译文",
      source: "原文", target: "译文", open: "打开文件", swap: "交换原文和译文",
      report: "检查结果", export: "导出报告", filter: "按类型筛选", all: "全部问题",
      issue: "问题类型", path: "键路径", sourceVal: "原文值", targetVal: "译文值",
      missing: "缺少键", extra: "多余键", type: "类型不符", empty: "空译文", placeholder: "占位符不符",
      tip: "点击问题可选中对应的译文值。缺少键时会定位到原文。",
      more: "显示更多", invalid: "请修正上方输入，检查将自动恢复。", clean: "七项检查全部通过。",
      object: "最外层必须是 JSON 对象。", parse: "JSON 格式有误", blank: "请粘贴 Lua、CSV 或 JSON 文案。",
      utf: "无法读取此文件，请选择 UTF-8 编码的 Lua、CSV 或 JSON 文件。", replace: "用示例替换两侧的内容吗？",
      markup: "富文本标签", control: "换行或制表符", column: "语言列", format: "格式",
      chooseColumn: "已选的语言列被改名或移除，请重新选择。", choose: "请选择",
      pair: "同表对比", split: "取消联动", replaceOther: "用这张表替换另一侧内容，并同步两侧的编辑吗？",
      same: "同一张表需要选择两个不同的语言列。", parseError: "请检查输入格式",
      jumpSource: "选中原文值", jumpTarget: "选中译文值", fileLimit: "请为这一栏选择一个文件。"
    }
  };
  const $ = selector => document.querySelector(selector);
  const codes = ["missing", "placeholder", "markup", "control", "empty", "type", "extra"];
  let language = navigator.language.startsWith("zh") ? "zh" : "en";
  const t = key => copy[language][key];
  let issues = [];
  let filter = "all";
  let limit = 100;
  let timer;
  let linked = false;

  // Each example represents the same dialogue, rewards and battle prompt.
  const game = [
    ["quest.welcome", "Welcome back, {player}!", "欢迎回来，{name}！"],
    ["reward.coins", "Get <color=#FFD45A>{count}</color>", "获得 {count} 枚金币"],
    ["battle.ready", "Ready?\nTap to begin", "准备好了吗？点击开始"],
    ["party.invite", "<b>%s</b> invited you.", "<b>%s</b> 邀请你组队。"],
    ["map.hint", "Find the Moon Gate.", "找到月之门。"],
    ["menu.continue", "Continue", "继续游戏"]
  ];

  function sample(format, index) {
    const lang = index === 1 ? "en" : "zh-CN";
    const values = game.map(row => [row[0], row[index]]);
    let text;
    if (format === "csv") {
      const quote = s => /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
      text = "key,en,zh-CN\n" + game.map(row => row.map(quote).join(",")).join("\n");
      return { name: "game.csv", text, format, column: lang };
    }
    if (format === "json") text = JSON.stringify(Object.fromEntries(values), null, 2);
    else text = "return {\n" + values.map(([key, value]) =>
      '  ["' + key + '"] = ' + JSON.stringify(value) + ",").join("\n") + "\n}";
    return { name: "game." + lang + "." + format, text, format };
  }

  function loadExample(format) {
    if ([source, target].some(pane => pane.dirty) && !confirm(t("replace"))) return;
    linked = format === "csv";
    source.set(sample(format, 1));
    target.set(sample(format, 2));
    filter = "all";
    compare();
  }

  // Paint only text nodes from the catalog. A translation may itself contain HTML.
  function paint(pane) {
    const { input, tokens, lines } = pane;
    const text = input.value;
    const count = text.split("\n").length;
    const large = text.length > 80000 || count > 5000;
    pane.root.classList.toggle("plain", large);
    lines.textContent = count > 5000 ? "" : Array.from({ length: count }, (_, i) => i + 1).join("\n");
    tokens.replaceChildren();
    if (pane.format.value === "csv") tokens.textContent = text + "\n";
    else if (!large) {
      const fragment = document.createDocumentFragment();
      const parts = pane.format.value === "lua" ? /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|--[^\n]*|\b(?:return|local|true|false|nil)\b|\b[A-Za-z_]\w*(?=\s*=)|-?\d+(?:\.\d+)?/g
        : /"(?:[^"\\\n]|\\.)*"|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g;
      let last = 0;
      for (const match of text.matchAll(parts)) {
        fragment.append(text.slice(last, match.index));
        const token = document.createElement("span");
        token.textContent = match[0];
        last = match.index + match[0].length;
        const suffix = /\s*(?::|=|\]\s*=)/y;
        suffix.lastIndex = last;
        const raw = match[0];
        token.className = raw.startsWith("--") ? "note" : suffix.test(text) ? "key"
          : /^["']/.test(raw) ? "string" : "literal";
        fragment.append(token);
      }
      fragment.append(text.slice(last) + "\n");
      tokens.append(fragment);
    }
    pane.sync();
  }

  // Mark only the selected language. Cell offsets include CSV quoting, so
  // commas, emoji and multiple lines inside dialogue never shift a highlight.
  function paintColumn(pane) {
    const text = pane.input.value;
    if (pane.root.classList.contains("plain")) return;
    const ranges = Object.keys(pane.data).map(key =>
      pane.locate("/" + key.replaceAll("~", "~0").replaceAll("/", "~1"))
    ).sort((a, b) => a.start - b.start);
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const { start, end } of ranges) {
      const cell = document.createElement("span");
      cell.className = "cell";
      cell.textContent = text.slice(start, end);
      fragment.append(text.slice(last, start), cell);
      last = end;
    }
    fragment.append(text.slice(last) + "\n");
    pane.tokens.replaceChildren(fragment);
    pane.sync();
  }

  function createPane(id) {
    const root = $("#" + id);
    const input = root.querySelector("textarea");
    const file = root.querySelector("input");
    const name = root.querySelector(".name");
    const error = root.querySelector(".error");
    const tokens = root.querySelector(".tokens");
    const lines = root.querySelector(".lines");
    const format = root.querySelector(".format");
    const column = root.querySelector(".column");
    const bar = root.querySelector(".column-bar");
    const pair = root.querySelector(".pair");
    let revision = 0;
    const pane = {
      root, input, name, tokens, lines,
      format, column, dirty: false, selected: "",
      sync() {
        tokens.scrollLeft = input.scrollLeft;
        lines.scrollTop = tokens.scrollTop = input.scrollTop;
      },
      set(data) {
        revision++;
        name.textContent = data.name;
        name.title = data.name;
        input.value = data.text;
        format.value = data.format || LocaleSiftCatalog.detect(data.name, data.text);
        pane.selected = data.column || "";
        pane.dirty = Boolean(data.dirty);
        input.scrollTop = input.scrollLeft = 0;
        paint(pane);
      },
      read() {
        return { name: name.textContent, text: input.value, format: format.value, column: pane.selected, dirty: pane.dirty };
      },
      parse() {
        let message = "";
        bar.hidden = true;
        if (format.value === "csv") { tokens.textContent = input.value + "\n"; pane.sync(); }
        format.setAttribute("aria-label", t(id) + " " + t("format"));
        column.setAttribute("aria-label", t(id) + " " + t("column"));
        try {
          if (!input.value.trim()) message = t("blank");
          else {
            const parsed = LocaleSiftCatalog.parse(input.value, format.value, pane.selected);
            pane.data = parsed.data;
            pane.locate = parsed.locate;
            pane.selected = parsed.column;
            pane.columns = parsed.columns;
            if (parsed.columns.length) {
              column.replaceChildren();
              for (const heading of parsed.columns) column.add(new Option(heading, heading));
              column.value = pane.selected;
              bar.hidden = false;
              paintColumn(pane);
              pair.hidden = parsed.columns.length < 2 && !linked;
              pair.textContent = t(linked ? "split" : "pair");
            }
          }
        } catch (e) {
          // Never silently compare a different language after a header edit.
          if (e.code === "CSV_COLUMN_NOT_FOUND") {
            bar.hidden = false;
            pair.hidden = true;
            const prompt = new Option(t("choose"), "", true, true);
            prompt.disabled = true;
            column.replaceChildren(prompt);
            for (const heading of e.columns) column.add(new Option(heading, heading));
            message = t("chooseColumn");
          } else {
            message = t("parseError") + " · " + e.message;
          }
        }
        error.textContent = message;
        error.hidden = !message;
        input.setAttribute("aria-invalid", String(!!message));
        return !message;
      }
    };

    function other() { return pane === source ? target : source; }

    function linkTable() {
      const peer = other();
      if (peer.dirty && peer.input.value !== input.value && !confirm(t("replaceOther"))) return;
      const first = pane.columns[0];
      const second = pane.columns[1];
      pane.selected = pane === source ? first : second;
      peer.set({ ...pane.read(), column: pane === source ? second : first });
      linked = true;
      compare();
    }

    function importText(text, filename = "") {
      const kind = LocaleSiftCatalog.detect(filename, text);
      linked = false;
      pane.set({ text, name: filename || (id + "." + kind), format: kind, dirty: true });
      filter = "all";
      compare();
      if (kind === "csv" && !bar.hidden && pane.columns.length > 1 && !other().dirty) linkTable();
    }

    async function load(files) {
      if (!files.length) return;
      if (files.length !== 1) return alert(t("fileLimit"));
      const selected = files[0];
      const version = ++revision;
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(await selected.arrayBuffer());
      } catch {
        if (revision === version) alert(t("utf"));
        return;
      }
      if (revision === version) importText(text, selected.name);
    }
    pair.onclick = () => {
      if (linked) { linked = false; compare(); }
      else linkTable();
    };
    column.onchange = () => { pane.selected = column.value; compare(); };
    format.onchange = () => {
      linked = false;
      pane.selected = "";
      name.textContent = name.textContent.replace(/\.(lua|json|csv)$/i, "") + "." + format.value;
      name.title = name.textContent;
      paint(pane);
      compare();
    };
    input.onpaste = event => {
      if (input.selectionStart || input.selectionEnd !== input.value.length) return;
      const text = event.clipboardData?.getData("text/plain");
      if (!text) return;
      // A full replacement of an already linked sheet is still an edit.
      if (linked && pane.dirty && LocaleSiftCatalog.detect("", text) === "csv") return;
      event.preventDefault();
      importText(text);
    };
    root.querySelector(".open").onclick = () => file.click();
    file.onchange = () => { load(file.files); file.value = ""; };
    root.ondragover = event => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      root.classList.add("over");
    };
    root.ondragleave = event => { if (!root.contains(event.relatedTarget)) root.classList.remove("over"); };
    root.ondrop = event => {
      root.classList.remove("over");
      if (event.dataTransfer.files.length) {
        event.preventDefault();
        load(event.dataTransfer.files);
      }
    };
    input.onscroll = pane.sync;
    input.oninput = () => {
      revision++;
      pane.dirty = true;
      if (linked) {
        const peer = other();
        peer.input.value = input.value;
        peer.dirty = true;
        paint(peer);
      }
      paint(pane);
      clearTimeout(timer);
      // Never let a download or a row point at a previous comparison.
      $("#save").disabled = $("#export").disabled = $("#filter").disabled = true;
      $("#results").inert = true;
      timer = setTimeout(compare, 110);
    };
    paint(pane);
    return pane;
  }

  const source = createPane("source");
  const target = createPane("target");

  function selectValue(pane, pointer) {
    const { input } = pane;
    const range = pane.locate(pointer);
    if (!range) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(range.start, range.end);
    const before = input.value.slice(0, range.start);
    const line = before.split("\n").length - 1;
    input.scrollTop = line * parseFloat(getComputedStyle(input).lineHeight) - input.clientHeight / 2 + 25;
    const ruler = document.createElement("canvas").getContext("2d");
    const style = getComputedStyle(input);
    ruler.font = style.fontSize + " " + style.fontFamily;
    const width = ruler.measureText(before.slice(before.lastIndexOf("\n") + 1)).width;
    input.scrollLeft = Math.max(0, width - input.clientWidth / 3);
    pane.sync();
    input.scrollIntoView({ block: "nearest" });
  }

  function preview(cell, root, pointer, absent) {
    if (absent) {
      cell.classList.add("absent");
      cell.textContent = "—";
      return;
    }
    const parts = pointer.slice(1).split("/");
    const value = parts.reduce((current, key) => current[key.replace(/~1/g, "/").replace(/~0/g, "~")], root);
    if (Array.isArray(value)) cell.textContent = "[…] (" + value.length + ")";
    else if (value !== null && typeof value === "object") cell.textContent = "{…} (" + Object.keys(value).length + ")";
    else cell.textContent = JSON.stringify(value);
    cell.title = cell.textContent;
  }

  function render(valid) {
    const results = $("#results");
    const select = $("#filter");
    const counts = Object.fromEntries(codes.map(code => [code, 0]));
    for (const { code } of issues) counts[code]++;
    if (!counts[filter]) filter = "all";
    select.replaceChildren(new Option(t("all"), "all"));
    for (const code of codes) {
      const option = new Option(t(code) + " (" + counts[code] + ")", code);
      option.disabled = !counts[code];
      select.append(option);
    }
    select.value = filter;
    select.disabled = !issues.length;
    $("#count").textContent = valid ? String(issues.length) : "–";
    results.inert = false;
    results.replaceChildren();
    $(".labels").hidden = !issues.length;
    $("#more").hidden = true;
    if (!issues.length) {
      const notice = document.createElement("p");
      notice.className = valid ? "notice clean" : "notice";
      notice.textContent = valid ? "✓  " + t("clean") : t("invalid");
      results.append(notice);
      return;
    }
    const visible = filter === "all" ? issues : issues.filter(item => item.code === filter);
    const rows = document.createDocumentFragment();
    for (const { code, path, detail } of visible.slice(0, limit)) {
      const row = $("#row").content.firstElementChild.cloneNode(true);
      const badge = row.querySelector(".badge");
      badge.classList.add(code);
      badge.textContent = t(code);
      row.querySelector(".pointer").textContent = path;
      row.title = path + " · " + (language === "en" ? detail : t(code)) + " · " + t(code === "missing" ? "jumpSource" : "jumpTarget");
      preview(row.querySelector(".before"), source.data, path, code === "extra");
      preview(row.querySelector(".after"), target.data, path, code === "missing");
      row.onclick = () => selectValue(code === "missing" ? source : target, path);
      rows.append(row);
    }
    results.append(rows);
    $("#more").hidden = visible.length <= limit;
  }

  function compare() {
    clearTimeout(timer);
    const a = source.parse();
    const b = target.parse();
    const same = a && b && source.format.value === "csv" && target.format.value === "csv" &&
      source.selected === target.selected && (linked || (source.name.textContent === target.name.textContent &&
        source.input.value === target.input.value && source.columns.length > 1));
    $("#same-warning").hidden = !same;
    issues = a && b && !same ? LocaleSift.audit(source.data, target.data) : [];
    for (const button of document.querySelectorAll("[data-sample]")) {
      const active = [source, target].every(p => !p.dirty && p.format.value === button.dataset.sample);
      button.setAttribute("aria-pressed", String(active));
    }
    $("#save").disabled = !b;
    $("#export").disabled = !a || !b || same;
    limit = 100;
    render(a && b && !same);
  }

  function translate() {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    document.title = "LocaleSift · " + t("title");
    document.querySelectorAll("[data-i]").forEach(el => { el.textContent = t(el.dataset.i); });
    document.querySelectorAll("[data-title]").forEach(el => {
      el.title = t(el.dataset.title);
      el.setAttribute("aria-label", el.title);
    });
    compare();
  }

  function download(filename, text) {
    const anchor = document.createElement("a");
    const type = filename.endsWith(".csv") ? "text/csv" : filename.endsWith(".lua") ? "text/plain" : "application/json";
    anchor.href = URL.createObjectURL(new Blob([text], { type }));
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  }

  $("#filter").onchange = event => { filter = event.target.value; limit = 100; render(true); };
  $("#more").onclick = () => { limit += 100; render(true); };
  $("#lang").onclick = () => { language = language === "zh" ? "en" : "zh"; translate(); };
  document.querySelectorAll("[data-sample]").forEach(button => {
    button.onclick = () => loadExample(button.dataset.sample);
  });
  $("#reverse").onclick = () => {
    const previous = source.read();
    source.set(target.read());
    target.set(previous);
    filter = "all";
    compare();
  };
  $("#save").onclick = () => {
    const name = target.name.textContent.replace(/\.(lua|csv|json)$/i, "");
    download(name + ".edited." + target.format.value, target.input.value);
  };
  $("#export").onclick = () => {
    const report = {
      source: source.name.textContent,
      ...(source.selected && { sourceColumn: source.selected }),
      results: [{ target: target.name.textContent, ...(target.selected && { targetColumn: target.selected }), issues }],
      total: issues.length
    };
    download("localesift-report.json", JSON.stringify(report, null, 2) + "\n");
  };

  loadExample("lua");
  translate();
})();
