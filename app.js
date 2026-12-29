// Mobile layout, unsaved-mark protection and clearer messages
(() => {
  const root = document.documentElement, body = document.body;
  root.classList.add("app");
  try { root.dataset.theme = localStorage.getItem("rx_theme") || "light"; } catch (e) {}
  const make = (tag, id, html = "") => { const el = document.createElement(tag); el.id = id; el.innerHTML = html; body.append(el); return el; };
  const bar = make("div", "appbar", '<button type="button" id="menu" aria-label="Menu">&#9776;</button><b>REXVA SCORESHEET</b><button type="button" id="mode" aria-label="Light or dark">&#9680;</button>');
  const scrim = make("div", "scrim"), toast = make("div", "toast");
  toast.setAttribute("role", "status");
  let timer, dirty = false;
  window.alert = msg => {
    if (msg === "Marks saved") dirty = false;
    toast.textContent = msg; clearTimeout(timer); timer = setTimeout(() => toast.textContent = "", 6000);
  };
  bar.querySelector("#menu").onclick = () => body.classList.toggle("drawer");
  scrim.onclick = () => body.classList.remove("drawer");
  addEventListener("hashchange", () => body.classList.remove("drawer"));
  bar.querySelector("#mode").onclick = () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("rx_theme", root.dataset.theme); } catch (e) {}
  };
  addEventListener("offline", () => alert("You are offline. Do not close the page; save again when the connection returns."));
  addEventListener("online", () => alert("Back online."));
  addEventListener("unhandledrejection", e => alert("Something went wrong: " + (e.reason?.message || "please try again")));
  addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });
  const leave = () => !dirty || (confirm("You have unsaved marks. Leave without saving?") && !(dirty = false));
  document.addEventListener("input", e => { if (e.target.matches("#view td input")) dirty = true; });
  document.addEventListener("focusin", e => { if (e.target.matches("#cls,#sub")) e.target.dataset.was = e.target.value; });
  document.addEventListener("change", e => {
    if (e.target.matches("#cls,#sub") && !leave()) { e.stopImmediatePropagation(); e.target.value = e.target.dataset.was; }
  }, true);
  document.addEventListener("click", e => {
    if (e.target.closest("[data-t],.topbar a") && !leave()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  document.addEventListener("submit", e => {
    const b = e.target.querySelector("button.primary");
    if (b) setTimeout(() => { b.disabled = true; setTimeout(() => b.disabled = false, 2500); });
  }, true);
})();
