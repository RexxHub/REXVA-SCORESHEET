/* maintenance switch (uses sb and me from index.html) */
(() => {
  const add = (tag, id, html = "") => { const el = document.createElement(tag); el.id = id; el.innerHTML = html; el.hidden = true; document.body.append(el); return el; };
  const who = () => { try { return me; } catch (e) { return null; } };
  const mBtn = add("button", "mBtn"), cover = add("div", "down", '<h1>Under maintenance</h1><p>Please check back shortly.</p><button type="button" class="btn" id="staff">Admin sign in</button>');
  let down = false, staff = false;
  const draw = () => {
    const u = who();
    cover.hidden = !down || u?.role === "admin" || (staff && !u);
    mBtn.hidden = u?.role !== "admin";
    mBtn.textContent = down ? "Maintenance: ON" : "Maintenance: off"; mBtn.classList.toggle("on", down);
  };
  const check = async () => { const { data, error } = await sb.rpc("ss_is_down"); if (!error) down = !!data; draw(); };
  cover.querySelector("#staff").onclick = () => { staff = true; draw(); };
  mBtn.onclick = async () => {
    if (!confirm(down ? "Bring the site back online for everyone?" : "Put the site into maintenance mode? Only admins will be able to use it.")) return;
    const { error } = await sb.rpc("ss_set_maintenance", { turn_on: !down });
    if (error) alert(error.message); else check();
  };
  check(); setInterval(check, 30000); setInterval(draw, 1500);
})();
