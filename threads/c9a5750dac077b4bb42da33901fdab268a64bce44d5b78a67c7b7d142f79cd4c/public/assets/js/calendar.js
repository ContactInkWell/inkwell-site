/* Calendar: countdown to lights out + live "next round" marker. */

(function () {
  "use strict";

  const el = document.querySelector("[data-countdown]");
  if (el) {
    const target = new Date(el.dataset.countdown).getTime();
    const d = el.querySelector("[data-d]");
    const h = el.querySelector("[data-h]");
    const m = el.querySelector("[data-m]");
    const s = el.querySelector("[data-s]");

    const pad = (n) => String(Math.max(0, n)).padStart(2, "0");

    function tick() {
      const diff = target - Date.now();
      if (diff <= 0) {
        d.textContent = "00";
        h.textContent = "00";
        m.textContent = "00";
        s.textContent = "00";
        return;
      }
      const sec = Math.floor(diff / 1000);
      d.textContent = pad(Math.floor(sec / 86400));
      h.textContent = pad(Math.floor((sec % 86400) / 3600));
      m.textContent = pad(Math.floor((sec % 3600) / 60));
      s.textContent = pad(sec % 60);
    }
    tick();
    setInterval(tick, 1000);
  }

  /* mark the next round from the published schedule */
  const rows = Array.from(document.querySelectorAll(".cal-row[data-utc]"));
  if (rows.length) {
    const now = Date.now();
    let nextRow = rows.find((r) => new Date(r.dataset.utc).getTime() > now);
    rows.forEach((r) => r.classList.remove("is-next"));
    if (!nextRow) nextRow = rows[rows.length - 1];
    nextRow.classList.add("is-next");
    const flag = nextRow.querySelector(".cflag");
    if (flag) flag.textContent = "Next";
  }
})();
