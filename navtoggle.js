// top-left menu button: full menu, or icons only with names on hover
(() => {
  const b = document.createElement("button");
  b.type = "button"; b.id = "navToggle"; b.innerHTML = "&#9776;"; b.title = "Collapse or expand the menu"; b.setAttribute("aria-label", b.title);
  const set = on => { document.body.classList.toggle("nav-mini", on); b.setAttribute("aria-expanded", String(!on)); try { localStorage.setItem("rx_nav_mini", on ? "1" : "0"); } catch (e) {} };
  let on = false; try { on = localStorage.getItem("rx_nav_mini") === "1"; } catch (e) {}
  document.body.append(b); set(on);
  b.onclick = () => set(!document.body.classList.contains("nav-mini"));
  const nav = document.getElementById("nav");
  const name = () => nav?.querySelectorAll("a").forEach(a => { a.title = a.textContent.trim(); });
  if (nav) new MutationObserver(name).observe(nav, { childList: true });
  name();
})();
