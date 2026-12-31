/* .xlsx and .csv upload with sample downloads, for students and results */
(() => {
  let lib;
  const excel = () => lib || (lib = new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
    s.onload = () => ok(window.ExcelJS);
    s.onerror = () => { lib = null; no(new Error("The Excel tool could not load. Check your connection.")); };
    document.head.append(s);
  }));
  const csvRows = text => (/^[^,\n]*;/.test(text) ? text.replace(/;/g, ",") : text).replace(/^\uFEFF/, "").split(/\r?\n/).map(l => (l.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g) || []).map(c => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim()).slice(0, l.split('"').length > 1 ? undefined : l.split(",").length));
  async function read(file) {
    if (file.size > 2 * 1024 * 1024) throw new Error("Choose a file under 2 MB.");
    let rows = [];
    if (/\.xlsx$/i.test(file.name)) {
      const book = new (await excel()).Workbook();
      await book.xlsx.load(await file.arrayBuffer());
      book.worksheets[0].eachRow(r => { const out = []; for (let i = 1; i <= r.cellCount; i++) out.push(String(r.getCell(i).result ?? r.getCell(i).text ?? "").trim()); rows.push(out); });
    } else if (/\.(csv|txt)$/i.test(file.name)) rows = csvRows(await file.text());
    else throw new Error("Use an .xlsx or .csv file.");
    return rows.filter(r => r.some(Boolean));
  }
  async function sample(name, rows) {
    const book = new (await excel()).Workbook(), sheet = book.addWorksheet("Sample");
    rows.forEach(r => sheet.addRow(r));
    sheet.columns.forEach((c, i) => c.width = i ? 14 : 30);
    sheet.getRow(1).eachCell(c => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2A5C" } }; });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const button = (text, run) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = text; b.onclick = () => run().catch(e => alert(e.message)); return b; };

  function students(input) {
    input.accept = ".xlsx,.csv,.txt";
    input.parentElement.firstChild.textContent = "Or choose an Excel (.xlsx) or CSV file";
    input.parentElement.after(button("Download student sample", () => sample("students-sample.xlsx", [["Name", "Sex (M or F)", "Class", "Login ID (optional)"], ["ADA OBI", "F", "YEAR 9", ""], ["JOHN EZE", "M", "YEAR 9", ""]])));
    input.onchange = async () => {
      try {
        const rows = (await read(input.files[0])).filter(r => !/^name$/i.test(r[0]));
        input.form.lines.value = rows.map(r => r.slice(0, 4).map(v => (v || "").replace(/,/g, " ")).join(", ")).join("\n");
        alert(`${rows.length} student(s) loaded. Check the list, then press Add.`);
      } catch (e) { alert(e.message); }
      input.value = "";
    };
  }
  function results(form) {
    const trs = [...form.querySelectorAll("tr")], heads = [...trs[0].children].slice(1).filter(c => !c.classList.contains("calc")).map(th => th.textContent.replace(/\s*\([^)]*\)\s*$/, "").trim());
    const body = trs.slice(1), name = tr => tr.children[0].textContent.replace(/\s+/g, " ").trim();
    const box = document.createElement("div"); box.className = "xl-tools";
    const file = document.createElement("input"); file.type = "file"; file.accept = ".xlsx,.csv"; file.setAttribute("aria-label", "Upload results file");
    box.append("Upload results:", file, button("Download result sample", () => sample("results-sample.xlsx", [["Name", ...heads], ...body.map(tr => [name(tr), ...[...tr.querySelectorAll("input")].map(i => i.value === "" ? "" : +i.value)])])));
    form.before(box);
    file.onchange = async () => {
      try {
        const [head, ...rows] = await read(file.files[0]);
        const cols = heads.map(h => head.findIndex(x => x.replace(/\s*\([^)]*\)\s*$/, "").trim().toUpperCase() === h.toUpperCase()));
        if (cols.every(c => c < 0)) throw new Error("No matching score columns. Use the sample file.");
        const changes = [], unknown = [], bad = [];
        for (const r of rows) {
          const tr = body.find(t => name(t).toUpperCase() === (r[0] || "").replace(/\s+/g, " ").toUpperCase());
          if (!tr) { unknown.push(r[0]); continue; }
          const inputs = tr.querySelectorAll("input");
          cols.forEach((c, i) => {
            const v = c < 0 ? "" : (r[c] ?? "").trim();
            if (v === "") return;
            if (!(+v >= 0 && +v <= +inputs[i].max)) bad.push(`${r[0]} ${heads[i]}: ${v}`);
            else changes.push([inputs[i], v]);
          });
        }
        if (bad.length) throw new Error("Nothing was loaded. Fix these marks: " + bad.slice(0, 5).join("; "));
        if (!changes.length) throw new Error("No marks to import. Check the names against the sample file.");
        if (confirm(`Save ${changes.length} mark(s) now?${unknown.length ? ` Not found: ${unknown.slice(0, 5).join(", ")}` : ""}`)) {
          changes.forEach(([el, v]) => el.value = v);
          form.dispatchEvent(new CustomEvent("bulksave", { detail: [...new Set(changes.map(c => c[0]))] }));
        }
      } catch (e) { alert(e.message); }
      file.value = "";
    };
  }
  let navy = false;
  try { navy = localStorage.getItem("rx_navy") === "1"; } catch (e) {}
  document.body.classList.toggle("navy", navy);
  const mode = () => {
    const first = document.querySelector("#view .sheet, #view .cert");
    if (!first || document.getElementById("navyBtn")) return;
    const b = document.createElement("button"); b.type = "button"; b.id = "navyBtn"; b.className = "btn no-print";
    const label = () => b.textContent = document.body.classList.contains("navy") ? "Orange template" : "Dark mode";
    b.onclick = () => { const on = document.body.classList.toggle("navy"); label(); try { localStorage.setItem("rx_navy", on ? "1" : "0"); } catch (e) {} };
    label(); first.before(b);
  };
  const scan = () => {
    mode();
    const input = document.querySelector("form#add input#csv:not([data-xl])");
    if (input) { input.dataset.xl = 1; students(input); }
    const form = document.querySelector("#view form#f:not([data-xl])");
    if (form && form.querySelector("td input")) { form.dataset.xl = 1; results(form); }
  };
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
})();

/* live total, percentage and grade on the score entry table */
(() => {
  const fill = form => {
    const trs = [...form.querySelectorAll("tr")]; if (trs.length < 2) return;
    if (!trs[0].querySelector(".calc")) trs.forEach((tr, i) => ["Total", "%"].forEach(h => { const c = document.createElement(i ? "td" : "th"); c.className = "calc"; if (!i) c.textContent = h; tr.append(c); }));
    trs.slice(1).forEach(tr => {
      const inputs = [...tr.querySelectorAll("input")], max = inputs.reduce((a, i) => a + +i.max, 0), t = inputs.reduce((a, i) => a + +i.value, 0), cells = tr.querySelectorAll(".calc"), any = inputs.some(i => i.value !== "");
      const set = (el, v) => { if (el.textContent !== v) el.textContent = v; };
      set(cells[0], any ? String(Math.round(t * 10) / 10) : ""); set(cells[1], any && max ? (t / max * 100).toFixed(1) : "");
    });
  };
  const run = () => { const f = document.querySelector("#view form#f[data-xl]"); if (f) fill(f); };
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-xl"] });
  document.addEventListener("input", run); document.addEventListener("click", () => setTimeout(run)); document.addEventListener("change", () => setTimeout(run));
})();
