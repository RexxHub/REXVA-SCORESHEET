/* maintenance switch and AI helper (uses sb and me from index.html) */
(() => {
  const add = (tag, id, html = "") => { const el = document.createElement(tag); el.id = id; el.innerHTML = html; el.hidden = true; document.body.append(el); return el; };
  const who = () => { try { return me; } catch (e) { return null; } };
  const mBtn = add("button", "mBtn"), cover = add("div", "down", '<h1>Under maintenance</h1><p>Please check back shortly.</p><button type="button" class="btn" id="staff">Admin sign in</button>');
  const aiBtn = add("button", "aiBtn", "&#10024; AI helper"), box = add("div", "aiBox", '<b>AI helper</b><div id="aiLog" role="log">Ask how to do a task, or for help wording a remark. I cannot change records.</div><label><input type="checkbox" id="aiScreen"> Include this screen (names are removed where recognised)</label><textarea id="aiQ" rows="3" maxlength="1500" aria-label="Your question"></textarea><button type="button" class="btn primary" id="aiSend">Send</button>');
  let down = false, staff = false;
  const draw = () => {
    const u = who();
    cover.hidden = !down || u?.role === "admin" || (staff && !u);
    mBtn.hidden = u?.role !== "admin"; aiBtn.hidden = !u; if (!u) box.hidden = true;
    mBtn.textContent = down ? "Maintenance: ON" : "Maintenance: off"; mBtn.classList.toggle("on", down);
  };
  const check = async () => { const { data, error } = await sb.rpc("ss_is_down"); if (!error) down = !!data; draw(); };
  cover.querySelector("#staff").onclick = () => { staff = true; draw(); };
  mBtn.onclick = async () => {
    if (!confirm(down ? "Bring the site back online for everyone?" : "Put the site into maintenance mode? Only admins will be able to use it.")) return;
    const { error } = await sb.rpc("ss_set_maintenance", { turn_on: !down });
    if (error) alert(error.message); else check();
  };
  const screen = () => {
    const src = document.getElementById("app"); if (!src) return "";
    const names = new Set();
    src.querySelectorAll("[data-n],[data-rem]").forEach(e => names.add(e.dataset.n || e.dataset.rem));
    src.querySelectorAll("table").forEach(t => { if (/student|name/i.test(t.rows[0]?.cells[0]?.textContent)) [...t.rows].slice(1).forEach(r => names.add(r.cells[0].textContent.trim())); if (/name/i.test(t.rows[0]?.cells[1]?.textContent)) [...t.rows].slice(1).forEach(r => names.add(r.cells[1]?.textContent.trim())); });
    const copy = src.cloneNode(true); copy.querySelectorAll("select,textarea,input,script,.hd,.info,.det,.sg,.sig").forEach(e => e.remove());
    let text = copy.textContent.replace(/\s+/g, " ").replace(/RXS[A-Z0-9]+/g, "[ID]").replace(/\S+@\S+/g, "[email]");
    [...names].filter(Boolean).sort((a, b) => b.length - a.length).forEach((n, i) => { text = text.split(n).join(`Student ${i + 1}`); });
    return text.slice(0, 5000);
  };
  aiBtn.onclick = () => { box.hidden = !box.hidden; };
  box.querySelector("#aiSend").onclick = async e => {
    const q = box.querySelector("#aiQ"), log = box.querySelector("#aiLog"), question = q.value.trim(); if (!question) return;
    e.target.disabled = true; log.textContent += `\n\nYou: ${question}`; q.value = "";
    const { data, error } = await sb.functions.invoke("ai-helper", { body: { question, screen: box.querySelector("#aiScreen").checked ? screen() : "" } });
    log.textContent += `\n\nHelper: ${error || !data?.answer ? "Not available. Check that the ai-helper function is set up." : data.answer}`;
    log.scrollTop = log.scrollHeight; e.target.disabled = false;
  };
  check(); setInterval(check, 30000); setInterval(draw, 1500);
})();
