// Chek: ekranda ko‘rsatiladi, chop etiladi yoki JPG bo‘lib yuklanadi.
import { demo, saveFile } from "./api.js";
import { $, html, draw, sheet, seg, onSeg, num, som, time, toast, showError } from "./ui.js";

const KEY = "furabop-paper";
let width = "80";
try { width = localStorage.getItem(KEY) || "80"; } catch {}

// Chek mazmuni bitta joyda: ekran, qog‘oz va JPG shundan chiziladi.
// ["title"|"center"|"text", matn], ["pair"|"total", chap, o‘ng], ["line"]
function rows(s, shop) {
  const r = [["title", "FURABOP"]];
  if (shop.address) r.push(["center", shop.address]);
  if (shop.phone) r.push(["center", shop.phone]);
  r.push(["line"], ["pair", `Chek №${s.id}`, time(s.created_at, true)], ["pair", "Sotuvchi", s.seller]);
  if (s.customer) r.push(["pair", "Mijoz", s.customer]);
  r.push(["line"]);
  for (const i of s.items) {
    r.push(["text", i.name], ["pair", `${num(i.qty)} × ${num(i.price)}`, num(i.qty * i.price)]);
    if (i.returned) r.push(["pair", `Qaytgan: ${num(i.returned)} ta`, "−" + num(i.returned * i.price)]);
  }
  r.push(["line"], ["total", "Jami", som(s.total)], ["pair", `To‘landi (${s.method === "cash" ? "naqd" : "karta"})`, som(s.paid)]);
  if (s.paid < s.total) r.push(["pair", "Qarzga", som(s.total - s.paid)], ["pair", "Qaytarish sanasi", s.due_date.split("-").reverse().join(".")]);
  if (shop.note) r.push(["line"], ["center", shop.note]);
  return r;
}

const paper = (list) => html`<div class="paper ${width === "58" ? "w58" : ""}">${list.map(([k, a, b]) =>
  k === "line" ? html`<hr>` : k === "title" ? html`<h4 class="c">${a}</h4>` : k === "center" ? html`<p class="c">${a}</p>` : k === "text" ? html`<p>${a}</p>`
    : html`<div class="${k === "total" ? "t" : ""}"><span>${a}</span><span>${b}</span></div>`)}</div>`;

// 80 mm qog‘oz 576 nuqta, 58 mm 384 nuqta. Telefonda tiniq bo‘lishi uchun ikki barobar.
async function jpg(list) {
  await Promise.all([document.fonts.load("600 20px Unbounded"), document.fonts.load("400 20px Onest"), document.fonts.load("700 20px Onest")]).catch(() => {});
  const W = (width === "58" ? 384 : 576) * 2, pad = W * 0.05, size = width === "58" ? 40 : 46;
  const c = document.createElement("canvas"), g = c.getContext("2d");
  const FONT = { title: `600 ${size * 1.5}px Unbounded, sans-serif`, total: `700 ${size * 1.25}px Onest, sans-serif` };
  const font = (k) => FONT[k] ?? `400 ${size}px Onest, sans-serif`;
  const wrap = (text, max) => {
    const out = [""];
    for (let w of String(text).split(" ")) {
      const last = out.at(-1), next = last ? last + " " + w : w;
      if (g.measureText(next).width <= max) { out[out.length - 1] = next; continue; }
      if (last) out.push("");
      while (g.measureText(w).width > max) { let n = w.length; while (n > 1 && g.measureText(w.slice(0, n)).width > max) n--; out[out.length - 1] = w.slice(0, n); out.push(""); w = w.slice(n); }
      out[out.length - 1] = w;
    }
    return out;
  };
  const paint = (real) => {
    let y = pad;
    const put = (t, x, align) => { if (real) { g.textAlign = align; g.fillText(t, x, y); } };
    for (const [k, a, b] of list) {
      if (k === "line") {
        y += size * 0.35;
        if (real) { g.setLineDash([12, 10]); g.lineWidth = 3; g.beginPath(); g.moveTo(pad, y); g.lineTo(W - pad, y); g.stroke(); }
        y += size * 0.45;
        continue;
      }
      g.font = font(k); g.textBaseline = "top";
      const step = size * (k === "title" ? 2 : k === "total" ? 1.65 : 1.4), full = W - pad * 2;
      if (k === "pair" || k === "total") {
        const right = wrap(b, full * 0.62), rw = Math.max(...right.map((t) => g.measureText(t).width)), left = wrap(a, full - rw - size * 0.5);
        for (let i = 0; i < Math.max(left.length, right.length); i++) { if (left[i]) put(left[i], pad, "left"); if (right[i]) put(right[i], W - pad, "right"); y += step; }
      } else for (const t of wrap(a, full)) { put(t, k === "text" ? pad : W / 2, k === "text" ? "left" : "center"); y += step; }
    }
    return Math.ceil(y + pad);
  };
  const H = paint(false);
  c.width = W; c.height = H;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.fillStyle = g.strokeStyle = "#000";
  paint(true);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Rasm tayyorlanmadi. Qayta urinib ko‘ring."))), "image/jpeg", 0.92));
}

export function receipt(s, shop) {
  const list = rows(s, shop), name = `chek-${s.id}.jpg`;
  const d = sheet(`Chek №${s.id}`, html`<div class="preview"></div>${seg("paper", width, [["80", "80 mm qog‘oz"], ["58", "58 mm qog‘oz"]])}
    <div class="foot"><button type="button" class="btn" id="print-it">Chop etish</button><button type="button" class="btn alt" id="jpg">JPG yuklab olish</button><button type="button" class="btn alt" id="share" hidden>Ulashish</button></div>`);
  const form = $("form", d);
  // Tayyor rasm oldindan turadi: iPhone ulashish oynasini faqat bosish paytida ochadi
  let file = null, wait;
  const show = () => {
    draw($(".preview", d), paper(list));
    file = null;
    const w = width;
    wait = jpg(list).then((b) => { if (w !== width) return; file = new File([b], name, { type: "image/jpeg" }); $("#share", d).hidden = !!demo || !navigator.canShare?.({ files: [file] }); });
    wait.catch(() => {});
  };
  const save = async (text) => {
    showError(form);
    try { while (!file) await wait; await saveFile(name, file); toast(text); } catch (e) { showError(form, e.message); }
  };
  $("#jpg", d).onclick = () => save("Chek JPG bo‘lib yuklandi");
  $("#share", d).onclick = async () => { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== "AbortError") showError(form, "Ulashib bo‘lmadi. “JPG yuklab olish”ni bosing."); } };
  $("#print-it", d).onclick = () => {
    showError(form);
    const instead = () => save("Bu yerda chop etib bo‘lmadi, chek JPG bo‘lib yuklandi");
    if (demo || typeof window.print !== "function") return instead();
    // Ba’zi ilovalar ichidagi brauzer print() ni indamay o‘tkazib yuboradi: oyna ochilmasa, JPG yuklanadi
    let opened = false;
    const on = () => (opened = true);
    addEventListener("beforeprint", on, { once: true });
    draw($("#print"), paper(list));
    try { window.print(); } catch {}
    setTimeout(() => { removeEventListener("beforeprint", on); if (!opened) instead(); }, 1500);
  };
  onSeg(d, "paper", (v) => { width = v; try { localStorage.setItem(KEY, v); } catch {} show(); });
  show();
}
