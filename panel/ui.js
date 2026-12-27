// Umumiy yordamchilar: xavfsiz HTML, pul, sana, oyna, xabar.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (v) => (v == null || v === false ? "" : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join("") : esc(v));
// Qiymatlar o‘zi himoyalanadi, faqat html`` natijasi HTML bo‘lib qoladi
export const html = (t, ...v) => new Raw(t.reduce((a, s, i) => a + put(v[i - 1]) + s));
export const draw = (el, h) => { el.innerHTML = put(h); return el; };

const PATHS = {
  home: "M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6",
  cart: "M3 4h2l2.6 11.5h10.8L21 7.5H6M9 20h.01M17 20h.01",
  box: "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.5 2.9-6 6.5-6s6.5 2.5 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.200.8 3.5 2.8 3.5 5.5",
  truck: "M2.5 6h11v10h-11zM13.5 10h4l4 3.5V16h-8M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  note: "M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 8.5h7M8.5 12h5",
  back: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  gear: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  scan: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8v8M12 8v8M16 8v8",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  x: "M6 6l12 12M18 6 6 18",
};
export const icon = (n) => html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`;

export const num = (n) => String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, "\u00a0").replace(/^/, n < 0 ? "−" : "");
export const som = (n) => num(n) + "\u00a0so‘m";
export const digits = (s) => Number(String(s).replace(/\D/g, "").slice(0, 12) || 0);

const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const TZ = 5 * 3600e3;
export const today = () => new Date(Date.now() + TZ).toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(Date.parse(d) + n * 86400e3).toISOString().slice(0, 10);
export const day = (s) => { const [y, m, d] = s.split("-"); return `${+d}-${MONTHS[m - 1]}${y === today().slice(0, 4) ? "" : " " + y}`; };
export const time = (ms, full) => { const s = new Date(ms + TZ).toISOString(); const d = s.slice(0, 10); if (full) return d.split("-").reverse().join(".") + " " + s.slice(11, 16); return (d === today() ? "Bugun" : day(d)) + " " + s.slice(11, 16); };
export function due(d, now = "Bugun berishi kerak") {
  const n = Math.round((Date.parse(d) - Date.parse(today())) / 86400e3);
  if (n < 0) return html`<span class="tag bad">${-n} kun o‘tdi</span>`;
  if (n === 0) return html`<span class="tag warn">${now}</span>`;
  return html`<span class="tag">${day(d)} gacha</span>`;
}
// Qidiruvda o‘, o', oʻ bir xil hisoblanadi
export const norm = (s) => s.toLowerCase().replace(/[‘’ʻʼ'`´]/g, "");
export const newKey = () => { const b = crypto.getRandomValues(new Uint8Array(16)); return [...b].map((x) => x.toString(16).padStart(2, "0")).join(""); };

let timer;
export function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  // Ochiq oynaning ham ustida ko‘rinsin
  t.hidePopover?.(); t.showPopover?.();
  t.classList.add("on");
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove("on"), 3200);
}

// name="..." data-money maydonlarni yozish paytida 1 000 000 ko‘rinishiga keltiradi
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.matches?.("[data-money]")) return;
  const right = el.value.length - el.selectionStart;
  el.value = el.value.replace(/\D/g, "") === "" ? "" : num(digits(el.value));
  const p = Math.max(0, el.value.length - right);
  el.setSelectionRange(p, p);
}, true);
export const money = (name, label, value = "", extra = "") =>
  html`<label class="f"><span>${label}</span><input name="${name}" data-money inputmode="numeric" autocomplete="off" value="${value === "" ? "" : num(value)}" placeholder="0">${extra}</label>`;
export const field = (name, label, value = "", attrs = "") =>
  html`<label class="f"><span>${label}</span><input name="${name}" value="${value}" autocomplete="off" ${new Raw(attrs)}></label>`;
export const seg = (name, value, options) =>
  html`<div class="seg" role="group" data-seg="${name}">${options.map(([v, t]) => html`<button type="button" data-v="${v}" aria-pressed="${v === value}">${t}</button>`)}</div>`;
export const dateField = (value = "", label = "Qachon qaytaradi") => html`<div class="f"><label><span class="mute small">${label}</span><input type="date" name="due_date" value="${value}"></label>
  <div class="chips">${[[7, "1 hafta"], [14, "2 hafta"], [30, "1 oy"]].map(([n, t]) => html`<button type="button" data-days="${n}">${t}</button>`)}</div></div>`;
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-days]");
  if (!b) return;
  const i = $("[name=due_date]", b.closest(".f"));
  i.value = addDays(today(), +b.dataset.days);
  i.dispatchEvent(new Event("change", { bubbles: true }));
});
export function onSeg(el, name, fn) {
  $(`[data-seg=${name}]`, el)?.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$("button", b.parentNode).forEach((x) => x.setAttribute("aria-pressed", x === b));
    fn?.(b.dataset.v);
  });
}
export const segValue = (el, name) => $(`[data-seg=${name}] [aria-pressed=true]`, el)?.dataset.v;

export function showError(form, text) {
  $(".err", form)?.remove();
  if (!text) return;
  const p = document.createElement("p");
  p.className = "err"; p.setAttribute("role", "alert"); p.textContent = text;
  const foot = $(".foot", form);
  foot ? foot.before(p) : form.append(p);
  p.scrollIntoView({ block: "nearest" });
}
// Tugma bosilganda: qayta bosishni to‘xtatadi, xatoni ko‘rsatadi
export async function busy(form, fn) {
  const b = $$("button[type=submit]", form);
  if (b.some((x) => x.disabled)) return;
  b.forEach((x) => (x.disabled = true));
  showError(form);
  try { await fn(); } catch (e) { if (!e.shown) showError(form, e.message); } finally { b.forEach((x) => (x.disabled = false)); }
}
export function sheet(title, body, { submit, action, risk } = {}) {
  const d = document.createElement("dialog");
  d.setAttribute("aria-label", title);
  draw(d, html`<form novalidate><div class="dh"><h2>${title}</h2><button type="button" class="icon" data-close aria-label="Yopish">${icon("x")}</button></div>
    <div class="sheet-body">${body}</div>${submit && html`<div class="foot"><button class="btn ${risk ? "risk" : ""}" type="submit">${action}</button></div>`}</form>`);
  document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) d.close(); });
  const form = $("form", d);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (submit) busy(form, async () => { if ((await submit(form)) !== false) d.close(); });
  });
  d.showModal();
  return d;
}
