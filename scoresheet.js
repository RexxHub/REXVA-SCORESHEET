/* REXVA Scoresheet inside REXVA CBT Online. Generated parts share sb, app, esc and me from index.html. */
const Scoresheet = (() => {
const $ = id => document.getElementById(id);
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
  const admin = me.role === "admin", tabs = admin ? [["scores","Enter scores"],["setup","Setup"],["assign","Teachers"],["reports","Report slips"],["mock","Mock certificates"],["backup","Backup"]] : [["scores","Enter scores"]];
  app.innerHTML = `<div class="tabs no-print">${tabs.map(([k,l]) => `<a href="#" data-t="${k}" class="${k===tab?"on":""}">${l}</a>`).join("")}</div>
  <h1 class="no-print">Scoresheet</h1><select id="cls" class="no-print" aria-label="Class">${opts(classes.map(c => [c.id, c.name]), cur?.id)}</select><div id="view"></div>`;
  app.querySelectorAll("[data-t]").forEach(a => a.onclick = e => { e.preventDefault(); tab = a.dataset.t; show(); });
  $("cls").onchange = e => { cur = classes.find(c => c.id === e.target.value); show(); };
  if (tab === "setup") return setup();
  if (cur) students().then(open); else open();
}
function open() {
  if (tab === "backup") return backup();
  if (!cur) return $("view").innerHTML = "<p>No class yet. The admin creates one in Setup, then assigns teachers.</p>";
  ({ scores, assign, reports: () => reports(false), mock: () => reports(true) })[tab]();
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
      const { error } = await sb.from("ss_scores").upsert(part.map(i => ({ ...keyFor(i), value: +i.value })), { onConflict: "class_id,period,student_id,subject,comp" });
      if (error) { status("Save failed: " + error.message, "#d93025"); return alert(`Only ${at} of ${list.length} imported marks were saved: ${error.message}`); }
      part.forEach(i => { savedMap.set(`${i.dataset.n}|${i.dataset.k}`, i.value); i.dataset.lastCommitted = i.value; });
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
    if (raw === prevSaved) return;

    const maxVal = parseFloat(input.max);
    if (raw !== "" && (isNaN(+raw) || +raw < 0 || (!isNaN(maxVal) && +raw > maxVal))) {
      statusEl.textContent = `Invalid score (0 - ${maxVal})`;
      statusEl.style.color = "#d93025";
      return;
    }

    statusEl.textContent = "Saving...";
    statusEl.style.color = "#b06000";

    const key = keyFor(input);
    let res;
    if (raw !== "") {
      res = await sb.from("ss_scores").upsert({ ...key, value: +raw }, { onConflict: "class_id,period,student_id,subject,comp" });
    } else {
      res = await sb.from("ss_scores").delete().match(key);
    }

    if (res.error) {
      statusEl.textContent = "Save failed: " + res.error.message;
      statusEl.style.color = "#d93025";
    } else {
      if (raw !== "") savedMap.set(mapKey, raw);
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
  $("sub").onchange = e => { clearTimeout(timers.get(inp)); scores(e.target.value); };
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
    $("assignBox").innerHTML = `<div class="tbl"><table><tr><th>S/N</th><th>Subject</th><th>Teacher</th></tr>${(cur.data.subjects || []).map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s)}</td><td><select data-s="${esc(s)}" aria-label="Teacher for ${esc(s)}">${opts([["", "Not assigned"], ...people.map(p => [p.id, p.full_name || p.username || "Teacher"])], has.find(a => a.subject === s)?.teacher_id || "")}</select></td></tr>`).join("")}</table></div>`;
    $("assignBox").querySelectorAll("select").forEach(el => el.onchange = async () => {
      const key = { class_id: cur.id, subject: el.dataset.s };
      check(await (el.value ? sb.from("ss_assignments").upsert({ ...key, teacher_id: el.value }) : sb.from("ss_assignments").delete().match(key)));
    });
  })();
  $("f").onsubmit = async e => {
    e.preventDefault();
    const list = [...$("comps").children].map(el => ({ k: el.dataset.k, n: el.querySelector(".cn").value.trim().toUpperCase(), m: +el.querySelector(".cm").value || 0 })).filter(c => c.n);
    if (!list.length) return alert("Keep at least one score column.");
    const t = +$("tt").value, old = list.reduce((a, c) => a + c.m, 0);
    if (t && old) list.forEach(c => c.m = Math.round(c.m * t / old * 100) / 100);
    fields.forEach(([k]) => school[k] = $("s_" + k).value.trim());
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
async function assign() {
  const people = check(await sb.from("profiles").select("*").eq("role", "teacher").eq("status", "approved")), has = check(await sb.from("ss_assignments").select("*").eq("class_id", cur.id));
  $("view").innerHTML = `<div class="card">${(cur.data.subjects || []).map(s => `<label>${esc(s)}<select data-s="${esc(s)}">${opts([["", "Not assigned"], ...people.map(p => [p.id, p.full_name || p.username || "Teacher"])], has.find(a => a.subject === s)?.teacher_id || "")}</select></label>`).join("")}<p>Only approved teachers are listed.</p></div>`;
  $("view").querySelectorAll("select").forEach(el => el.onchange = async () => {
    const key = { class_id: cur.id, subject: el.dataset.s };
    check(await (el.value ? sb.from("ss_assignments").upsert({ ...key, teacher_id: el.value }) : sb.from("ss_assignments").delete().match(key)));
  });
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
      <div class="ch"><h2 class="cn">${esc(school.name)}</h2><p class="ca">${esc(school.addr)}</p><img class="clogo" src="brand/logo.png" alt=""><div class="cband">MOCK CERTIFICATE EXAMINATION</div>
      <h3 class="ctitle">STATEMENT OF RESULT/ TESTIMONIAL</h3><p class="ccert">This is to Certify that</p><p class="cname">${esc(title(s.n))}</p>
      <p class="ctook">took the ${esc(exam)}<br>conducted by <b>${esc(title(school.name))}</b>.<br>For ${esc(school.term)} Term, ${esc(school.session)} Academic Session</p></div>
      <p class="cres">The result is as stated below:</p><table class="ct"><thead><tr><th>S/N</th><th>SUBJECTS</th><th>GRADE</th></tr></thead><tbody>${list}</tbody></table>
      <div class="cfoot"><div>${sig(cert.sig)}<b>${esc(cert.coord || "COORDINATOR")}</b></div><div><span class="cdate">${esc(cert.date)}</span><b>DATE</b></div></div></section>`;
    const avg = sum / n, rem = d.rem?.[s.n] || autoRemark(grade(avg), s.n);
    const det = (l, v) => `<div><span>${l}</span><b>${esc(v)}</b></div>`;
    const subs = (d.subjects || []).map(sub => ({ sub, mine: rows.filter(r => r.student === s.n && r.subject === sub) })).filter(x => x.mine.length);
    const got = x => d.comps.reduce((a, c) => a + +(x.mine.find(r => r.comp === c.k)?.value || 0), 0), sum2 = subs.reduce((a, x) => a + got(x), 0);
    const info = (l, v) => `<div><small>${l}</small><b>${esc(v)}</b></div>`;
    const classic = `<section class="classic"><div class="sh"><img src="brand/logo.png" alt=""><div><div class="sn1">${esc(school.name)}</div><div>${esc(school.addr)}</div></div></div>
      <div class="band"><b>${esc(school.ca)} CONTINUOUS ASSESSMENT REPORT</b><span>${esc(school.session)} Academic Session</span></div>
      <div class="info">${info("Student", s.n)}${info("Term", school.term)}${info("Class", cur.name)}${info("Gender", s.g)}${info("No in class", d.students.length)}</div>
      <table><tr><th>S/N</th><th class="s">Subjects</th>${d.comps.map(c => `<th>${esc(c.n)} (${esc(c.m)})</th>`).join("")}<th>Total (${total})</th><th>Per (100%)</th><th>Grade</th></tr>
      ${subs.map((x, i) => { const t = got(x), p = total ? t / total * 100 : 0; return `<tr><td>${i + 1}</td><td class="s">${esc(x.sub)}</td>${d.comps.map(c => `<td>${x.mine.find(r => r.comp === c.k)?.value ?? ""}</td>`).join("")}<td><b>${Math.round(t * 10) / 10}</b></td><td>${p.toFixed(1)}</td><td>${grade(p)}</td></tr>`; }).join("")}</table>
      <div class="sum">${info("Total obtained", `${Math.round(sum2 * 10) / 10} / ${total * subs.length}`)}${info("Overall percentage", avg.toFixed(1) + "%")}${info("Overall grade", grade(avg))}</div>
      <div class="sig"><label class="w">Remark<textarea data-rem="${esc(s.n)}" ${admin ? "" : "readonly"}>${esc(rem)}</textarea></label>
      <div><small>Class teacher</small><span>${esc(d.teacher)}</span>${sig(d.rsig)}</div><div><small>${esc(school.coordDesig || "Coordinator")}</small>${sig(school.coordSig)}</div></div></section>`;
    return classic + `<section class="sheet"><div class="hd"><img src="brand/logo.png" alt=""><h2>${esc(school.name)}</h2><p>${esc(school.addr)}</p><p>${esc(school.phone)}</p><p>${esc(school.email)}</p></div>
      <h3>Score Sheet</h3><p class="dt"><b>Date:</b> ${new Date().toLocaleDateString("en-GB").replace(/\//g, "-")}</p>
      <h4>Student Details</h4><div class="det">${det("Name:", s.n)}${det("Class:", cur.name)}${det("Session:", school.session)}${det("Term:", school.term)}${det("Assessment:", school.ca)}${det("Average:", avg.toFixed(1) + "% (" + grade(avg) + ")")}</div>
      <h4>Student Score Details</h4><div class="wrap"><table><thead><tr><th class="l" rowspan="2">SUBJECT</th><th colspan="${d.comps.length + 2}" class="grp">Scores</th><th colspan="4" class="grp">Performance</th></tr>
      <tr>${d.comps.map(c => `<th>${esc(c.n)}<br>${esc(c.m)}</th>`).join("")}<th>Total<br>${total}</th><th>Grade</th><th>Excellent</th><th>Good</th><th>Average</th><th>Poor</th></tr></thead><tbody>${list}</tbody></table></div>
      <h4>Remark</h4><textarea rows="2" aria-label="Remark" data-rem="${esc(s.n)}" ${admin ? "" : "readonly"}>${esc(rem)}</textarea>
      <div class="sg"><p><b>Class teacher:</b> ${esc(d.teacher)}<br>${sig(d.rsig)}</p><p><b>${esc(school.coordDesig || "Coordinator")}:</b><br>${sig(school.coordSig)}</p></div></section>`;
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

async function backup() {
  const get = async t => check(await sb.from(t).select("*").range(0, 999));
  const scores = [];
  for (let i = 0; ; i += 1000) { const p = check(await sb.from("ss_scores").select("*").order("class_id").order("period").order("student_id").order("subject").order("comp").range(i, i + 999)); scores.push(...p); if (p.length < 1000) break; }
  const blob = new Blob([JSON.stringify({ school, classes, students: await get("ss_students"), scores })], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "rexva-scoresheet-backup.json"; a.click();
  $("view").innerHTML = "<p>Backup downloaded.</p>";
}
const parent = async () => {
  const results = check(await sb.rpc("ss_parent_results"));
  app.innerHTML = `<div class="card no-print"><h2>Scoresheet results</h2>${results.length ? `<select id="pick" aria-label="Result">${opts(results.map((r, i) => [String(i), `${r.student}, ${r.class}, ${r.session}, ${r.term} term, ${r.ca}`]), "0")}</select>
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
    school = { ...r.school, session: r.session, term: r.term, ca: r.ca };
    cur = { name: r.class, data: { ...r.data, students: [{ n: r.student }] } };
    marks = async () => r.rows;
    reports(mock);
  };
  $("pick").onchange = () => open(false); $("slip").onclick = () => open(false); $("cert").onclick = () => open(true);
  open(false);
};
return async () => {
  if (me.role === "parent") return parent();
  await load(); show();
};
})();
