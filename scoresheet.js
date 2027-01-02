/* REXVA Scoresheet inside REXVA CBT Online. Generated parts share sb, app, esc and me from index.html. */
const Scoresheet = (() => {
const $ = id => document.getElementById(id);
const W = t => { const v = school.words?.[t] ?? t; return String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`); };
const roundScore = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
let school = {}, classes = [], cur, tab = "scores", reports;
const check = r => { if (r.error) { alert(r.error.message); throw r.error; } return r.data; };
const period = () => [school.session || "", school.term || "", school.ca || ""].join("|");
const senior = () => /10|11|12|SS/i.test(cur.name);
const grade = p => (senior() ? [[80,"A1"],[70,"B2"],[65,"B3"],[60,"C4"],[55,"C5"],[50,"C6"],[45,"D7"],[40,"E8"],[0,"F9"]] : [[80,"A"],[70,"B"],[60,"C"],[50,"P"],[0,"F"]]).find(x => p >= x[0])[1];
const opts = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`).join("");

async function load() {
  school = check(await sb.from("ss_school").select("data").eq("id", 1).maybeSingle())?.data || {};
  classes = check(await sb.from("ss_classes").select("*").order("name"));
  cur = classes.find(c => c.id === cur?.id) || classes[0];
}
function show() {
  const admin = me.role === "admin", tabs = admin ? [["scores","Enter scores"],["setup","Setup"],["assign","Teachers"],["reports","Report slips"],["mock","Mock certificates"],["annual","Annual result"],["broad","Broadsheet"],["record","Class record"],["progress","Progress"]] : [["scores","Enter scores"],["record","Class record"]];
  app.innerHTML = `<div class="tabs no-print" ${["promote", "past", "backup"].includes(tab) ? "hidden" : ""}>${tabs.map(([k,l]) => `<a href="#" data-t="${k}" class="${k===tab?"on":""}">${l}</a>`).join("")}</div>
  <h1 class="no-print">Scoresheet</h1><select id="cls" class="no-print" aria-label="Class">${opts(classes.map(c => [c.id, c.name]), cur?.id)}</select><div id="view"></div>`;
  app.querySelectorAll("[data-t]").forEach(a => a.onclick = e => { e.preventDefault(); tab = a.dataset.t; show(); });
  $("cls").onchange = e => { cur = classes.find(c => c.id === e.target.value); show(); };
  if (tab === "setup") return setup();
  if (cur) students().then(open); else open();
}
function open() {
  if (tab === "backup") return backup();
  if (!cur) return $("view").innerHTML = "<p>No class yet. The admin creates one in Setup, then assigns teachers.</p>";
  ({ scores, assign, reports: () => reports(false), mock: () => reports(true), annual, broad, record, progress, promote, past })[tab]();
}
async function students() {
  const list = check(await sb.from("ss_students").select("*").eq("class_name", cur.name).eq("active", true).order("name").range(0, 999));
  cur.data.students = list.map(s => ({ sid: s.id, g: s.sex, n: list.filter(x => x.name === s.name).length > 1 ? `${s.name} (${s.login_id.slice(-4)})` : s.name }));
}
const idOf = n => cur.data.students.find(s => s.n === n).sid;
let marks = async () => {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const page = check(await sb.from("ss_scores").select("*").eq("class_id", cur.id).eq("period", period()).order("student_id").order("subject").order("comp").range(i, i + 999));
    out.push(...page.map(r => ({ ...r, student: cur.data.students.find(s => s.sid === r.student_id)?.n }))); if (page.length < 1000) return out;
  }
};
async function scores(sub) {
  const d = cur.data;
  let subs = d.subjects || [];
  if (me.role !== "admin") { const a = check(await sb.from("ss_assignments").select("subject").eq("class_id", cur.id).eq("teacher_id", me.id)); subs = a.map(x => x.subject); }
  sub = sub || subs[0];
  if (!sub) return $("view").innerHTML = "<p>No subject assigned to you in this class.</p>";
  const rows = await marks();
  const savedMap = new Map();
  rows.filter(r => r.subject === sub).forEach(r => savedMap.set(`${r.student}|${r.comp}`, String(r.value)));
  const val = (n, k) => savedMap.get(`${n}|${k}`) ?? "";

  $("view").innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px;">
    <select id="sub" aria-label="Subject" style="margin:0;">${opts(subs.map(s => [s, s]), sub)}</select>
    <button type="button" class="btn" id="btnUndo" disabled title="Undo (Ctrl+Z)">Undo</button>
    <button type="button" class="btn" id="btnRedo" disabled title="Redo (Ctrl+Y)">Redo</button>
    <span id="saveStatus" style="font-size:0.9em;font-weight:500;color:#666;margin-left:auto;">All changes saved</span>
  </div>
  <form id="f" class="card tbl"><table><tr><th>Student</th>${d.comps.map(c => `<th>${esc(c.n)} (${esc(c.m)})</th>`).join("")}</tr>
  ${(d.students || []).map(s => `<tr><td>${esc(s.n)}</td>${d.comps.map(c => `<td><input type="number" step="any" min="0" max="${esc(c.m)}" data-n="${esc(s.n)}" data-k="${esc(c.k)}" value="${esc(val(s.n, c.k))}"></td>`).join("")}</tr>`).join("")}</table></form>`;

  const statusEl = $("saveStatus"), btnUndo = $("btnUndo"), btnRedo = $("btnRedo");
  const undoStack = [], redoStack = [];
  const timers = new Map();
  // fixed at render time, so a late save cannot land in another class or term
  const classId = cur.id, term = period(), ids = new Map(d.students.map(s => [s.n, s.sid]));
  const keyFor = i => ({ class_id: classId, period: term, student_id: ids.get(i.dataset.n), subject: sub, comp: i.dataset.k });
  const status = (text, color) => { statusEl.textContent = text; statusEl.style.color = color; };
  $("f").onsubmit = e => e.preventDefault();
  $("f").addEventListener("bulksave", async e => {
    const list = e.detail;
    list.forEach(i => clearTimeout(timers.get(i)));
    status("Saving...", "#b06000");
    for (let at = 0; at < list.length; at += 500) {
      const part = list.slice(at, at + 500);
      const { error } = await sb.from("ss_scores").upsert(part.map(i => ({ ...keyFor(i), value: roundScore(i.value) })), { onConflict: "class_id,period,student_id,subject,comp" });
      if (error) { status("Save failed: " + error.message, "#d93025"); return alert(`Only ${at} of ${list.length} imported marks were saved: ${error.message}`); }
      part.forEach(i => {
        i.value = String(roundScore(i.value));
        savedMap.set(`${i.dataset.n}|${i.dataset.k}`, i.value);
        i.dataset.lastCommitted = i.value;
      });
    }
    status("Saved", "#188038"); alert(`${list.length} imported mark(s) saved.`);
  });

  const updateHistoryUI = () => {
    btnUndo.disabled = undoStack.length === 0;
    btnRedo.disabled = redoStack.length === 0;
  };

  const persistSingleCell = async (input) => {
    const n = input.dataset.n, k = input.dataset.k, mapKey = `${n}|${k}`;
    const raw = input.value.trim(), prevSaved = savedMap.get(mapKey) ?? "";
    if (raw === "" && prevSaved === "") return;

    const maxVal = parseFloat(input.max);
    const value = raw === "" ? null : roundScore(raw);
    if (raw !== "" && (!Number.isFinite(value) || value < 0 || (!isNaN(maxVal) && value > maxVal))) {
      statusEl.textContent = `Invalid score (0 - ${maxVal})`;
      statusEl.style.color = "#d93025";
      return;
    }
    const normalized = value === null ? "" : String(value);
    if (normalized === prevSaved) { input.value = normalized; return; }

    statusEl.textContent = "Saving...";
    statusEl.style.color = "#b06000";

    const key = keyFor(input);
    let res;
    if (raw !== "") {
      res = await sb.from("ss_scores").upsert({ ...key, value }, { onConflict: "class_id,period,student_id,subject,comp" });
    } else {
      res = await sb.from("ss_scores").delete().match(key);
    }

    if (res.error) {
      statusEl.textContent = "Save failed: " + res.error.message;
      statusEl.style.color = "#d93025";
    } else {
      if (raw !== "") {
        savedMap.set(mapKey, normalized);
        input.value = normalized;
        input.dataset.lastCommitted = normalized;
      }
      else savedMap.delete(mapKey);
      statusEl.textContent = "Saved";
      statusEl.style.color = "#188038";
    }
  };

  const queueSave = (input) => {
    statusEl.textContent = "Unsaved changes...";
    statusEl.style.color = "#b06000";
    clearTimeout(timers.get(input));
    timers.set(input, setTimeout(() => persistSingleCell(input), 600));
  };

  const recordChange = (input) => {
    const mapKey = `${input.dataset.n}|${input.dataset.k}`;
    const oldVal = input.dataset.lastCommitted ?? (savedMap.get(mapKey) ?? "");
    const newVal = input.value.trim();
    if (oldVal !== newVal) {
      undoStack.push({ n: input.dataset.n, k: input.dataset.k, oldVal, newVal });
      redoStack.length = 0;
      input.dataset.lastCommitted = newVal;
      updateHistoryUI();
    }
  };

  const applyHistory = async (action, isUndo) => {
    const targetVal = isUndo ? action.oldVal : action.newVal;
    const input = $("f").querySelector(`input[data-n="${CSS.escape(action.n)}"][data-k="${CSS.escape(action.k)}"]`);
    if (!input) return;
    input.value = targetVal;
    input.dataset.lastCommitted = targetVal;
    input.focus();
    updateHistoryUI();
    await persistSingleCell(input);
  };

  const doUndo = async () => {
    if (!undoStack.length) return;
    const action = undoStack.pop();
    redoStack.push(action);
    await applyHistory(action, true);
  };

  const doRedo = async () => {
    if (!redoStack.length) return;
    const action = redoStack.pop();
    undoStack.push(action);
    await applyHistory(action, false);
  };

  $("f").querySelectorAll("input").forEach(inp => {
    inp.dataset.lastCommitted = inp.value;
    inp.addEventListener("input", () => queueSave(inp));
    inp.addEventListener("change", () => {
      clearTimeout(timers.get(inp));
      recordChange(inp);
      persistSingleCell(inp);
    });
    inp.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        clearTimeout(timers.get(inp));
        recordChange(inp);
        e.shiftKey ? doRedo() : doUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        clearTimeout(timers.get(inp));
        recordChange(inp);
        doRedo();
      }
    });
  });

  btnUndo.onclick = doUndo;
  btnRedo.onclick = doRedo;
  $("sub").onchange = e => { scores(e.target.value); };
  $("f").onsubmit = e => e.preventDefault();
}
const SUBJECTS = ['MATHEMATICS','ENGLISH LANGUAGE','BASIC SCIENCE & TECHNOLOGY','CULTURAL & CREATIVE ARTS','IGBO LANGUAGE','FRENCH','BUSINESS STUDIES','NATIONAL VALUE EDUCATION','NIGERIA HISTORY','CHRISTIAN RELIGIOUS STUDIES','PREVOCATIONAL STUDIES'];
const SENIOR_SUBJECTS = ['MATHEMATICS','ENGLISH LANGUAGE','IGBO LANGUAGE','CITIZENSHIP & HERITAGE STUDIES','GOVERNMENT','FURTHER MATHEMATICS','LITERATURE','BIOLOGY','CHEMISTRY','PHYSICS','FASHION DESIGN & DRESS MAKING','DIGITAL TECHNOLOGY','ECONOMICS','FOOD & NUTRITION','ACCOUNTING','COMMERCE','GEOGRAPHY','TECHNICAL DRAWING','FRENCH','AGRICULTURAL SCIENCE','CHRISTIAN RELIGIOUS STUDIES','CIVIC EDUCATION'];
function setup() {
  const d = cur?.data || {}, comps = d.comps || [{k:"ha",n:"H/A",m:5},{k:"cw",n:"C/W",m:2},{k:"as",n:"ASS",m:2},{k:"nt",n:"NOTE",m:1},{k:"cat",n:"CAT1",m:10}];
  const fields = [["name","School name"],["addr","Address"],["phone","School phone"],["email","School email"],["ca","Assessment (CA or exam)"],["session","Session"],["term","Term"]];
  const box = (id, label, value, extra = "") => `<label>${label}<input id="${id}" value="${esc(value)}" ${extra}></label>`;
  const row = c => `<div class="comp" data-k="${esc(c.k)}">${`<label>Name<input class="cn" value="${esc(c.n)}"></label><label>Max mark<input class="cm" type="number" min="0" step="any" value="${esc(c.m)}"></label>`}</div>`;
  $("view").innerHTML = `<form id="f" class="stack">
  <section class="card"><h2>School details</h2><p class="hint">These appear on every report slip and certificate, for all classes.</p><div class="fields">${fields.map(([k,l]) => box("s_" + k, l, school[k] ?? (k === "name" ? "REXVA SCORESHEET" : ""))).join("")}</div></section>
  <section class="card"><h2>Class details</h2><p class="hint">Year 7 to 9 is graded A to F. Year 10 to 12 is graded A1 to F9.</p><div class="fields">${box("cn", "Class", cur?.name, 'required list="years"')}<datalist id="years">${[7,8,9,10,11,12].map(y => `<option>YEAR ${y}</option>`).join("")}</datalist>${box("tn", "Class teacher name", d.teacher)}${box("ds", "Designation", d.desig)}</div></section>
  <div class="cols"><section class="card"><h2>Score columns</h2><p class="hint">Total is out of <b>${comps.reduce((a, c) => a + +c.m, 0)}</b>. Clear a name to remove it.</p><div id="comps">${comps.map(row).join("")}</div>
    <button type="button" class="btn" id="addc">Add column</button>${box("tt", "Total score (change to rescale)", "", 'type="number" step="any" min="1"')}${box("mk", "Mock mark column name", comps.find(c => c.k === (school.mockSrc || "cat"))?.n)}</section>
  <section class="card"><h2>Subjects</h2><p class="hint">One subject per line.</p><button type="button" class="btn" id="jun">Junior list</button> <button type="button" class="btn" id="sen">Senior list</button><textarea id="su" rows="12" aria-label="Subjects">${esc((d.subjects || []).join("\n"))}</textarea></section>
  <section class="card"><h2>Students <span id="count"></span></h2><p class="hint">Add new students, one per line: NAME, M or F. Edit or delete in the Students menu.</p><textarea id="st" rows="6" aria-label="New students"></textarea><p id="have" class="hint"></p></section></div>
  <section class="card"><h2>Result wording</h2><p class="hint">Every heading on the printed results. Clear a box to leave it out.</p><div class="fields">${WORDS.map((w, i) => box("w" + i, w, school.words?.[w] ?? w)).join("")}</div></section>
  <button class="btn primary">Save class</button> <button class="btn" type="button" id="new">New class</button></form>
  ${cur ? `<section class="card"><h2>Teacher assignments</h2><div id="assignBox"></div></section>` : ""}`;
  const lines = id => $(id).value.split("\n").map(x => x.trim()).filter(Boolean);
  $("new").onclick = () => { cur = undefined; show(); };
  $("addc").onclick = () => $("comps").insertAdjacentHTML("beforeend", row({ k: "c" + Math.random().toString(36).slice(2, 8), n: "", m: 10 }));
  [["jun", () => SUBJECTS], ["sen", () => SENIOR_SUBJECTS]].forEach(([id, list]) => $(id).onclick = () => { if (confirm("Replace the subject list?")) $("su").value = list().join("\n"); });
  let known = [];
  if (cur) (async () => {
    known = (check(await sb.from("ss_students").select("name").eq("class_name", cur.name).order("name").range(0, 999))).map(s => s.name);
    $("count").textContent = known.length; $("have").textContent = known.join(", ");
    const people = check(await sb.from("profiles").select("*").eq("role", "teacher").eq("status", "approved")), has = check(await sb.from("ss_assignments").select("*").eq("class_id", cur.id));
    $("assignBox").innerHTML = `<div class="tbl"><table><tr><th>${W("S/N")}</th><th>Subject</th><th>Teacher</th></tr>${(cur.data.subjects || []).map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s)}</td><td><select data-s="${esc(s)}" aria-label="Teacher for ${esc(s)}">${opts([["", "Not assigned"], ...people.map(p => [p.id, p.full_name || p.username || "Teacher"])], has.find(a => a.subject === s)?.teacher_id || "")}</select></td></tr>`).join("")}</table></div>`;
    publishAssignments($("assignBox"));
  })();
  $("f").onsubmit = async e => {
    e.preventDefault();
    const list = [...$("comps").children].map(el => ({ k: el.dataset.k, n: el.querySelector(".cn").value.trim().toUpperCase(), m: +el.querySelector(".cm").value || 0 })).filter(c => c.n);
    if (!list.length) return alert("Keep at least one score column.");
    const t = +$("tt").value, old = list.reduce((a, c) => a + c.m, 0);
    if (t && old) list.forEach(c => c.m = Math.round(c.m * t / old * 100) / 100);
    fields.forEach(([k]) => school[k] = $("s_" + k).value.trim());
    school.words = Object.fromEntries(WORDS.map((w, i) => [w, $("w" + i).value.trim()]));
    school.mockSrc = list.find(c => c.n === $("mk").value.trim().toUpperCase())?.k || list.at(-1).k;
    check(await sb.from("ss_school").upsert({ id: 1, data: school }));
    const data = { ...d, comps: list, teacher: $("tn").value.trim(), desig: $("ds").value.trim(), subjects: lines("su").map(x => x.toUpperCase()) };
    delete data.students;
    const rowData = { name: $("cn").value.trim().toUpperCase(), data };
    cur = check(await (cur ? sb.from("ss_classes").update(rowData).eq("id", cur.id) : sb.from("ss_classes").insert(rowData)).select().single());
    const fresh = lines("st").map(l => { const [n, g = "M"] = l.split(","); return { name: n.trim().toUpperCase(), sex: /^\s*f/i.test(g) ? "F" : "M", class_name: rowData.name, login_id: newLoginId() }; }).filter(s => s.name && !known.includes(s.name));
    if (fresh.length) check(await sb.from("ss_students").insert(fresh));
    await load(); alert("Saved"); show();
  };
}
// choices are held on screen until Publish is pressed
function publishAssignments(box) {
  const selects = [...box.querySelectorAll("select[data-s]")], classId = cur.id;
  if (!selects.length) return;
  const b = document.createElement("button"), note = document.createElement("p");
  b.type = "button"; b.className = "btn primary"; b.textContent = "Publish"; b.disabled = true; note.className = "hint"; note.setAttribute("role", "status");
  selects.at(-1).closest(".card, #assignBox").append(b, note);
  selects.forEach(el => { el.dataset.saved = el.value; el.onchange = () => { const changed = selects.some(x => x.value !== x.dataset.saved); b.disabled = !changed; note.textContent = changed ? "Not published yet." : ""; }; });
  b.onclick = async () => {
    b.disabled = true; note.textContent = "Publishing...";
    for (const el of selects.filter(x => x.value !== x.dataset.saved)) {
      const key = { class_id: classId, subject: el.dataset.s };
      const { error } = await (el.value ? sb.from("ss_assignments").upsert({ ...key, teacher_id: el.value }) : sb.from("ss_assignments").delete().match(key));
      if (error) { b.disabled = false; note.textContent = "Publish failed: " + error.message; return; }
      el.dataset.saved = el.value;
    }
    note.textContent = "Published.";
  };
}
async function assign() {
  const people = check(await sb.from("profiles").select("*").eq("role", "teacher").eq("status", "approved")), has = check(await sb.from("ss_assignments").select("*").eq("class_id", cur.id));
  $("view").innerHTML = `<div class="card">${(cur.data.subjects || []).map(s => `<label>${esc(s)}<select data-s="${esc(s)}">${opts([["", "Not assigned"], ...people.map(p => [p.id, p.full_name || p.username || "Teacher"])], has.find(a => a.subject === s)?.teacher_id || "")}</select></label>`).join("")}<p>Only approved teachers are listed.</p></div>`;
  publishAssignments($("view"));
}
const R_A = ['Excellent result. Keep up the great work.', 'Outstanding performance. Keep it up.', 'Brilliant work. Maintain this standard.', 'An excellent display of hard work. Well done.', 'Very impressive result. Keep aiming high.'];
const R_B = ['A very good performance. Aim higher next time.', 'Very good work. A little more effort will make it excellent.', 'A commendable result. Keep working hard.', 'Well done. You can still do better.', 'A very good effort. Keep it up.'];
const R_C = ['A good effort. More practice will bring improvement.', 'A fair performance. Put in more effort.', 'Good, but there is room for improvement.', 'A satisfactory result. Work harder next term.', 'You can do better with more focus and practice.'];
const R_P = ['A fair pass. Put in more effort to improve.', 'Just a pass. You need to work harder.', 'An average result. Give more time to your studies.', 'Needs more focus and regular practice.', 'You can do better. Be more serious with your books.'];
const R_F = ['Poor result. Needs serious attention and extra support.', 'Below expectation. Much more effort is required.', 'Very weak performance. Extra lessons are advised.', 'Needs to work much harder and seek help.', 'Unsatisfactory. Serious improvement is needed.'];

const autoRemark = (g, n) => {
  const sets = { A: () => R_A, B: () => R_B, C: () => R_C, D: () => R_P, E: () => R_P, P: () => R_P, F: () => R_F };
  let list; try { list = sets[g[0]](); } catch (e) { list = [{ A: "Excellent result.", B: "Very good result.", C: "A good effort." }[g[0]] || "You can do better. Work harder."]; }
  return list[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % list.length];
};
const readImg = (file, done) => {
  if (!file) return;
  if (file.size > 200000) return alert("Choose a signature picture under 200 KB.");
  const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file);
};
const saveClass = async () => check(await sb.from("ss_classes").update({ data: { ...cur.data, students: undefined } }).eq("id", cur.id));
const saveSchool = async () => check(await sb.from("ss_school").upsert({ id: 1, data: school }));
const title = s => String(s || "").toLowerCase().replace(/(^|[\s-])\S/g, x => x.toUpperCase());
const sig = src => /^data:image\//.test(src || "") ? `<img src="${esc(src)}" alt="Signature" style="height:40px">` : "";
reports = async function (mock) {
  const d = cur.data, rows = await marks(), admin = me.role === "admin";
  const total = d.comps.reduce((a, c) => a + +c.m, 0), mc = d.comps.find(c => c.k === (school.mockSrc || "cat")), cert = school.cert || {};
  const exam = cert.exam || (senior() ? "first Mock Senior School Certificate Examination" : "first Basic Education Certificate Examination");
  const slips = (d.students || []).map(s => {
    let sum = 0, n = 0;
    const list = (d.subjects || []).map(sub => {
      const mine = rows.filter(r => r.student === s.n && r.subject === sub), get = k => mine.find(r => r.comp === k)?.value;
      const t = d.comps.reduce((a, c) => a + +(get(c.k) || 0), 0), m = mc && +mc.m ? get(mc.k) : undefined;
      if (!mine.length || (mock && m === undefined)) return "";
      sum += total ? t / total * 100 : 0; n++;
      return mock ? `<tr><td>${n}.</td><td class="l">${esc(sub)}</td><td>${grade(m / mc.m * 100)}</td></tr>`
        : (() => {
          const pc = total ? t / total * 100 : 0, band = pc >= 70 ? 0 : pc >= 55 ? 1 : pc >= 40 ? 2 : 3;
          return `<tr><td class="l">${esc(sub)}</td>${d.comps.map(c => `<td>${get(c.k) ?? ""}</td>`).join("")}<td>${Math.round(t * 10) / 10}</td><td>${grade(pc)}</td>${[0, 1, 2, 3].map(i => `<td>${i === band ? "&#9745;" : "&#9744;"}</td>`).join("")}</tr>`;
        })();
    }).join("");
    if (!n) return "";
    if (mock) return `<section class="cert"><div class="cframe"><i></i><i></i><i></i><i></i></div><img class="wm" src="brand/logo.png" alt="">
      <div class="ch"><h2 class="cn">${esc(school.name)}</h2><p class="ca">${esc(school.addr)}</p><img class="clogo" src="brand/logo.png" alt=""><div class="cband">${W("MOCK CERTIFICATE EXAMINATION")}</div>
      <h3 class="ctitle">${W("STATEMENT OF RESULT/ TESTIMONIAL")}</h3><p class="ccert">${W("This is to Certify that")}</p><p class="cname">${esc(title(s.n))}</p>
      <p class="ctook">${W("took the")} ${esc(exam)}<br>${W("conducted by")} <b>${esc(title(school.name))}</b>.<br>${W("For")} ${esc(school.term)} ${W("Term,")} ${esc(school.session)} ${W("Academic Session")}</p></div>
      <p class="cres">${W("The result is as stated below:")}</p><table class="ct"><thead><tr><th>${W("S/N")}</th><th>${W("SUBJECTS")}</th><th>${W("GRADE")}</th></tr></thead><tbody>${list}</tbody></table>
      <div class="cfoot"><div>${sig(cert.sig)}<b>${esc(cert.coord || "COORDINATOR")}</b></div><div><span class="cdate">${esc(cert.date)}</span><b>${W("DATE")}</b></div></div></section>`;
    const avg = sum / n, rem = d.rem?.[s.n] || autoRemark(grade(avg), s.n);
    const det = (l, v) => `<div><span>${l}</span><b>${esc(v)}</b></div>`;
    const subs = (d.subjects || []).map(sub => ({ sub, mine: rows.filter(r => r.student === s.n && r.subject === sub) })).filter(x => x.mine.length);
    const got = x => d.comps.reduce((a, c) => a + +(x.mine.find(r => r.comp === c.k)?.value || 0), 0), sum2 = subs.reduce((a, x) => a + got(x), 0);
    const info = (l, v) => `<div><small>${l}</small><b>${esc(v)}</b></div>`;
    const classic = `<section class="classic"><div class="hd"><img src="brand/logo.png" alt=""><h2>${esc(school.name)}</h2><p>${esc(school.addr)}</p><p>${esc(school.phone)}</p><p>${esc(school.email)}</p></div>
      <div class="band"><b>${esc(school.ca)} ${W("CONTINUOUS ASSESSMENT REPORT")}</b><span>${esc(school.session)} ${W("Academic Session")}</span></div>
      <div class="info">${info(W("Student"), s.n)}${info(W("Term"), school.term)}${info(W("Class"), cur.name)}${info(W("Gender"), s.g)}${info(W("No in class"), d.students.length)}</div>
      <table><tr><th>${W("S/N")}</th><th class="s">${W("Subjects")}</th>${d.comps.map(c => `<th>${esc(c.n)} (${esc(c.m)})</th>`).join("")}<th>${W("Total")} (${total})</th><th>${W("Per (100%)")}</th><th>${W("Grade")}</th></tr>
      ${subs.map((x, i) => { const t = got(x), p = total ? t / total * 100 : 0; return `<tr><td>${i + 1}</td><td class="s">${esc(x.sub)}</td>${d.comps.map(c => `<td>${x.mine.find(r => r.comp === c.k)?.value ?? ""}</td>`).join("")}<td><b>${Math.round(t * 10) / 10}</b></td><td>${p.toFixed(1)}</td><td>${grade(p)}</td></tr>`; }).join("")}</table>
      <div class="sum">${info(W("Total obtained"), `${Math.round(sum2 * 10) / 10} / ${total * subs.length}`)}${info(W("Overall percentage"), avg.toFixed(1) + "%")}${info(W("Overall grade"), grade(avg))}</div>
      <div class="sig"><label class="w">${W("Remark")}<textarea data-rem="${esc(s.n)}" ${admin ? "" : "readonly"}>${esc(rem)}</textarea></label>
      <div><small>${W("Class teacher")}</small><span>${esc(d.teacher)}</span>${sig(d.rsig)}</div><div><small>${esc(school.coordDesig || "Coordinator")}</small>${sig(school.coordSig)}</div></div></section>`;
    return classic + `<section class="sheet"><div class="hd"><img src="brand/logo.png" alt=""><h2>${esc(school.name)}</h2><p>${esc(school.addr)}</p><p>${esc(school.phone)}</p><p>${esc(school.email)}</p></div>
      <h3>${W("Score Sheet")}</h3><p class="dt"><b>${W("Date:")}</b> ${new Date().toLocaleDateString("en-GB").replace(/\//g, "-")}</p>
      <h4>${W("Student Details")}</h4><div class="det">${det(W("Name:"), s.n)}${det(W("Class:"), cur.name)}${det(W("Session:"), school.session)}${det(W("Term:"), school.term)}${det(W("Assessment:"), school.ca)}${det(W("Average:"), avg.toFixed(1) + "% (" + grade(avg) + ")")}</div>
      <h4>${W("Student Score Details")}</h4><div class="wrap"><table><thead><tr><th class="l" rowspan="2">${W("SUBJECT")}</th><th colspan="${d.comps.length + 2}" class="grp">${W("Scores")}</th><th colspan="4" class="grp">${W("Performance")}</th></tr>
      <tr>${d.comps.map(c => `<th>${esc(c.n)}<br>${esc(c.m)}</th>`).join("")}<th>${W("Total")}<br>${total}</th><th>${W("Grade")}</th><th>${W("Excellent")}</th><th>${W("Good")}</th><th>${W("Average")}</th><th>${W("Poor")}</th></tr></thead><tbody>${list}</tbody></table></div>
      <h4>${W("Remark")}</h4><textarea rows="2" aria-label="Remark" data-rem="${esc(s.n)}" ${admin ? "" : "readonly"}>${esc(rem)}</textarea>
      <div class="sg"><p><b>${W("Class teacher:")}</b> ${esc(d.teacher)}<br>${sig(d.rsig)}</p><p><b>${esc(school.coordDesig || "Coordinator")}:</b><br>${sig(school.coordSig)}</p></div></section>`;
  }).join("");
  const field = (id, label, value) => `<label>${label}<input id="${id}" value="${esc(value)}"></label>`;
  const panel = !admin ? "" : `<div class="card no-print">${mock ? field("x_exam", "Examination name", exam) + field("x_date", "Certificate date", cert.date) + field("x_coord", "Signer", cert.coord || "COORDINATOR") + `<label>Signer signature<input type="file" accept="image/*" id="x_sig"></label>`
    : field("x_teacher", "Class teacher name", d.teacher) + `<label>Class teacher signature<input type="file" accept="image/*" id="x_rsig"></label>` + field("x_desig", "Coordinator designation", school.coordDesig || "Coordinator") + `<label>Coordinator signature<input type="file" accept="image/*" id="x_csig"></label>`}
    <button class="btn" id="x_save">Save these details</button></div>`;
  $("view").innerHTML = panel + (slips ? `<button class="btn no-print" onclick="print()">Print</button>${slips}` : "<p>No marks to show yet.</p>");
  $("view").querySelectorAll("[data-rem]").forEach(el => el.onchange = async () => { d.rem = { ...d.rem, [el.dataset.rem]: el.value.trim() }; await saveClass(); });
  if (!admin) return;
  const file = (id, set, save) => $(id) && ($(id).onchange = e => readImg(e.target.files[0], async u => { set(u); await save(); reports(mock); }));
  file("x_sig", u => school.cert = { ...school.cert, sig: u }, saveSchool);
  file("x_rsig", u => d.rsig = u, saveClass);
  file("x_csig", u => school.coordSig = u, saveSchool);
  $("x_save").onclick = async () => {
    if (mock) school.cert = { ...school.cert, exam: $("x_exam").value, date: $("x_date").value, coord: $("x_coord").value };
    else { d.teacher = $("x_teacher").value; school.coordDesig = $("x_desig").value; await saveClass(); }
    await saveSchool(); alert("Saved"); reports(mock);
  };
};

const WORDS = ["CONTINUOUS ASSESSMENT REPORT", "Score Sheet", "Student Details", "Student Score Details", "Remark", "Date:", "SUBJECT", "Scores", "Performance", "Excellent", "Good", "Average", "Poor", "Grade", "S/N", "Subjects", "Per (100%)", "Class teacher:", "CONTINUOUS ASSESSMENT REPORT", "Academic Session", "MOCK CERTIFICATE EXAMINATION", "STATEMENT OF RESULT/ TESTIMONIAL", "This is to Certify that", "took the", "conducted by", "For", "Term,", "The result is as stated below:", "SUBJECTS", "GRADE", "DATE", "Class teacher", "Name:", "Class:", "Session:", "Term:", "Assessment:", "Average:", "Student", "Term", "Class", "Gender", "No in class", "Total obtained", "Overall percentage", "Overall grade", "Total", "Annual Result", "1ST", "2ND", "3RD"];
async function annual(given) {
  const d = cur.data, totals = new Map(d.comps.map(c => [c.k, +c.m])), max = d.comps.reduce((a, c) => a + +c.m, 0), rows = given ? [...given] : [];
  for (let i = 0; !given; i += 1000) {
    const p = check(await sb.from("ss_scores").select("*").eq("class_id", cur.id).order("period").order("student_id").order("subject").order("comp").range(i, i + 999));
    rows.push(...p); if (p.length < 1000) break;
  }
  const terms = ["1ST", "2ND", "3RD"];
  // a term's mark for a subject is the average percentage of its assessments
  const termMark = (sid, subject, term) => {
    const by = {};
    rows.forEach(r => { const [se, te] = r.period.split("|"); if (r.student_id === sid && r.subject === subject && se.trim() === String(school.session).trim() && te.trim().toUpperCase() === term && totals.has(r.comp)) by[r.period] = (by[r.period] || 0) + +r.value; });
    const list = Object.values(by); return list.length && max ? list.reduce((a, v) => a + v, 0) / list.length / max * 100 : null;
  };
  const mean = list => list.reduce((a, v) => a + v, 0) / list.length, show1 = v => v === null ? "" : v.toFixed(1);
  const sheets = d.students.map(s => {
    const subs = (d.subjects || []).map(sub => ({ sub, t: terms.map(t => termMark(s.sid, sub, t)) })).filter(x => x.t.some(v => v !== null));
    if (!subs.length) return "";
    const avgs = subs.map(x => mean(x.t.filter(v => v !== null)));
    const total100 = mean(avgs), g = grade(total100), admin = me.role === "admin", ro = admin ? "" : "readonly";
    const rem = d.rem?.[s.n] || autoRemark(g, s.n);
    const det = (l, v) => `<div><span>${l}</span><b>${esc(v)}</b></div>`, info = (l, v) => `<div><small>${l}</small><b>${esc(v)}</b></div>`;
    const heads = terms.map(t => `<th>${W(t)}</th>`).join("") + `<th>${W("Average")}</th><th>${W("Grade")}</th>`;
    const cells = (x, i) => x.t.map(v => `<td>${show1(v)}</td>`).join("") + `<td>${avgs[i].toFixed(1)}</td><td>${grade(avgs[i])}</td>`;
    const ticks = v => { const band = v >= 70 ? 0 : v >= 55 ? 1 : v >= 40 ? 2 : 3; return [0, 1, 2, 3].map(i => `<td>${i === band ? "&#9745;" : "&#9744;"}</td>`).join(""); };
    const classic = `<section class="classic"><div class="hd"><img src="brand/logo.png" alt=""><h2>${esc(school.name)}</h2><p>${esc(school.addr)}</p><p>${esc(school.phone)}</p><p>${esc(school.email)}</p></div>
      <div class="band"><b>${W("Annual Result")}</b><span>${esc(school.session)} ${W("Academic Session")}</span></div>
      <div class="info">${info(W("Student"), s.n)}${info(W("Class"), cur.name)}${info(W("Gender"), s.g || "")}${info(W("No in class"), given ? "" : d.students.length)}</div>
      <table><tr><th>${W("S/N")}</th><th class="s">${W("Subjects")}</th>${heads}</tr>${subs.map((x, i) => `<tr><td>${i + 1}</td><td class="s">${esc(x.sub)}</td>${cells(x, i)}</tr>`).join("")}</table>
      <div class="sum">${info(W("Overall percentage"), total100.toFixed(1) + "%")}${info(W("Overall grade"), g)}</div>
      <div class="sig"><label class="w">${W("Remark")}<textarea data-rem="${esc(s.n)}" ${ro}>${esc(rem)}</textarea></label>
      <div><small>${W("Class teacher")}</small><span>${esc(d.teacher)}</span>${sig(d.rsig)}</div><div><small>${esc(school.coordDesig || "Coordinator")}</small>${sig(school.coordSig)}</div></div></section>`;
    return classic + `<section class="sheet"><div class="hd"><img src="brand/logo.png" alt=""><h2>${esc(school.name)}</h2><p>${esc(school.addr)}</p><p>${esc(school.phone)}</p><p>${esc(school.email)}</p></div>
      <h3>${W("Annual Result")}</h3><p class="dt"><b>${W("Date:")}</b> ${new Date().toLocaleDateString("en-GB").replace(/\//g, "-")}</p>
      <h4>${W("Student Details")}</h4><div class="det">${det(W("Name:"), s.n)}${det(W("Class:"), cur.name)}${det(W("Session:"), school.session)}${det(W("Average:"), total100.toFixed(1) + "% (" + g + ")")}</div>
      <h4>${W("Student Score Details")}</h4><div class="wrap"><table><thead><tr><th class="l" rowspan="2">${W("SUBJECT")}</th><th colspan="5">${W("Scores")}</th><th colspan="4">${W("Performance")}</th></tr>
      <tr>${heads}<th>${W("Excellent")}</th><th>${W("Good")}</th><th>${W("Average")}</th><th>${W("Poor")}</th></tr></thead><tbody>${subs.map((x, i) => `<tr><td class="l">${esc(x.sub)}</td>${cells(x, i)}${ticks(avgs[i])}</tr>`).join("")}</tbody></table></div>
      <h4>${W("Remark")}</h4><textarea rows="2" aria-label="Remark" data-rem="${esc(s.n)}" ${ro}>${esc(rem)}</textarea>
      <div class="sg"><p><b>${W("Class teacher:")}</b> ${esc(d.teacher)}<br>${sig(d.rsig)}</p><p><b>${esc(school.coordDesig || "Coordinator")}:</b><br>${sig(school.coordSig)}</p></div></section>`;
  }).join("");
  $("view").innerHTML = sheets ? `<button class="btn no-print" onclick="print()">Print</button>${sheets}` : "<p>No marks for this session yet.</p>";
  if (me.role === "admin") $("view").querySelectorAll("[data-rem]").forEach(el => el.onchange = async () => {
    d.rem = { ...d.rem, [el.dataset.rem]: el.value.trim() };
    $("view").querySelectorAll("[data-rem]").forEach(o => { if (o.dataset.rem === el.dataset.rem) o.value = el.value; });
    await saveClass();
  });
}
async function backup() {
  const get = async t => check(await sb.from(t).select("*").range(0, 999));
  const scores = [];
  for (let i = 0; ; i += 1000) { const p = check(await sb.from("ss_scores").select("*").order("class_id").order("period").order("student_id").order("subject").order("comp").range(i, i + 999)); scores.push(...p); if (p.length < 1000) break; }
  const blob = new Blob([JSON.stringify({ school, classes, students: await get("ss_students"), scores })], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "rexva-scoresheet-backup.json"; a.click();
  $("view").innerHTML = "<p>Backup downloaded.</p>";
}
/* ===== positions, broadsheet, class record, progress ===== */
const ITEMS = ["Punctuality", "Neatness", "Conduct", "Attentiveness"];
const pages = async make => { const out = []; for (let i = 0; ; i += 1000) { const p = check(await make().range(i, i + 999)); out.push(...p); if (p.length < 1000) return out; } };
const classRows = (id, only) => pages(() => { let x = sb.from("ss_scores").select("*").eq("class_id", id); if (only) x = x.eq("period", only); return x.order("period").order("student_id").order("subject").order("comp"); });
const avgOf = a => a.reduce((x, y) => x + y, 0) / a.length, r1 = v => Math.round(v * 10) / 10;
function figures(rows, annualMode) {
  const d = cur.data, max = d.comps.reduce((a, c) => a + +c.m, 0), keys = new Set(d.comps.map(c => c.k));
  const raw = {};
  rows.forEach(r => {
    const [se, te] = r.period.split("|");
    if (!keys.has(r.comp) || (annualMode ? se.trim() !== String(school.session).trim() : r.period !== period())) return;
    const a = ((raw[r.student_id] ||= {})[r.subject] ||= {}), t = annualMode ? te.trim().toUpperCase() : "now";
    (a[t] ||= {})[r.period] = (a[t][r.period] || 0) + +r.value;
  });
  const list = d.students.filter(s => raw[s.sid]).map(s => {
    const by = {};
    (d.subjects || []).forEach(sub => {
      const t = raw[s.sid][sub]; if (!t) return;
      const terms = Object.entries(t).filter(([k]) => !annualMode || ["1ST", "2ND", "3RD"].includes(k)).map(([, v]) => avgOf(Object.values(v)));
      if (terms.length) by[sub] = annualMode ? (max ? avgOf(terms) / max * 100 : 0) : terms[0];
    });
    const v = Object.values(by), total = v.reduce((a, b) => a + b, 0);
    return { s, by, total, avg: v.length ? total / v.length / (annualMode ? 100 : max || 1) * 100 : 0 };
  }).filter(x => Object.keys(x.by).length);
  const round = v => Math.round(v * 1e4);
  list.forEach(x => x.pos = 1 + list.filter(y => round(y.avg) > round(x.avg)).length);
  const stats = {};
  (d.subjects || []).forEach(sub => { const v = list.map(x => x.by[sub]).filter(n => n !== undefined); if (v.length) stats[sub] = { avg: r1(avgOf(v)), max: r1(Math.max(...v)), min: r1(Math.min(...v)) }; });
  return { list, stats };
}
function decorate(info) {
  $("view").querySelectorAll(".sheet, .classic").forEach(sec => {
    const x = info[sec.querySelector("[data-rem]")?.dataset.rem]; if (!x) return;
    let html = x.pos ? `<p><b>${W("Position")}:</b> ${x.pos} / ${x.count}</p>` : "";
    if (x.stats) html += `<div class="wrap"><table><tr><th class="l s">${W("SUBJECT")}</th><th>${W("Class average")}</th><th>${W("Highest")}</th><th>${W("Lowest")}</th></tr>${Object.entries(x.stats).map(([n, v]) => `<tr><td class="l s">${esc(n)}</td><td>${esc(v.avg)}</td><td>${esc(v.max)}</td><td>${esc(v.min)}</td></tr>`).join("")}</table></div>`;
    if (x.record) {
      const parts = Object.entries(x.record).filter(([, v]) => v !== "").map(([k, v]) => k === "present" ? `${W("Days present")}: ${esc(v)}${x.openDays ? " / " + esc(x.openDays) : ""}` : `${esc(k)}: ${esc(v)}`);
      if (parts.length) html += `<p><b>${W("Attendance and behaviour")}:</b> ${parts.join(" &middot; ")}</p>`;
    }
    const box = document.createElement("div"); box.innerHTML = html;
    sec.querySelector("[data-rem]").closest(".sig, textarea").before(box);
  });
}
async function adminExtras(annualMode) {
  const { list, stats } = figures(await classRows(cur.id, annualMode ? null : period()), annualMode), d = cur.data;
  const recs = annualMode ? [] : check(await sb.from("ss_records").select("*").eq("class_id", cur.id).eq("period", period()));
  decorate(Object.fromEntries(list.map(x => [x.s.n, { pos: d.showPos && x.pos, count: list.length, stats: d.showStats && Object.fromEntries(Object.entries(stats).filter(([n]) => n in x.by)), record: recs.find(r => r.student_id === x.s.sid)?.data, openDays: d.openDays }])));
}
const baseReports = reports, baseAnnual = annual, baseSetup = setup;
reports = async mock => {
  await baseReports(mock);
  if (mock) return;
  if (me.role === "admin") return adminExtras(false);
  const name = cur.data.students[0].n, x = check(await sb.rpc("ss_parent_extras")).find(e => e.key === cur.key && e.class === cur.name && e.session === school.session && e.term === school.term && e.ca === school.ca);
  if (x) decorate({ [name]: { ...x, stats: x.stats && Object.fromEntries(Object.entries(x.stats).filter(([n]) => cur.subs.has(n))) } });
};
annual = async given => { await baseAnnual(given); if (!given) await adminExtras(true); };
setup = () => {
  baseSetup(); if (!cur) return;
  const card = document.createElement("section"); card.className = "card";
  card.innerHTML = `<h2>Positions, attendance and behaviour</h2><label><input type="checkbox" id="o_pos" ${cur.data.showPos ? "checked" : ""}> Show positions</label><label><input type="checkbox" id="o_stats" ${cur.data.showStats ? "checked" : ""}> Show class average, highest and lowest</label>
    <label>Class teacher account<select id="o_form"></select></label><label>Days school opened this term<input id="o_days" type="number" min="0" value="${esc(cur.data.openDays)}"></label><label>Rating items, one per line<textarea id="o_items" rows="5">${esc((cur.data.items || ITEMS).join("\n"))}</textarea></label><button type="button" class="btn primary" id="o_save">Save these options</button>`;
  $("view").append(card);
  sb.from("profiles").select("*").eq("role", "teacher").eq("status", "approved").then(r => $("o_form").innerHTML = opts([["", "Not assigned"], ...check(r).map(p => [p.id, p.full_name || p.username || "Teacher"])], cur.teacher_id || ""));
  $("o_save").onclick = async () => {
    const data = { ...cur.data, students: undefined, showPos: $("o_pos").checked, showStats: $("o_stats").checked, openDays: $("o_days").value, items: $("o_items").value.split("\n").map(x => x.trim()).filter(Boolean) };
    check(await sb.from("ss_classes").update({ data, teacher_id: $("o_form").value || null }).eq("id", cur.id));
    await load(); alert("Saved"); show();
  };
};
async function broad() {
  const rows = await classRows(cur.id);
  const draw = mode => {
    const { list } = figures(rows, mode === "annual"), subs = cur.data.subjects || [], pos = cur.data.showPos;
    const table = [["Student", ...subs, mode === "annual" ? "Sum of %" : "Total", "Average %", "Grade", ...(pos ? ["Position"] : [])], ...list.map(x => [x.s.n, ...subs.map(s => x.by[s] === undefined ? "" : r1(x.by[s])), r1(x.total), r1(x.avg), grade(x.avg), ...(pos ? [x.pos] : [])])];
    $("view").innerHTML = `<div class="no-print"><select id="b_mode" aria-label="Period">${opts([["term", "Current term"], ["annual", "Annual"]], mode)}</select> <button class="btn" id="b_xl">Download Excel</button> <button class="btn" id="b_print">Print</button></div>
      <div class="card tbl slip broadsheet-print"><h3>${esc(school.name)}: ${esc(cur.name)}, ${esc(school.session)}${mode === "annual" ? "" : ", " + esc(school.term) + " term"}</h3><table><thead><tr>${table[0].map(v => `<th>${esc(v)}</th>`).join("")}</tr></thead><tbody>${table.slice(1).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    $("b_mode").onchange = e => draw(e.target.value);
    $("b_print").onclick = () => {
      let pageStyle = document.getElementById("broadsheetPageStyle");
      if (!pageStyle) {
        pageStyle = document.createElement("style");
        pageStyle.id = "broadsheetPageStyle";
        document.head.append(pageStyle);
      }
      pageStyle.textContent = "@page{size:A4 landscape;margin:8mm}";
      document.body.classList.add("printing-broadsheet");
      window.addEventListener("afterprint", () => {
        document.body.classList.remove("printing-broadsheet");
        pageStyle.remove();
      }, { once: true });
      window.print();
    };
    $("b_xl").onclick = async () => {
      if (!window.ExcelJS) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js"; s.onload = ok; s.onerror = () => no(new Error("The Excel tool could not load.")); document.head.append(s); });
      const book = new window.ExcelJS.Workbook(), ws = book.addWorksheet("Broadsheet"); table.forEach(r => ws.addRow(r)); ws.getRow(1).font = { bold: true }; ws.columns.forEach((c, i) => c.width = i ? 14 : 30);
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()])); a.download = `broadsheet-${cur.name}-${mode}.xlsx`; a.click();
    };
  };
  draw("term");
}
async function record() {
  if (me.role !== "admin" && cur.teacher_id !== me.id) return $("view").innerHTML = "<p>Only the class teacher or admin can record this class.</p>";
  const d = cur.data, items = d.items || ITEMS, term = period(), classId = cur.id, recs = check(await sb.from("ss_records").select("*").eq("class_id", classId).eq("period", term));
  $("view").innerHTML = `<div class="card tbl"><p>Ratings are 1 to 5. Days opened: ${esc(d.openDays || "not set")}.</p><table><tr><th>Student</th><th>Days present</th>${items.map(i => `<th>${esc(i)}</th>`).join("")}</tr>${d.students.map(s => { const v = recs.find(r => r.student_id === s.sid)?.data || {}; return `<tr data-id="${s.sid}"><td>${esc(s.n)}</td>${["present", ...items].map(k => `<td><input type="number" min="${k === "present" ? 0 : 1}" max="${k === "present" ? esc(d.openDays || 200) : 5}" data-k="${esc(k)}" value="${esc(v[k])}"></td>`).join("")}</tr>`; }).join("")}</table><button class="btn primary" id="r_save">Save record</button></div>`;
  $("r_save").onclick = async () => {
    const inputs = [...$("view").querySelectorAll("input")];
    if (inputs.some(i => !i.checkValidity())) return alert("Correct the marked values first.");
    const up = [...$("view").querySelectorAll("tr[data-id]")].map(tr => ({ class_id: classId, period: term, student_id: +tr.dataset.id, data: Object.fromEntries([...tr.querySelectorAll("input")].map(i => [i.dataset.k, i.value])) }));
    if (up.length) check(await sb.from("ss_records").upsert(up));
    alert("Record saved");
  };
}
async function progress() {
  const has = check(await sb.from("ss_assignments").select("*")), people = check(await sb.from("profiles").select("*").eq("role", "teacher")), out = [];
  for (const c of classes) {
    const studs = check(await sb.from("ss_students").select("id").eq("class_name", c.name).eq("active", true).range(0, 999)), rows = await classRows(c.id, period());
    const got = new Set(rows.map(r => `${r.student_id}|${r.subject}|${r.comp}`));
    for (const sub of c.data.subjects || []) {
      const done = studs.filter(s => c.data.comps.every(k => got.has(`${s.id}|${sub}|${k.k}`))).length, any = rows.some(r => r.subject === sub);
      const p = people.find(x => x.id === has.find(a => a.class_id === c.id && a.subject === sub)?.teacher_id);
      out.push([c.name, sub, p ? p.full_name || p.username : "Not assigned", `${done} of ${studs.length}`, studs.length && done === studs.length ? "Complete" : any ? "Partial" : "Not started"]);
    }
  }
  const draw = only => {
    $("view").innerHTML = `<label><input type="checkbox" id="p_only" ${only ? "checked" : ""}> Show unfinished only</label><div class="card tbl"><table><tr><th>Class</th><th>Subject</th><th>Teacher</th><th>Students done</th><th>Status</th></tr>${out.filter(r => !only || r[4] !== "Complete").map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</table></div>`;
    $("p_only").onchange = e => draw(e.target.checked);
  };
  draw(false);
}
/* ===== promotion and past results ===== */
async function promote() {
  const d = cur.data, from = cur.name, { list } = figures(await classRows(cur.id), true);
  const n = from.match(/\d+/), next = n ? from.replace(n[0], +n[0] + 1) : "";
  const targets = [["", "Choose the next class"], ...classes.filter(c => c.name !== from).map(c => [c.name, c.name]), ["GRADUATED", "Graduated (final year)"]];
  $("view").innerHTML = `<div class="card"><label>Move promoted pupils to<select id="pr_to">${opts(targets, classes.some(c => c.name === next) ? next : "")}</select></label>
    <p class="hint">Session ${esc(school.session)}. Promote the highest class first.</p><button class="btn" id="pr_all">Mark all promoted</button> <button class="btn" id="pr_undo">Undo last promotion</button>
    <div class="pm-list">${d.students.map(s => { const x = list.find(y => y.s.sid === s.sid); return `<div class="pm-row"><span class="pm-name">${esc(s.n)}</span><span class="pm-avg">${x ? x.avg.toFixed(1) + "%" : "No marks"}</span><span class="pm-pick"><label><input type="radio" name="p${s.sid}" value="yes" data-id="${s.sid}"> Promoted</label><label><input type="radio" name="p${s.sid}" value="no"> Not promoted</label></span></div>`; }).join("")}</div>
    <button class="btn primary" id="pr_go" disabled>Publish promotion</button><p class="hint" id="pr_note" role="status">Mark every pupil to publish.</p></div>`;
  const ready = () => {
    const ok = $("pr_to").value && d.students.length && $("view").querySelectorAll('input[type="radio"]:checked').length === d.students.length;
    $("pr_go").disabled = !ok; $("pr_note").textContent = ok ? "Not published yet." : "Choose the next class and mark every pupil to publish.";
  };
  $("view").querySelectorAll('input[type="radio"], #pr_to').forEach(i => i.onchange = ready);
  $("pr_all").onclick = () => { $("view").querySelectorAll('input[value="yes"]').forEach(i => i.checked = true); ready(); };
  $("pr_go").onclick = async () => {
    const to = $("pr_to").value, picked = [...$("view").querySelectorAll('input[type="radio"]:checked')];
    if (!to) return alert("Choose the next class.");
    if (picked.length !== d.students.length) return alert("Mark every pupil as promoted or not promoted.");
    const ids = picked.filter(i => i.value === "yes").map(i => +i.dataset.id);
    if (!ids.length) return alert("No pupil is marked as promoted.");
    if (!confirm(`Move ${ids.length} pupil(s) from ${from} to ${to}? ${d.students.length - ids.length} will stay.`)) return;
    check(await sb.rpc("ss_promote", { p_from: from, p_to: to, p_ids: ids }));
    alert(`Promotion published: ${ids.length} pupil(s) moved to ${to}.`); show();
  };
  $("pr_undo").onclick = async () => {
    if (!confirm("Undo the last promotion made in the school?")) return;
    const what = check(await sb.rpc("ss_undo_promotion"));
    alert("Undone: " + what); show();
  };
}
async function past() {
  $("cls").style.setProperty("display", "none", "important");
  const rows = await pages(() => sb.from("ss_scores").select("class_id,period,student_id,subject,comp").order("class_id").order("period").order("student_id").order("subject").order("comp"));
  const pupils = await pages(() => sb.from("ss_students").select("id,name,sex,login_id").order("name").order("id"));
  const uniq = a => [...new Set(a)], nameOf = id => classes.find(c => c.id === id)?.name || "";
  const sessionOf = r => r.period.split("|")[0].trim(), termOf = r => r.period.split("|")[1].trim().toUpperCase(), labelOf = p => `${p.split("|")[1]} term, ${p.split("|")[2]}`;
  const btn = (classId, period, session, text, sid) => `<button class="btn" data-c="${esc(classId)}" data-p="${esc(period || "")}" data-y="${esc(session)}" data-s="${sid || ""}">${esc(text)}</button> `;
  const folder = (title, body) => `<details class="card"><summary>&#128193; ${esc(title)}</summary>${body}</details>`;
  const tree = uniq(rows.map(sessionOf)).sort().reverse().map(se => {
    const mine = rows.filter(r => sessionOf(r) === se);
    const terms = uniq(mine.map(termOf)).sort().map(t => folder(`${t} term`, uniq(mine.filter(r => termOf(r) === t).map(r => r.class_id + "~" + r.period)).map(k => { const [c, p] = k.split("~"); return btn(c, p, se, `${nameOf(c)}, ${p.split("|")[2]}`); }).join(""))).join("");
    return folder(se, terms + folder("Annual result", uniq(mine.map(r => r.class_id)).map(c => btn(c, "", se, nameOf(c))).join("")));
  }).join("");
  $("view").innerHTML = `<div class="card"><label>Find a pupil<input id="pa_q" type="search" placeholder="Type at least 2 letters of the name"></label><div id="pa_found"></div></div>${tree || "<p>No saved results yet.</p>"}`;
  const open = async b => {
    const { c, p, y, s } = b.dataset, isYear = !p;
    const ids = uniq(rows.filter(r => r.class_id === c && (isYear ? sessionOf(r) === y : r.period === p)).map(r => r.student_id));
    const studs = pupils.filter(x => ids.includes(x.id)).map(x => ({ sid: x.id, g: x.sex, n: pupils.filter(z => ids.includes(z.id) && z.name === x.name).length > 1 ? `${x.name} (${x.login_id.slice(-4)})` : x.name }));
    const keepSchool = school, keepClass = cur, klass = classes.find(k => k.id === c);
    if (!klass) return alert("That class no longer exists.");
    const [session, term, ca] = isYear ? [y, "", ""] : p.split("|");
    school = { ...school, session, term, ca };
    cur = { ...klass, data: { ...klass.data, students: studs } };
    try {
      await (isYear ? annual() : reports(false));
      $("view").querySelectorAll(".card.no-print").forEach(el => el.remove());
      $("view").querySelectorAll("textarea").forEach(t => { t.readOnly = true; t.onchange = null; });
      // for a name search, keep only that pupil (positions still count the whole class)
      const only = s && studs.find(x => x.sid === +s)?.n;
      if (only) $("view").querySelectorAll(".sheet, .classic").forEach(sec => { if (sec.querySelector("[data-rem]")?.dataset.rem !== only) sec.remove(); });
      const back = document.createElement("button"); back.className = "btn no-print"; back.textContent = "Back to folders"; back.onclick = () => past(); $("view").prepend(back);
    } finally { school = keepSchool; cur = keepClass; }
  };
  const bind = box => box.querySelectorAll("button[data-c]").forEach(b => b.onclick = () => open(b).catch(e => alert(e.message)));
  bind($("view"));
  $("pa_q").oninput = e => {
    const q = e.target.value.trim().toUpperCase(), box = $("pa_found");
    const found = q.length < 2 ? [] : pupils.filter(x => x.name.toUpperCase().includes(q)).slice(0, 10);
    box.innerHTML = found.map(x => {
      const list = uniq(rows.filter(r => r.student_id === x.id).map(r => r.class_id + "~" + r.period)).sort((a, b) => b.split("~")[1].localeCompare(a.split("~")[1]));
      return `<p><b>${esc(x.name)}</b> (${esc(x.login_id)})<br>${list.map(k => { const [c, p] = k.split("~"); return btn(c, p, p.split("|")[0], `${p.split("|")[0]}, ${labelOf(p)}, ${nameOf(c)}`, x.id); }).join("") || "No saved results"}</p>`;
    }).join("") || (q.length < 2 ? "" : "<p>No pupil found.</p>");
    bind(box);
  };
}
const parent = async () => {
  const all = check(await sb.rpc("ss_parent_results"));
  document.body.classList.add("parent-view");
  const results = all.filter(x => x.term !== "ANNUAL"), years = new Map();
  all.filter(x => x.term === "ANNUAL").forEach(x => {
    const k = `${x.key}|${x.class}|${x.session}`;
    if (!years.has(k)) years.set(k, { ...x, ca: "", list: [] });
    years.get(k).list.push(x);
  });
  results.push(...years.values());
  app.innerHTML = `<div class="card no-print"><h2>Scoresheet results</h2>${results.length ? `<select id="pick" aria-label="Result">${opts(results.map((r, i) => [String(i), r.list ? `${r.student}, ${r.class}, ${r.session}, Annual result` : `${r.student}, ${r.class}, ${r.session}, ${r.term} term, ${r.ca}`]), "0")}</select>
    <p><button class="btn" id="slip">Report slip</button> <button class="btn" id="cert">Mock certificate</button></p>` : "<p>No published result yet. A child appears here after the school approves your link and publishes the result.</p>"}</div>
    <div class="card no-print"><h2>Add a child</h2><form id="kid"><input name="sid" placeholder="Child's Login ID" required maxlength="40"><input name="cname" placeholder="Child's name" required maxlength="80"><input name="rel" placeholder="Relationship" required maxlength="30"><button class="btn primary">Send to school</button></form></div><div id="view"></div>`;
  $("kid").onsubmit = async e => {
    e.preventDefault();
    check(await sb.rpc("request_child_link", Object.fromEntries(new FormData(e.target))));
    alert("Sent. The school will check the request."); parent();
  };
  if (!results.length) return;
  const open = mock => {
    const r = results[+$("pick").value];
    document.body.classList.toggle("navy", r.template === "alternate");
    $("cert").hidden = !!r.list; $("slip").textContent = r.list ? "Annual result" : "Report slip";
    school = { ...r.school, session: r.session, term: r.term, ca: r.ca };
    if (r.list) {
      cur = { name: r.class, data: { ...r.data, students: [{ sid: 1, n: r.student }] } };
      return annual(r.list.flatMap(x => x.rows.map(m => ({ student_id: 1, subject: m.subject, comp: m.comp, value: m.value, period: m.period }))));
    }
    cur = { name: r.class, key: r.key, subs: new Set(r.rows.map(x => x.subject)), data: { ...r.data, students: [{ n: r.student }] } };
    marks = async () => r.rows;
    reports(mock);
  };
  $("pick").onchange = () => open(false); $("slip").onclick = () => open(false); $("cert").onclick = () => open(true);
  open(false);
};
return async () => {
  if (me.role === "parent") return parent();
  const page = location.hash.replace("#/", ""), side = ["promote", "past", "backup"];
  if (side.includes(page)) tab = page; else if (side.includes(tab)) tab = "scores";
  await load(); show();
};
})();
