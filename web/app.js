(function () {
  "use strict";

  const copy = {
    en: {
      title: "Translation checker", sub: "Drop a JSON file into each pane or paste text. Checks run as you edit.",
      privacy: "Files stay on your device", lang: "简体中文", example: "Load example", save: "Save translation",
      source: "Source", target: "Translation", open: "Open file", swap: "Swap source and translation",
      report: "Findings", export: "Export report", filter: "Filter findings", all: "All checks",
      issue: "Issue", path: "JSON path", sourceVal: "Source value", targetVal: "Translation",
      missing: "Missing key", extra: "Extra key", type: "Type mismatch", empty: "Empty value", placeholder: "Placeholder",
      tip: "Select a finding to jump to its value. Missing keys open in the source.",
      more: "Show more", invalid: "Fix the input above to resume checks.", clean: "All five checks passed.",
      object: "The top level must be a JSON object.", parse: "Invalid JSON", blank: "Paste a JSON object here.",
      utf: "Could not read this file. Choose a UTF-8 JSON file.", replace: "Replace both panes with the example?",
      jumpSource: "Select source value", jumpTarget: "Select translation value", fileLimit: "Choose one file for this pane."
    },
    zh: {
      title: "翻译文件对比", sub: "将 JSON 文件分别拖入两侧，或直接粘贴内容。编辑时会自动检查。",
      privacy: "文件仅在本机处理", lang: "English", example: "载入示例", save: "保存译文",
      source: "原文", target: "译文", open: "打开文件", swap: "交换原文和译文",
      report: "检查结果", export: "导出报告", filter: "按类型筛选", all: "全部问题",
      issue: "问题类型", path: "键路径", sourceVal: "原文值", targetVal: "译文值",
      missing: "缺少键", extra: "多余键", type: "类型不符", empty: "空译文", placeholder: "占位符不符",
      tip: "点击问题可选中对应的译文值。缺少键时会定位到原文。",
      more: "显示更多", invalid: "请修正上方输入，检查将自动恢复。", clean: "五项检查全部通过。",
      object: "最外层必须是 JSON 对象。", parse: "JSON 格式有误", blank: "请粘贴一个 JSON 对象。",
      utf: "无法读取此文件，请选择 UTF-8 编码的 JSON 文件。", replace: "用示例替换两侧的内容吗？",
      jumpSource: "选中原文值", jumpTarget: "选中译文值", fileLimit: "请为这一栏选择一个文件。"
    }
  };
  const $ = selector => document.querySelector(selector);
  const codes = ["missing", "placeholder", "empty", "type", "extra"];
  let language = navigator.language.startsWith("zh") ? "zh" : "en";
  const t = key => copy[language][key];
  let issues = [];
  let filter = "all";
  let limit = 100;
  let timer;

  // Paint only text nodes from the catalog. A translation may itself contain HTML.
  function paint(pane) {
    const { input, tokens, lines } = pane;
    const text = input.value;
    const count = text.split("\n").length;
    const large = text.length > 80000 || count > 5000;
    pane.root.classList.toggle("plain", large);
    lines.textContent = count > 5000 ? "" : Array.from({ length: count }, (_, i) => i + 1).join("\n");
    tokens.replaceChildren();
    if (!large) {
      const fragment = document.createDocumentFragment();
      const parts = /"(?:[^"\\\n]|\\.)*"|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g;
      let last = 0;
      for (const match of text.matchAll(parts)) {
        fragment.append(text.slice(last, match.index));
        const token = document.createElement("span");
        token.textContent = match[0];
        last = match.index + match[0].length;
        const suffix = /\s*:/y;
        suffix.lastIndex = last;
        token.className = match[0][0] !== '"' ? "literal" : suffix.test(text) ? "key" : "string";
        fragment.append(token);
      }
      fragment.append(text.slice(last) + "\n");
      tokens.append(fragment);
    }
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
    let revision = 0;
    const pane = {
      root, input, name, tokens, lines,
      sample: { name: name.textContent, text: input.value },
      sync() {
        tokens.scrollLeft = input.scrollLeft;
        lines.scrollTop = tokens.scrollTop = input.scrollTop;
      },
      set(data) {
        revision++;
        name.textContent = data.name;
        name.title = data.name;
        input.value = data.text;
        input.scrollTop = input.scrollLeft = 0;
        paint(pane);
      },
      read() { return { name: name.textContent, text: input.value }; },
      parse() {
        const text = input.value;
        let message = "";
        try {
          if (!text.trim()) message = t("blank");
          else {
            pane.data = JSON.parse(text);
            if (!pane.data || typeof pane.data !== "object" || Array.isArray(pane.data)) message = t("object");
          }
        } catch (e) {
          message = t("parse") + " · " + e.message;
        }
        error.textContent = message;
        error.hidden = !message;
        input.setAttribute("aria-invalid", String(!!message));
        return !message;
      }
    };
    async function load(files) {
      if (!files.length) return;
      if (files.length !== 1) return alert(t("fileLimit"));
      const selected = files[0];
      const version = ++revision;
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(await selected.arrayBuffer());
        if (version !== revision) return;
        pane.set({ text, name: selected.name });
        filter = "all";
        compare();
      } catch {
        if (revision === version) alert(t("utf"));
      }
    }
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
    const range = LocaleSiftLocations.locate(input.value, pointer);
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
    issues = a && b ? LocaleSift.audit(source.data, target.data) : [];
    $("#save").disabled = !b;
    $("#export").disabled = !a || !b;
    limit = 100;
    render(a && b);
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
    anchor.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  }

  $("#filter").onchange = event => { filter = event.target.value; limit = 100; render(true); };
  $("#more").onclick = () => { limit += 100; render(true); };
  $("#lang").onclick = () => { language = language === "zh" ? "en" : "zh"; translate(); };
  $("#example").onclick = () => {
    const changed = [source, target].some(p => p.input.value !== p.sample.text || p.name.textContent !== p.sample.name);
    if (changed && !confirm(t("replace"))) return;
    source.set(source.sample);
    target.set(target.sample);
    filter = "all";
    compare();
  };
  $("#reverse").onclick = () => {
    const previous = source.read();
    source.set(target.read());
    target.set(previous);
    filter = "all";
    compare();
  };
  $("#save").onclick = () => {
    const name = target.name.textContent.replace(/\.json$/i, "");
    download(name + ".edited.json", target.input.value);
  };
  $("#export").onclick = () => {
    const report = {
      source: source.name.textContent,
      results: [{ target: target.name.textContent, issues }],
      total: issues.length
    };
    download("localesift-report.json", JSON.stringify(report, null, 2) + "\n");
  };

  translate();
})();
