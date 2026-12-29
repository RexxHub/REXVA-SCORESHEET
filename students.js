/* Scoresheet students and Login IDs (admin). Uses sb, app and esc from index.html. */
const newLoginId = () => "RXS" + Array.from(crypto.getRandomValues(new Uint8Array(10)), b => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("");

async function studentsView(find = "") {
  const all = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from("ss_students").select("*").order("class_name").order("name").order("id").range(i, i + 999);
    if (error) throw error;
    all.push(...data); if (data.length < 1000) break;
  }
  const list = all.filter(s => `${s.name} ${s.class_name} ${s.login_id}`.toLowerCase().includes(find.toLowerCase()));
  app.innerHTML = `<div class="card no-print"><h2>Add students</h2><form id="add">
      <label>One per line: Name, M or F, Class, Login ID (leave the ID out to issue a new one)<textarea name="lines" rows="5" placeholder="Ada Obi, F, YEAR 9"></textarea></label>
      <label>Or choose a CSV file<input type="file" accept=".csv,.txt" id="csv"></label><button class="btn primary">Add</button></form></div>
    <div class="card no-print"><h2>Students (${list.length})</h2><input id="find" placeholder="Search name, class or ID, then press Enter" value="${esc(find)}">
      <p><button class="btn" id="all">Select all</button> <button class="btn" id="slips">Print ID slips</button> <button class="btn" id="re">Issue new ID</button> <button class="btn" id="del">Delete</button></p>
      <div class="tablewrap"><table><tr><th></th><th>Name</th><th>Sex</th><th>Class</th><th>Login ID</th><th></th></tr>${list.map(s => `<tr><td><input type="checkbox" value="${s.id}" aria-label="Select ${esc(s.name)}"></td><td>${esc(s.name)}${s.active ? "" : " (disabled)"}</td><td>${s.sex}</td><td>${esc(s.class_name)}</td><td>${esc(s.login_id)}</td>
      <td><button class="btn" data-edit="${s.id}">Edit</button> <button class="btn" data-toggle="${s.id}">${s.active ? "Disable" : "Enable"}</button></td></tr>`).join("")}</table></div></div><div id="print"></div>`;
  const redo = () => studentsView(find).catch(e => alert(e.message));
  const picked = () => { const ids = [...app.querySelectorAll("input[type=checkbox]:checked")].map(c => +c.value); if (!ids.length) alert("Select at least one student."); return list.filter(s => ids.includes(s.id)); };
  const byId = id => list.find(s => s.id === +id);
  const done = ({ error }) => { if (error) alert(error.message); redo(); };
  document.getElementById("find").onchange = e => studentsView(e.target.value);
  document.getElementById("csv").onchange = async e => { document.querySelector("[name=lines]").value = await e.target.files[0].text(); };
  document.getElementById("add").onsubmit = async e => {
    e.preventDefault();
    const rows = [], bad = [];
    for (const line of e.target.lines.value.split(/\r?\n/).filter(x => x.trim())) {
      const [name, sex = "", cls = "", id = ""] = line.split(",").map(x => x.trim().replace(/^"|"$/g, ""));
      if (/^name$/i.test(name)) continue;
      if (!name || !/^[mf]/i.test(sex) || !cls) bad.push(line);
      else rows.push({ name: name.toUpperCase(), sex: sex[0].toUpperCase(), class_name: cls.toUpperCase(), login_id: id || newLoginId() });
    }
    if (bad.length) return alert("Please correct these lines. Nothing was added:\n" + bad.slice(0, 8).join("\n"));
    if (rows.length) done(await sb.from("ss_students").insert(rows));
  };
  document.getElementById("all").onclick = () => app.querySelectorAll("input[type=checkbox]").forEach(c => c.checked = true);
  document.getElementById("slips").onclick = () => {
    const sel = picked(); if (!sel.length) return;
    document.getElementById("print").innerHTML = sel.map(s => `<div class="card" style="break-inside:avoid"><b>REXVA SCORESHEET</b><p>${esc(s.name)}, ${esc(s.class_name)}</p><p>Login ID: <b>${esc(s.login_id)}</b></p></div>`).join("");
    window.print();
  };
  document.getElementById("re").onclick = async () => {
    const sel = picked(); if (!sel.length || !confirm(`Issue a new Login ID to ${sel.length} student(s)? The old ID stops working in the scoresheet.`)) return;
    for (const s of sel) { const { error } = await sb.rpc("ss_reissue", { sid: s.id, new_id: newLoginId() }); if (error) { alert(error.message); break; } }
    redo();
  };
  document.getElementById("del").onclick = async () => {
    const sel = picked(); if (sel.length && confirm(`Delete ${sel.length} student(s)?`)) done(await sb.from("ss_students").delete().in("id", sel.map(s => s.id)));
  };
  app.querySelectorAll("[data-toggle]").forEach(b => b.onclick = async () => { const s = byId(b.dataset.toggle); done(await sb.from("ss_students").update({ active: !s.active }).eq("id", s.id)); });
  app.querySelectorAll("[data-edit]").forEach(b => b.onclick = async () => {
    const s = byId(b.dataset.edit), name = prompt("Name", s.name); if (!name) return;
    const class_name = prompt("Class", s.class_name); if (!class_name) return;
    done(await sb.from("ss_students").update({ name: name.trim().toUpperCase(), class_name: class_name.trim().toUpperCase() }).eq("id", s.id));
  });
}
