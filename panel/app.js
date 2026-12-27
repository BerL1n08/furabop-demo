import { api, download, demo, photoUrl, loadPhotoUrl } from "./api.js";
import { $, $$, html, draw, icon, num, som, digits, today, day, time, due, norm, newKey, toast, money, field, seg, onSeg, segValue, dateField, busy, sheet, showError } from "./ui.js";

import { cameraScan, keyboardScan } from "./scan.js";
import { receipt } from "./receipt.js";
import { shrink, liveCamera } from "./photo.js";

const root = $("#root");
let me = null;
let cart = new Map(); // tovar id -> { qty, price }
let lastSale = null; // sotgandan keyin chek chiqarish uchun
const isOwner = () => me.role === "owner";
const PAY = [["cash", "Naqd"], ["card", "Karta"]];
const PAY_OUT = [...PAY, ["transfer", "Pul ko‘chirish"]];
const payName = (m) => PAY_OUT.find((x) => x[0] === m)[1];
const matches = (q, ...fields) => norm(q).split(/\s+/).every((w) => fields.some((f) => norm(f ?? "").includes(w)));
const phoneMatch = (q, p) => { const d = q.replace(/\D/g, ""); return d.length > 2 && p.replace(/\D/g, "").includes(d); };
const by = (rows, id) => rows.find((x) => x.id === +id);

/* ================= kirish ================= */
function loginPage(message) {
  me = null; cart = new Map();
  $$("dialog").forEach((d) => d.close());
  leave?.(); leave = null; lastSale = null;
  draw(root, html`<div class="login"><div class="mark"><img src="logo.svg" alt="Furabop"></div><div class="side"><form>
    <h1>Panelga kirish</h1>
    ${message && html`<p class="note">${message}</p>`}
    ${field("login", "Login", "", 'autocapitalize="none" autocomplete="username" required')}
    ${field("password", "Parol", "", 'type="password" autocomplete="current-password" required')}
    <div class="foot"><button class="btn wide" type="submit">Kirish</button></div>
    ${demo && html`<div class="demo"><p class="small mute">Bu ko‘rish uchun namuna, ma’lumotlar o‘ylab topilgan. Parolsiz kiring:</p>
      ${demo.accounts.map((a) => html`<button class="btn alt" type="button" data-demo="${a.login}">${a.label}</button>`)}</div>`}
  </form></div></div>`);
  const f = $("form", root);
  const enter = (login, password) => busy(f, async () => { me = await api("login", { login, password }); location.hash = "#bosh"; shell(); });
  f.addEventListener("submit", (e) => { e.preventDefault(); enter(f.login.value, f.password.value); });
  $$("[data-demo]", f).forEach((b) => (b.onclick = () => enter(b.dataset.demo, demo.password)));
}

/* ================= karkas ================= */
const NAV = [["bosh", "Bosh sahifa", "home", "Bosh"], ["sotish", "Sotish", "cart", "Sotish"], ["tovarlar", "Tovarlar", "box", "Tovar"], ["ombor", "Ombor", "truck", "Ombor"], ["qarzdorlar", "Qarzdorlar", "people", "Qarzdor"], ["vozvrat", "Vozvrat", "back", "Vozvrat"]];
const VIEWS = { ombor: warehouseView, yuk: loadView, beruvchi: supplierView, bosh: homeView, sotish: sellView, tovarlar: goodsView, qarzdorlar: debtorsView, vozvrat: returnsView, zametka: notesView, sozlamalar: settingsView, mijoz: customerView };

function shell() {
  const link = ([h, t, i], label) => html`<a href="#${h}" data-nav="${h}">${icon(i)}<span>${label}</span></a>`;
  draw(root, html`<div class="shell">
    <header class="top"><a href="#bosh" aria-label="Bosh sahifa"><img src="logo.svg" alt="Furabop"></a><span class="acts"><a class="icon" href="#zametka" aria-label="Zametka">${icon("note")}</a><button class="icon" data-mode></button><a class="icon" href="#sozlamalar" aria-label="Sozlamalar">${icon("gear")}</a></span></header>
    <nav class="rail" aria-label="Bo‘limlar"><img src="logo.svg" alt="Furabop">${NAV.map((n) => link(n, n[1]))}${link(["zametka", "", "note"], "Zametka")}${link(["sozlamalar", "", "gear"], "Sozlamalar")}<button class="mode" data-mode="text"></button>
      <div class="who"><b>${me.name}</b>${isOwner() ? "Do‘kon egasi" : "Sotuvchi"}<br><button class="link" data-logout>Chiqish</button></div></nav>
    <main id="main" tabindex="-1"></main>
    <nav class="tabs" aria-label="Bo‘limlar">${NAV.map((n) => link(n, n[3]))}</nav></div>`);
  $("[data-logout]", root).onclick = logout;
  $$("[data-mode]", root).forEach((b) => (b.onclick = () => theme.set(theme.night ? "day" : "night")));
  paintMode();
  route();
}
function paintMode() {
  const t = theme.night ? "Kunduzgi rejim" : "Tungi rejim";
  $$("[data-mode]", root).forEach((b) => { draw(b, html`${icon(theme.night ? "sun" : "moon")}${b.dataset.mode && html`<span>${t}</span>`}`); b.setAttribute("aria-label", t); });
  $$("[data-seg=theme] button", root).forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === theme.mode));
}
addEventListener("themechange", paintMode);
async function logout() { try { await api("logout"); } catch {} loginPage(); }

let turn = 0;
let leave = null; // sahifadan chiqishda skanerni o‘chirish
async function route(keep = false) {
  if (!me) return;
  const [name, arg] = (location.hash.slice(1) || "bosh").split("-");
  const view = VIEWS[name] ? name : "bosh";
  const tab = { mijoz: "qarzdorlar", yuk: "ombor", beruvchi: "ombor" }[view] ?? view;
  $$("[data-nav]").forEach((a) => (a.dataset.nav === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const my = ++turn;
  // Har sahifa o‘z bo‘lagida chiziladi, kech kelgan javob yangi sahifani buzmaydi
  const el = document.createElement("div");
  try {
    await VIEWS[view](el, arg);
  } catch (e) {
    if (my !== turn) return;
    if (e.login) return loginPage("Vaqt tugadi yoki parol almashgan. Qaytadan kiring.");
    draw(el, html`<div class="empty"><p>${e.message}</p><button class="btn" id="again">Qayta urinish</button></div>`);
    $("#again", el).onclick = () => route();
  }
  if (my !== turn) return;
  leave?.(); leave = el.leave ?? null;
  const main = $("#main"), y = scrollY;
  main.replaceChildren(el);
  scrollTo(0, keep ? y : 0);
}
const refresh = () => route(true);
addEventListener("hashchange", () => route());
// Boshqa telefonda sotilgan bo‘lsa, qaytib ochilganda yangilanadi
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && me && !$("dialog") && !$(".cart form") && !$(".write textarea")?.value) refresh();
});

/* ================= bosh sahifa ================= */
let period = 1;
async function homeView(el) {
  const d = await api("dashboard", { days: period });
  const word = { 1: "Bugungi savdo", 7: "7 kunlik savdo", 30: "30 kunlik savdo" }[d.days];
  const max = Math.max(1, ...d.chart.map((x) => x.total));
  draw(el, html`
  <section class="hero"><div>
      ${seg("days", d.days, [[1, "Bugun"], [7, "7 kun"], [30, "30 kun"]])}
      <h1 class="label" style="font:550 16px Onest">${isOwner() ? word : word + " (sizniki)"}</h1>
      <p class="big">${num(d.sales)} <small>so‘m</small></p>
      <dl class="facts">
        ${isOwner() && html`<div><dt>Foyda</dt><dd>${som(d.profit)}</dd></div>`}
        <div><dt>Naqd tushum</dt><dd>${som(d.cash)}</dd></div>
        <div><dt>Karta orqali</dt><dd>${som(d.card)}</dd></div>
        <div><dt>Sotuvlar soni</dt><dd>${num(d.sales_count)}</dd></div>
        ${d.returns > 0 && html`<div><dt>Qaytgan tovar</dt><dd>${som(d.returns)}</dd></div>`}
      </dl></div>
    <div class="chart"><div class="cap"><span>Oxirgi 14 kun savdosi</span><span id="tip"></span></div>
      <div class="bars">${d.chart.map((x) => html`<button type="button" data-tip="${day(x.day)}: ${som(x.total)}" aria-label="${day(x.day)}: ${som(x.total)}"><i style="height:${Math.max(x.total > 0 ? 2 : 0, (x.total / max) * 100)}%"></i></button>`)}</div>
      <div class="days"><span>${day(d.chart[0].day)}</span><span>bugun</span></div></div>
  </section>
  <div class="cols">
    <section><div class="bar"><h2>Qarzini berishi kerak</h2><a href="#qarzdorlar">Jami ${som(d.debt.total)}</a></div>
      ${d.overdue.length ? html`<ul class="list">${d.overdue.map((c) => html`<li><a class="row" href="#mijoz-${c.id}"><span><b>${c.name}</b><br><span class="sub">${c.phone}</span></span><span class="r"><span class="sum">${som(c.debt)}</span><br>${due(c.due_date)}</span></a></li>`)}</ul>`
        : html`<p class="mute">Bugun muddati kelgan qarz yo‘q. Jami ${num(d.debt.n)} mijozda qarz bor.</p>`}</section>
    <section><div class="bar"><h2>Tugayotgan tovarlar</h2><a href="#tovarlar">Hamma tovarlar</a></div>
      ${d.low.length ? html`<ul class="list">${d.low.map((p) => html`<li class="row"><b>${p.name}</b>${stockTag(p)}</li>`)}</ul>` : html`<p class="mute">Hamma tovar yetarli.</p>`}</section>
    ${isOwner() && html`<section><div class="bar"><h2>Kim qancha sotdi</h2></div>
      ${d.sellers.length ? html`<ul class="list">${d.sellers.map((s) => html`<li class="row"><span><b>${s.name}</b><br><span class="sub">${num(s.n)} ta sotuv</span></span><span class="sum">${som(s.total)}</span></li>`)}</ul>` : html`<p class="mute">Bu davrda sotuv bo‘lmagan.</p>`}</section>
    <section><div class="bar"><h2>Ombordagi tovar</h2></div><p><span class="sum">${som(d.stock_value)}</span> <span class="mute">kelish narxida</span></p></section>`}
  </div>`);
  onSeg(el, "days", (v) => { period = +v; refresh(); });
  $$("[data-tip]", el).forEach((b) => { const s = () => ($("#tip", el).textContent = b.dataset.tip); b.onpointerenter = s; b.onfocus = s; b.onclick = s; });
}
const thumb = (p) => html`<span class="thumb">${p.photo ? html`<img src="${photoUrl(p)}" alt="" loading="lazy">` : icon("box")}</span>`;
function stockTag(p) {
  if (!p.stock) return html`<span class="tag bad">Tugagan</span>`;
  return p.stock <= p.low_stock ? html`<span class="tag warn">${num(p.stock)} ta qoldi</span>` : html`<span class="num">${num(p.stock)} ta</span>`;
}

/* ================= mijoz tanlash ================= */
// Bor mijozni qidiradi yoki yangisini shu yerda yozdiradi. get() so‘rovga qo‘shiladigan qismni beradi.
function customerPicker(box, customers) {
  let mode = customers.length ? "find" : "new", chosen = null;
  const paint = () => {
    if (chosen) {
      draw(box, html`<div class="f"><span>Mijoz</span><div class="chosen"><span><b>${chosen.name}</b> <span class="mute small">${chosen.phone}</span>${chosen.debt > 0 && html`<br><span class="small bad">Oldingi qarzi ${som(chosen.debt)}</span>`}</span><button type="button" class="icon" aria-label="Boshqa mijoz">${icon("x")}</button></div></div>`);
      $("button", box).onclick = () => { chosen = null; paint(); };
      return;
    }
    if (mode === "new") {
      draw(box, html`${field("c_name", "Mijoz ismi")}${field("c_phone", "Telefon", "", 'type="tel" inputmode="tel" placeholder="+998"')}${field("c_address", "Manzil")}
        ${customers.length > 0 && html`<button type="button" class="link">Bor mijozdan tanlash</button>`}`);
      const b = $(".link", box);
      if (b) b.onclick = () => { mode = "find"; paint(); };
      return;
    }
    draw(box, html`<div class="f"><label><span class="mute small">Mijoz</span><input id="c_find" type="search" placeholder="Ism yoki telefon" autocomplete="off"></label><div class="pick"></div><button type="button" class="link">Yangi mijoz yozish</button></div>`);
    const list = $(".pick", box), input = $("#c_find", box);
    const show = () => {
      const q = input.value.trim(), found = customers.filter((c) => !q || matches(q, c.name) || phoneMatch(q, c.phone)).slice(0, 30);
      draw(list, found.length ? found.map((c) => html`<button type="button" class="row" data-c="${c.id}"><b>${c.name}</b><span class="sub">${c.phone}</span></button>`) : html`<p class="mute small" style="padding:12px 0">Topilmadi. Pastdan yangi mijoz yozing.</p>`);
    };
    input.oninput = show; show();
    list.onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) { chosen = by(customers, b.dataset.c); paint(); } };
    $(".link", box).onclick = () => { mode = "new"; const q = input.value; paint(); $(/\d{3}/.test(q) ? "[name=c_phone]" : "[name=c_name]", box).value = q; };
  };
  paint();
  return () => {
    if (chosen) return { customer_id: chosen.id };
    if (mode === "find") throw new Error("Mijozni tanlang yoki yangisini yozing.");
    const v = (n) => $(`[name=${n}]`, box).value;
    return { customer: { name: v("c_name"), phone: v("c_phone"), address: v("c_address") } };
  };
}

/* ================= sotish ================= */
async function sellView(el) {
  let [products, customers] = await Promise.all([api("products"), api("customers")]);
  for (const [id, line] of cart) { // tovar o‘zgargan yoki tugagan bo‘lsa savatni moslash
    const p = by(products, id);
    if (!p?.stock) cart.delete(id); else { line.qty = Math.min(line.qty, p.stock); if (!isOwner()) line.price = p.price; }
  }
  draw(el, html`<div class="sell"><section><div class="bar"><h1>Sotish</h1></div>
      ${lastSale && html`<div class="last"><span>Sotuv №${lastSale.id}: <b>${som(lastSale.total)}</b></span><button class="btn" id="check">Chek chiqarish</button></div>`}
      <div class="tools"><div class="withscan"><input type="search" id="find" placeholder="Nomi yoki kodi" aria-label="Tovar nomi yoki kodi" autocomplete="off"><button class="scan" id="scan">${icon("scan")}Skaner</button></div></div><div class="goods"></div></section>
    <section class="cart" id="savat"></section></div><button class="btn gocart" hidden></button>`);
  const find = $("#find", el), goods = $(".goods", el), box = $(".cart", el), go = $(".gocart", el);
  let key = newKey(), pay = "cash", getCustomer, cartSeen = false;
  // Savat ekranda turganda pastdagi “Savat” tugmasi xalaqit bermaydi
  new IntersectionObserver(([x]) => { cartSeen = x.isIntersecting; go.hidden = !cart.size || cartSeen; }, { rootMargin: "0px 0px -140px" }).observe(box);

  const pics = products.some((p) => p.photo); // rasm bo‘lmasa, bo‘sh joy ko‘rsatilmaydi
  const showGoods = () => {
    const found = products.filter((p) => matches(find.value.trim(), p.name, p.code));
    draw(goods, found.length ? found.map((p) => html`<button class="good-card ${cart.has(p.id) ? "on" : ""}" data-p="${p.id}" ${p.stock ? "" : "disabled"}>
      ${pics && thumb(p)}<span><b>${p.name}</b>${p.code && html`<span class="code">${p.code}</span>`}</span><span><span class="sum">${som(p.price)}</span><span class="small mute">${p.stock ? `${num(p.stock)} ta bor` : "Tugagan"}</span></span>${cart.has(p.id) && html`<em>${cart.get(p.id).qty}</em>`}</button>`)
      : html`<p class="mute" style="grid-column:1/-1">${products.length ? "Bunday tovar topilmadi." : isOwner() ? "Hali tovar yo‘q. Avval Tovarlar bo‘limida qo‘shing." : "Hali tovar yo‘q. Do‘kon egasi qo‘shishi kerak."}</p>`);
  };
  const total = () => [...cart.values()].reduce((s, l) => s + l.qty * l.price, 0);
  const paint = () => {
    showGoods();
    go.hidden = !cart.size || cartSeen;
    draw(go, html`<span>Savat: ${cart.size} xil tovar</span><span>${som(total())}</span>`);
    $("#cart-total", box) && ($("#cart-total", box).textContent = som(total()));
    left();
  };
  const left = () => {
    const o = $("#left", box);
    if (o) o.textContent = "Qarzga yoziladi: " + som(Math.max(0, total() - digits($("[name=paid]", box).value)));
  };
  const showCart = () => {
    paint();
    if (!cart.size) return draw(box, html`<h2>Savat</h2><p class="mute">Savat bo‘sh. Tovarni bosing, shu yerga tushadi.</p>`);
    draw(box, html`<form novalidate><h2>Savat</h2><div class="lines">${[...cart].map(([id, l]) => {
      const p = by(products, id);
      return html`<div class="line" data-l="${id}"><span><b>${p.name}</b><br><span class="small mute">${isOwner() ? "Narxini o‘zgartirsa bo‘ladi" : som(l.price)}</span></span>
        ${isOwner() ? html`<input class="price" data-money inputmode="numeric" value="${num(l.price)}" aria-label="${p.name} narxi">` : html`<span></span>`}
        <span class="step"><button type="button" data-d="-1" aria-label="Kamaytirish">−</button><input inputmode="numeric" value="${l.qty}" aria-label="${p.name} soni"><button type="button" data-d="1" aria-label="Ko‘paytirish">+</button></span>
        <span class="sum">${som(l.qty * l.price)}</span></div>`;
    })}</div>
      <div class="total"><span>Jami</span><strong id="cart-total">${som(total())}</strong></div>
      ${seg("pay", pay, [...PAY, ["debt", "Qarzga"]])}<div id="debt" style="margin-top:14px"></div>
      <div class="foot"><button class="btn wide" type="submit">Sotish</button></div></form>`);
    onSeg(box, "pay", (v) => { pay = v; showDebt(); });
    showDebt();
  };
  const showDebt = () => {
    const d = $("#debt", box);
    $("button[type=submit]", box).textContent = pay === "debt" ? "Qarzga sotish" : "Sotish";
    if (pay !== "debt") return draw(d, "");
    draw(d, html`<div id="who"></div>${money("paid", "Hozir to‘lagani (bo‘lmasa bo‘sh qoldiring)")}<div class="f">${seg("part", "cash", PAY)}</div>${dateField()}<p id="left" class="sum"></p>`);
    onSeg(d, "part");
    getCustomer = customerPicker($("#who", d), customers);
    $("[name=paid]", d).addEventListener("input", left);
    left();
  };
  const setQty = (id, qty) => {
    const p = by(products, id), l = cart.get(id);
    if (qty > p.stock) { toast(`Omborda faqat ${p.stock} ta bor`); qty = p.stock; }
    if (qty <= 0) { cart.delete(id); return showCart(); }
    l.qty = qty;
    const row = $(`[data-l="${id}"]`, box);
    $(".step input", row).value = qty;
    $(".sum", row).textContent = som(qty * l.price);
    paint();
  };

  find.oninput = showGoods;
  goods.onclick = (e) => {
    const b = e.target.closest("[data-p]");
    if (b) add(by(products, b.dataset.p));
  };
  const add = (p) => {
    keptCustomer = getCustomer;
    if (cart.has(p.id)) return setQty(p.id, cart.get(p.id).qty + 1);
    cart.set(p.id, { qty: 1, price: p.price });
    // Yozilgan qarz ma’lumotini yo‘qotmaslik uchun faqat qatorlar qayta chiziladi
    const form = $("form", box);
    if (!form) return showCart();
    const debt = $("#debt", form), kept = [...debt.childNodes];
    showCart();
    $("#debt", box).replaceChildren(...kept);
    if (pay === "debt") { getCustomer = keptCustomer; left(); }
  };
  let keptCustomer;
  // Kod o‘qilganda: topilsa savatga tushadi, topilmasa aytiladi
  const scanned = (raw) => {
    const code = raw.replace(/\s/g, "").toUpperCase(), p = code && products.find((x) => x.code === code);
    const had = p ? cart.get(p.id)?.qty ?? 0 : 0;
    if (p?.stock && had < p.stock) add(p);
    const text = !p ? `${raw} kodli tovar topilmadi` : !p.stock ? `${p.name} tugagan` : had >= p.stock ? `${p.name}: omborda faqat ${p.stock} ta bor` : `${p.name} savatda: ${had + 1} ta`;
    toast(text);
    return text;
  };
  find.onkeydown = (e) => {
    if (e.key !== "Enter" || !find.value.trim()) return;
    e.preventDefault();
    if (/\d/.test(find.value) || products.some((x) => x.code === find.value.trim().toUpperCase())) { scanned(find.value.trim()); find.value = ""; showGoods(); }
  };
  $("#scan", el).onclick = () => cameraScan(scanned, { many: true });
  el.leave = keyboardScan(scanned);
  if (lastSale) $("#check", el).onclick = () => printSale(lastSale.id);
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (b) { const id = +b.closest(".line").dataset.l; setQty(id, cart.get(id).qty + +b.dataset.d); } });
  box.addEventListener("change", (e) => {
    const row = e.target.closest(".line");
    if (!row) return;
    const id = +row.dataset.l, l = cart.get(id);
    if (e.target.classList.contains("price")) l.price = digits(e.target.value) || by(products, id).price, (e.target.value = num(l.price)), setQty(id, l.qty);
    else setQty(id, digits(e.target.value));
  });
  go.onclick = () => box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  box.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    busy(form, async () => {
      const a = { key, items: [...cart].map(([id, l]) => ({ id, qty: l.qty, price: l.price })), method: pay, paid: total() };
      if (pay === "debt") Object.assign(a, getCustomer(), { method: segValue(form, "part"), paid: digits(form.paid.value), due_date: form.due_date.value });
      const r = await api("sell", a);
      cart = new Map(); key = newKey(); pay = "cash"; find.value = ""; lastSale = { id: r.id, total: r.total };
      toast(r.debt ? `Sotildi. ${som(r.debt)} qarzga yozildi` : `Sotildi: ${som(r.total)}`);
      await refresh();
    });
  });
  showCart();
}

async function printSale(id) {
  try { const [s, shop] = await Promise.all([api("sale", { id }), api("shop")]); receipt(s, shop); } catch (e) { toast(e.message); }
}

/* ================= tovarlar ================= */
async function goodsView(el) {
  const rows = await api("products"), own = isOwner(), pics = rows.some((p) => p.photo);
  draw(el, html`<div class="bar"><h1>Tovarlar</h1>${own && html`<button class="btn" id="add">Tovar qo‘shish</button>`}</div>
    ${rows.length ? html`<div class="tools"><input type="search" id="find" placeholder="Nomi yoki kodi" aria-label="Tovar nomi yoki kodi"></div>
      <div id="out"></div>` : html`<div class="empty"><p>Hali tovar yo‘q.</p>${own && html`<p>Birinchi tovarni qo‘shing: nomi, kelish va sotish narxi, soni.</p>`}</div>`}`);
  if (own) $("#add", el).onclick = () => productForm();
  if (!rows.length) return;
  const show = () => {
    const found = rows.filter((p) => matches($("#find", el).value.trim(), p.name, p.code));
    const name = (p) => (own ? html`<button class="link">${p.name}</button>` : p.name);
    draw($("#out", el), found.length ? html`<table class="wide-only" style="width:100%"><thead><tr><th>Nomi</th><th>Kodi</th>${own && html`<th class="n">Kelish narxi</th>`}<th class="n">Sotish narxi</th><th class="n">Qoldiq</th></tr></thead>
      <tbody>${found.map((p) => html`<tr ${own ? "data-id=" + p.id : ""}><td><span class="pname">${pics && thumb(p)}${name(p)}</span></td><td class="code">${p.code}</td>${own && html`<td class="n">${som(p.cost)}</td>`}<td class="n sum">${som(p.price)}</td><td class="n">${stockTag(p)}</td></tr>`)}</tbody></table>
      <ul class="list narrow-only">${found.map((p) => html`<li>${own ? html`<button class="row" data-id="${p.id}">${rowOf(p)}</button>` : html`<div class="row">${rowOf(p)}</div>`}</li>`)}</ul>` : html`<p class="mute">Bunday tovar topilmadi.</p>`);
  };
  const rowOf = (p) => html`<span class="pname">${pics && thumb(p)}<span><b>${p.name}</b>${p.code && html`<br><span class="code">${p.code}</span>`}${own && html`<br><span class="sub">Kelishi ${som(p.cost)}</span>`}</span></span><span class="r"><span class="sum">${som(p.price)}</span><br>${stockTag(p)}</span>`;
  $("#find", el).oninput = show; show();
  $("#out", el).onclick = (e) => { const r = e.target.closest("[data-id]"); if (r) productSheet(by(rows, r.dataset.id)); };
}
function productForm(p) {
  let photo; // undefined: tegilmagan, null: olib tashlandi, matn: yangi rasm
  const d = sheet(p ? "Tovarni tahrirlash" : "Yangi tovar", html`<div class="f photo"></div><input type="file" accept="image/*" id="file" hidden><input type="file" accept="image/*" capture="environment" id="shot" hidden><div class="f"><span>Kodi (shtrix-kod yoki o‘zingiz bergan kod)</span><div class="withscan"><input name="code" value="${p?.code ?? ""}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Mahsulot kodi"><button type="button" class="scan" id="scan">${icon("scan")}Skaner</button></div></div>
    ${field("name", "Nomi", p?.name ?? "")}
    <div class="two">${money("cost", "Kelish narxi, so‘m", p?.cost ?? "")}${money("price", "Sotish narxi, so‘m", p?.price ?? "")}
    ${!p && money("stock", "Hozir nechta bor")}${money("low_stock", "Nechta qolganda ogohlantirsin", p?.low_stock ?? 5)}</div>`, {
    action: p ? "Saqlash" : "Qo‘shish",
    submit: async (f) => {
      const a = { photo, code: f.code.value, name: f.name.value, cost: digits(f.cost.value), price: digits(f.price.value), low_stock: digits(f.low_stock.value) };
      if (p) a.id = p.id; else a.stock = digits(f.stock.value);
      if (a.price && a.price < a.cost && f.dataset.ok !== String(a.price)) { f.dataset.ok = a.price; throw new Error("Sotish narxi kelish narxidan past. Shunday bo‘lsa, tugmani yana bir marta bosing."); }
      await api("product_save", a);
      toast(p ? "Saqlandi" : "Tovar qo‘shildi"); refresh();
    },
  });
  const box = $(".photo", d), file = $("#file", d), shot = $("#shot", d), form = $("form", d);
  let cam = null, own = false; // own: jonli kamera ochilmadi, telefonning o‘z kamerasi ishlatiladi
  const stopCam = () => { cam?.stop(); cam = null; };
  const showPhoto = () => {
    const src = photo ? "data:image/jpeg;base64," + photo : photo === undefined && p?.photo ? photoUrl(p) : "";
    draw(box, html`<span class="thumb big-thumb">${src ? html`<img src="${src}" alt="Tovar rasmi">` : icon("box")}</span><span class="photo-acts"><button type="button" class="btn" data-shot>${src ? "Qayta olish" : "Rasmga olish"}</button><button type="button" class="btn alt" data-pick>Galereyadan</button>${src && html`<button type="button" class="link bad" data-drop>Rasmni olib tashlash</button>`}</span>`);
  };
  const openCam = async () => {
    showError(form);
    if (own) return shot.click();
    draw(box, html`<div class="live"><video muted playsinline></video><div class="live-acts"><button type="button" class="btn" data-take disabled>Suratga olish</button><button type="button" class="btn alt" data-cancel>Bekor qilish</button></div></div>`);
    const video = $("video", box);
    try {
      const c = await liveCamera(video);
      if (!video.isConnected) return c.stop(); // kutayotganda bekor qilingan
      cam = c;
      $("[data-take]", box).disabled = false;
    } catch (e) {
      if (!video.isConnected) return;
      own = true;
      showPhoto();
      showError(form, (e.name === "NotAllowedError" ? "Brauzerga kamera uchun ruxsat berilmagan." : "Kamerani shu yerda ochib bo‘lmadi.") + " “Rasmga olish”ni yana bosing, telefonning o‘z kamerasi ochiladi.");
    }
  };
  d.addEventListener("close", stopCam);
  box.onclick = (e) => {
    const on = (x) => e.target.closest(`[data-${x}]`);
    if (on("shot")) openCam();
    if (on("pick")) file.click();
    if (on("drop")) { photo = null; showPhoto(); }
    if (on("cancel")) { stopCam(); showPhoto(); }
    if (on("take") && cam) {
      try { photo = cam.take(); } catch (x) { return showError(form, x.message); }
      stopCam(); showPhoto();
    }
  };
  file.onchange = shot.onchange = async (e) => {
    const input = e.target;
    if (!input.files[0]) return;
    showError(form);
    try { photo = await shrink(input.files[0]); showPhoto(); } catch (x) { showError(form, x.message); }
    input.value = "";
  };
  showPhoto();
  const code = $("[name=code]", d);
  // Skaner kodni yozib Enter bosadi: forma yuborilmasin, keyingi maydonga o‘tilsin
  code.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("[name=name]", d).focus(); } };
  $("#scan", d).onclick = () => cameraScan((c) => { code.value = c; $("[name=name]", d).focus(); });
}
async function productSheet(p) {
  const REASON = { intake: "Keldi", sale: "Sotildi", return: "Qaytdi", correction: "Sanoq" };
  const d = sheet(p.name, html`${p.photo > 0 && html`<img class="full" src="${photoUrl(p)}" alt="${p.name}">`}<dl class="two"><div><dt class="mute small">Sotish narxi</dt><dd class="sum">${som(p.price)}</dd></div><div><dt class="mute small">Qoldiq</dt><dd>${stockTag(p)}</dd></div><div><dt class="mute small">Kodi</dt><dd>${p.code || "Yozilmagan"}</dd></div></dl>
    <div class="foot" style="display:grid"><button type="button" class="btn" data-a="intake">Yangi tovar keldi</button><button type="button" class="btn alt" data-a="edit">Rasmi, kodi, nomi va narxi</button><button type="button" class="btn alt" data-a="count">Qoldiqni to‘g‘rilash</button></div>
    <h3 style="margin-top:24px">Oxirgi harakatlar</h3><ul class="list" id="moves"></ul><button type="button" class="link bad" data-a="remove">Tovarni ro‘yxatdan olib tashlash</button>`);
  const ACT = {
    intake: () => sheet("Yangi tovar keldi", html`<p class="mute" style="margin-bottom:14px">${p.name}, hozir ${num(p.stock)} ta.</p><div class="two">${money("qty", "Nechta keldi")}${money("cost", "Kelish narxi, so‘m", p.cost)}</div>`, {
      action: "Omborga qo‘shish", submit: async (f) => { const r = await api("product_intake", { id: p.id, qty: digits(f.qty.value), cost: digits(f.cost.value), seen_stock: p.stock }); toast(`Qo‘shildi. Endi ${num(r.stock)} ta`); refresh(); } }),
    edit: () => productForm(p),
    count: () => sheet("Qoldiqni to‘g‘rilash", html`<p class="mute" style="margin-bottom:14px">Sanab chiqqandan keyin haqiqiy sonini yozing. Panelda ${num(p.stock)} ta.</p>${money("stock", "Haqiqiy soni", p.stock)}`, {
      action: "Saqlash", submit: async (f) => { if (!f.stock.value) throw new Error("Sonini yozing. Qolmagan bo‘lsa 0."); await api("product_correct", { id: p.id, stock: digits(f.stock.value), seen_stock: p.stock }); toast("Qoldiq to‘g‘rilandi"); refresh(); } }),
    remove: () => sheet("Tovarni olib tashlash", html`<p>“${p.name}” ro‘yxatdan yo‘qoladi. Eski sotuvlarda nomi saqlanib qoladi.</p>`, {
      action: "Olib tashlash", risk: true, submit: async () => { await api("product_remove", { id: p.id }); toast("Olib tashlandi"); refresh(); } }),
  };
  d.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) { d.close(); ACT[b.dataset.a](); } });
  try {
    const m = await api("product_moves", { id: p.id });
    draw($("#moves", d), m.length ? m.map((x) => html`<li class="row"><span>${REASON[x.reason]}<br><span class="sub">${time(x.created_at)}, ${x.user}</span></span><b class="${x.delta > 0 ? "good" : ""}">${x.delta > 0 ? "+" : ""}${num(x.delta)}</b></li>`) : html`<li class="mute">Hali yo‘q.</li>`);
  } catch (e) { draw($("#moves", d), html`<li class="mute">${e.message}</li>`); }
}

/* ================= ombor: viloyatlardan kelgan yuklar ================= */
const REGIONS = ["Toshkent shahri", "Toshkent viloyati", "Andijon viloyati", "Buxoro viloyati", "Farg‘ona viloyati", "Jizzax viloyati", "Namangan viloyati", "Navoiy viloyati", "Qashqadaryo viloyati", "Qoraqalpog‘iston", "Samarqand viloyati", "Sirdaryo viloyati", "Surxondaryo viloyati", "Xorazm viloyati", "Boshqa joy"];
const regionField = (value = "") => html`<label class="f"><span>Qaysi viloyatdan</span><select name="region"><option value="">Tanlang</option>${REGIONS.map((r) => (r === value ? html`<option selected>${r}</option>` : html`<option>${r}</option>`))}</select></label>`;
const dueOut = (d) => due(d, "Bugun berish kerak");
const loadPaid = (l) => (!l.paid ? "Qarzga" : l.paid === l.total ? payName(l.method) : `${payName(l.method)} ${som(l.paid)}, qolgani qarzga`);
const loadTag = (l) => (l.debt ? html`<span class="tag warn">Qarz ${num(l.debt)}</span>` : html`<span class="tag">${l.paid ? payName(l.method) : "Qarzi yopilgan"}</span>`);

let loadDays = 30, loadTab = "loads";
const loadFilter = { q: "", region: "", pay: "" };
async function warehouseView(el) {
  if (!isOwner()) return sellerWarehouse(el);
  const [w, suppliers, waiting] = await Promise.all([api("warehouse", { days: loadDays }), api("suppliers"), api("arrivals")]);
  const owed = suppliers.filter((s) => s.debt).length;
  draw(el, html`<div class="bar"><h1>Ombor</h1><a class="btn" href="#yuk">Yuk qabul qilish</a></div>
    ${waiting.length > 0 && html`<section style="margin-bottom:26px"><h2>Tasdiqlashingiz kerak</h2><p class="mute">Sotuvchi qabul qilgan. Narxini yozib tasdiqlasangiz, omborga qo‘shiladi.</p>
      <ul class="list">${waiting.map((a) => html`<li><button class="row" data-arrival="${a.id}">${arrivalRow(a)}</button></li>`)}</ul></section>`}
    <div class="debtbox ${w.debt ? "" : "none"}">${w.debt ? html`<p>Yetkazib beruvchilarga qarzimiz</p><p class="big">${num(w.debt)} <small>so‘m</small></p><p>${num(owed)} ta yetkazib beruvchiga</p>` : html`<p class="sum">Yetkazib beruvchilarga qarzimiz yo‘q</p>`}</div>
    <div class="bar"><h2>Olingan yuklar va to‘langan pul</h2>${seg("days", w.days, [[1, "Bugun"], [7, "7 kun"], [30, "30 kun"]])}</div>
    <dl class="facts" style="margin:0 0 30px"><div><dt class="mute">Kelgan yuklar, ${num(w.n)} ta</dt><dd>${som(w.total)}</dd></div>
      ${PAY_OUT.map(([m, t]) => html`<div><dt class="mute">${t} to‘landi</dt><dd>${som(w[m])}</dd></div>`)}</dl>
    <div class="tools">${seg("tab", loadTab, [["loads", "Yuklar"], ["suppliers", "Yetkazib beruvchilar"]])}</div>
    ${loadTab === "loads" && html`<div class="tools"><input type="search" id="find" value="${loadFilter.q}" placeholder="Yuk raqami, tovar yoki yetkazib beruvchi" aria-label="Yuk qidirish">
      <select id="region" aria-label="Viloyat"><option value="">Hamma viloyatlar</option>${REGIONS.map((r) => html`<option>${r}</option>`)}</select>
      <select id="pay" aria-label="To‘lov turi"><option value="">Hamma to‘lov turlari</option>${PAY_OUT.map(([v, t]) => html`<option value="${v}">${t}</option>`)}<option value="debt">Qarzi bor</option></select></div>`}
    <ul class="list" id="loads"></ul><button class="btn alt" id="next" hidden>Yana ko‘rsatish</button>`);
  $$("[data-arrival]", el).forEach((b) => (b.onclick = () => arrivalSheet(+b.dataset.arrival)));
  onSeg(el, "days", (v) => { loadDays = +v; refresh(); });
  onSeg(el, "tab", (v) => { loadTab = v; refresh(); });
  const list = $("#loads", el), next = $("#next", el);
  if (loadTab === "suppliers") {
    return void draw(list, suppliers.length ? suppliers.map((s) => html`<li><a class="row" href="#beruvchi-${s.id}"><span><b>${s.name}</b><br><span class="sub">${s.region}, ${num(s.loads)} ta yuk</span></span><span class="r">${s.debt ? html`<span class="sum">${som(s.debt)}</span><br>${dueOut(s.due_date)}` : html`<span class="mute">Qarzimiz yo‘q</span>`}</span></a></li>`)
      : html`<li class="empty">Hali yetkazib beruvchi yo‘q. Birinchi yukni qabul qilganda yoziladi.</li>`);
  }
  let rows = [], ask = 0, t;
  const load = async (fresh) => {
    const my = ++ask, r = await api("loads", { ...loadFilter, before: fresh ? null : rows.at(-1).id });
    if (my !== ask) return;
    rows = fresh ? r.rows : [...rows, ...r.rows];
    next.hidden = !r.more;
    draw(list, rows.length ? rows.map((l) => html`<li><button class="row" data-load="${l.id}"><span><b>${l.supplier}</b> <span class="mute">${l.region}</span><br><span class="sub">${l.items}<br>Yuk №${l.id}, ${time(l.created_at)}${l.photos > 0 && `, ${l.photos} ta surat`}</span></span><span class="r"><span class="sum">${som(l.total)}</span><br>${loadTag(l)}</span></button></li>`)
      : html`<li class="empty">${Object.values(loadFilter).some(Boolean) ? "Bunday yuk topilmadi." : "Hali yuk yo‘q. “Yuk qabul qilish”ni bosing."}</li>`);
  };
  const again = () => load(true).catch((e) => toast(e.message));
  $("#find", el).oninput = (e) => { loadFilter.q = e.target.value; clearTimeout(t); t = setTimeout(again, 250); };
  for (const n of ["region", "pay"]) { const s = $("#" + n, el); s.value = loadFilter[n]; s.onchange = () => { loadFilter[n] = s.value; again(); }; }
  next.onclick = () => load(false).catch((e) => toast(e.message));
  list.onclick = (e) => { const b = e.target.closest("[data-load]"); if (b) loadSheet(+b.dataset.load); };
  await load(true);
}
async function loadSheet(id) {
  let l;
  try { l = await api("load", { id }); } catch (e) { return toast(e.message); }
  const d = sheet(`Yuk №${l.id}`, html`<p class="mute">${time(l.created_at)}, <a href="#beruvchi-${l.supplier_id}" data-close>${l.supplier}</a>, ${l.region}</p>
    <ul class="list">${l.items.map((i) => html`<li class="row"><span><b>${i.name}</b><br><span class="sub">${num(i.qty)} ta × ${som(i.cost)}</span></span><span class="sum">${som(i.qty * i.cost)}</span></li>`)}</ul>
    <div class="total"><span>Jami</span><strong>${som(l.total)}</strong></div>
    <p>${l.paid ? `${payName(l.method)} to‘langan: ${som(l.paid)}` : "Hammasi qarzga olingan"}</p>
    ${l.debt > 0 && html`<p class="bad">Shu yukdan qolgan qarzimiz: ${som(l.debt)}</p><p>${dueOut(l.due_date)}</p>`}
    ${l.note && html`<p class="mute">${l.note}</p>`}<p class="mute small">Qabul qildi: ${l.user}</p>
    <h3 style="margin:18px 0 8px">Suratlar</h3>${shots(l.photos)}<div id="cam"></div><div class="foot"><button type="submit" class="btn" id="keep" hidden>Suratlarni saqlash</button></div>`);
  const keep = $("#keep", d), get = photoTaker($("#cam", d), $("form", d), (n) => (keep.hidden = !n));
  keep.onclick = () => busy($("form", d), async () => { await api("load_photos_attach", { load_id: l.id, photos: get() }); d.close(); toast("Suratlar saqlandi"); refresh(); });
}

/* ---- yuk suratlari ---- */
const shots = (ids) => html`<div class="shots">${ids.map((i) => html`<a class="shot" href="${loadPhotoUrl(i)}" target="_blank" rel="noopener"><img src="${loadPhotoUrl(i)}" alt="Yuk surati" loading="lazy"></a>`)}</div>`;
// Har surat olingan zahoti yuklanadi. Qaytgan funksiya yuklangan suratlar raqamini beradi.
function photoTaker(box, form, changed = () => {}) {
  const got = []; // { id, src }
  let cam = null, own = false; // own: jonli kamera ochilmadi, telefonning o‘z kamerasi ishlatiladi
  draw(box, html`<div class="shots"></div><div data-area></div><input type="file" accept="image/*" capture="environment" data-shot hidden><input type="file" accept="image/*" multiple data-file hidden>`);
  const area = $("[data-area]", box), shot = $("[data-shot]", box), file = $("[data-file]", box);
  const stop = () => { cam?.stop(); cam = null; };
  const list = () => { draw($(".shots", box), got.map((g, i) => html`<span class="shotbox"><span class="shot" style="display:block"><img src="${g.src}" alt="Yuk surati"></span><button type="button" class="icon" data-del="${i}" aria-label="Suratni olib tashlash">${icon("x")}</button></span>`)); changed(got.length); };
  const buttons = () => draw(area, html`<div class="shotacts"><button type="button" class="btn alt" data-open>${got.length ? "Yana suratga olish" : "Suratga olish"}</button><button type="button" class="btn alt" data-pick>Galereyadan</button></div>`);
  const add = async (jpeg) => { got.push({ id: (await api("load_photo_add", { jpeg })).id, src: "data:image/jpeg;base64," + jpeg }); list(); };
  const attempt = async (fn) => { showError(form); try { await fn(); } catch (e) { showError(form, e.message); } };
  const open = async () => {
    showError(form);
    if (own) return shot.click();
    draw(area, html`<div class="live"><video muted playsinline></video><div class="live-acts"><button type="button" class="btn" data-take disabled>Suratga olish</button><button type="button" class="btn alt" data-done>Tayyor</button></div></div>`);
    const video = $("video", area);
    try {
      const c = await liveCamera(video);
      if (!video.isConnected) return c.stop(); // kutayotganda yopilgan
      cam = c;
      $("[data-take]", area).disabled = false;
    } catch (e) {
      if (!video.isConnected) return;
      own = true;
      buttons();
      showError(form, (e.name === "NotAllowedError" ? "Brauzerga kamera uchun ruxsat berilmagan." : "Kamerani shu yerda ochib bo‘lmadi.") + " Tugmani yana bosing, qurilmaning o‘z kamerasi yoki fayl oynasi ochiladi.");
    }
  };
  box.addEventListener("click", (e) => {
    const on = (x) => e.target.closest(`[data-${x}]`), del = on("del"), take = on("take");
    if (on("open")) open();
    if (on("pick")) file.click();
    if (on("done")) { stop(); buttons(); }
    if (del) { got.splice(+del.dataset.del, 1); list(); }
    if (take && cam) attempt(async () => { take.disabled = true; try { await add(cam.take(1280, 550e3)); } finally { take.disabled = false; } });
  });
  file.onchange = shot.onchange = (e) => attempt(async () => {
    const files = [...e.target.files];
    e.target.value = "";
    for (const f of files) await add(await shrink(f, 1280, 550e3));
    buttons();
  });
  form.closest("dialog")?.addEventListener("close", stop);
  buttons();
  return Object.assign(() => got.map((g) => g.id), { stop });
}

/* ---- sotuvchi qabul qilgan yuklar ---- */
const arrivalTag = (a) => (a.accepted ? html`<span class="tag">Tasdiqlandi</span>` : a.rejected ? html`<span class="tag bad">Rad etildi</span>` : html`<span class="tag warn">Tasdiq kutmoqda</span>`);
const arrivalRow = (a) => html`<span><b>${a.supplier}</b> <span class="mute">${a.region}</span><br><span class="sub">${a.items}<br>${time(a.created_at)}, ${a.user}${a.photos > 0 && `, ${a.photos} ta surat`}</span></span><span class="r">${arrivalTag(a)}</span>`;
async function sellerWarehouse(el) {
  const rows = await api("arrivals");
  draw(el, html`<div class="bar"><h1>Ombor</h1><a class="btn" href="#yuk">Yuk qabul qilish</a></div><p class="mute" style="margin-bottom:10px">Siz qabul qilgan yuklar. Do‘kon egasi tasdiqlagach, tovar qoldiqqa qo‘shiladi.</p>
    <ul class="list">${rows.length ? rows.map((a) => html`<li><button class="row" data-arrival="${a.id}">${arrivalRow(a)}</button></li>`) : html`<li class="empty">Hali yuk qabul qilmagansiz.</li>`}</ul>`);
  $$("[data-arrival]", el).forEach((b) => (b.onclick = () => arrivalSheet(+b.dataset.arrival)));
}
async function arrivalSheet(id) {
  let a;
  try { a = await api("arrival", { id }); } catch (e) { return toast(e.message); }
  const open = isOwner() && !a.accepted && !a.rejected;
  const d = sheet("Qabul qilingan yuk", html`<p class="mute">${time(a.created_at)}, ${a.supplier}, ${a.region}</p><p>${arrivalTag(a)} <span class="mute small">Qabul qildi: ${a.user}</span></p>
    <ul class="list">${a.items.map((i) => html`<li class="row"><span><b>${i.name}</b>${!i.product_id && html`<br><span class="sub">Ro‘yxatda yo‘q yangi tovar</span>`}</span><span class="sum">${num(i.qty)} ta</span></li>`)}</ul>${a.note && html`<p class="mute" style="margin-top:10px">${a.note}</p>`}
    <h3 style="margin:18px 0 8px">Suratlar</h3>${a.photos.length ? shots(a.photos) : html`<p class="mute">Surat olinmagan.</p>`}
    ${open && html`<div class="foot"><a class="btn" href="#yuk-${a.id}" data-close>Narxini yozib tasdiqlash</a><button type="button" class="btn risk" id="no">Rad etish</button></div>`}`);
  if (open) $("#no", d).onclick = () => { d.close(); sheet("Yukni rad etish", html`<p>Bu yuk omborga qo‘shilmaydi. Sotuvchi “Rad etildi” yozuvini ko‘radi.</p>`, { action: "Rad etish", risk: true, submit: async () => { await api("arrival_reject", { id: a.id }); toast("Rad etildi"); refresh(); } }); };
}

async function supplierView(el, id) {
  const s = await api("supplier", { id: +id });
  const history = [
    ...s.loads.map((l) => ({ at: l.created_at, t: `Yuk №${l.id}`, sub: `${l.items}. ${loadPaid(l)}`, n: som(l.total), load: l.id })),
    ...s.payments.map((p) => ({ at: p.created_at, t: "Qarzimizni to‘ladik", sub: `${payName(p.method)}, ${p.user}`, n: "−" + som(p.amount), good: true })),
  ].sort((a, b) => b.at - a.at);
  const open = s.loads.filter((l) => l.debt).sort((a, b) => a.due_date.localeCompare(b.due_date));
  draw(el, html`<a href="#ombor">Omborga qaytish</a><div class="bar" style="margin:12px 0 4px"><h1>${s.name}</h1><button class="btn alt" id="edit">Tahrirlash</button></div>
    <p>${s.region}${s.phone && html`<br><a href="tel:${s.phone.replace(/[^+\d]/g, "")}">${s.phone}</a>`}</p>
    <div class="debtbox ${s.debt ? "" : "none"}">${s.debt ? html`<p>Bizning qarzimiz</p><p class="big">${num(s.debt)} <small>so‘m</small></p><div class="acts"><button class="btn" id="pay">Qarzni to‘lash</button></div>` : html`<p class="sum">Qarzimiz yo‘q</p>`}</div>
    <div class="cols"><section><h2>To‘lanmagan yuklar</h2>${open.length ? html`<ul class="list">${open.map((l) => html`<li><button class="row" data-load="${l.id}"><span><b>${l.items}</b><br><span class="sub">Yuk №${l.id}, jami ${som(l.total)}</span></span><span class="r"><span class="sum">${som(l.debt)}</span><br>${dueOut(l.due_date)}</span></button></li>`)}</ul>` : html`<p class="mute" style="padding-top:8px">Hammasi to‘langan.</p>`}</section>
    <section><h2>Tarix</h2><ul class="list">${history.map((h) => { const r = html`<span><b>${h.t}</b><br><span class="sub">${h.sub}<br>${time(h.at)}</span></span><span class="sum ${h.good ? "good" : ""}">${h.n}</span>`; return html`<li>${h.load ? html`<button class="row" data-load="${h.load}">${r}</button>` : html`<div class="row">${r}</div>`}</li>`; })}</ul></section></div>`);
  $$("[data-load]", el).forEach((b) => (b.onclick = () => loadSheet(+b.dataset.load)));
  $("#edit", el).onclick = () => sheet("Yetkazib beruvchini tahrirlash", html`${field("name", "Ismi yoki firma nomi", s.name)}${field("phone", "Telefon", s.phone, 'type="tel"')}${regionField(s.region)}`, {
    action: "Saqlash", submit: async (f) => { await api("supplier_save", { id: s.id, name: f.name.value, phone: f.phone.value, region: f.region.value }); toast("Saqlandi"); refresh(); } });
  if (s.debt) $("#pay", el).onclick = () => {
    const key = newKey();
    const d = sheet("Qarzni to‘lash", html`<p style="margin-bottom:14px">${s.name}, qarzimiz <b>${som(s.debt)}</b></p>${money("amount", "Qancha berdingiz, so‘m", "", html`<div class="chips"><button type="button" id="all">Hammasini to‘ladim</button></div>`)}${seg("method", "cash", PAY_OUT)}`, {
      action: "To‘lovni yozish", submit: async (f) => { const r = await api("supplier_pay", { key, supplier_id: s.id, amount: digits(f.amount.value), method: segValue(f, "method") }); toast(r.left ? `Yozildi. ${som(r.left)} qarz qoldi` : "Yozildi. Qarz yopildi"); refresh(); } });
    onSeg(d, "method");
    $("#all", d).onclick = (e) => { e.preventDefault(); $("[name=amount]", d).value = num(s.debt); };
  };
}

/* ---- yuk qabul qilish ---- */
// Sotuvchi narx va to‘lovni ko‘rmaydi. arrivalId bo‘lsa, egasi sotuvchi qabul qilganini tasdiqlayapti.
async function loadView(el, arrivalId) {
  const own = isOwner();
  const [products, suppliers, arrival] = await Promise.all([api("products"), api("supplier_names"), own && arrivalId ? api("arrival", { id: +arrivalId }) : null]);
  if (arrival && (arrival.accepted || arrival.rejected)) throw new Error("Bu yuk allaqachon ko‘rib chiqilgan.");
  const lines = new Map(), key = newKey(), pics = products.some((p) => p.photo); // tovar id yoki "yangi-1" -> { name, price, qty, cost, id? }
  let pay = "cash", fresh = 0, seen = false;
  draw(el, html`<a href="#ombor">Omborga qaytish</a><div class="sell" style="margin-top:12px"><section><div class="bar"><h1>${arrival ? "Yukni tasdiqlash" : "Yuk qabul qilish"}</h1><button class="btn alt" id="new">Yangi tovar yozish</button></div>
      <div class="tools"><div class="withscan"><input type="search" id="find" placeholder="Kelgan tovar nomi yoki kodi" aria-label="Kelgan tovar nomi yoki kodi" autocomplete="off"><button class="scan" id="scan">${icon("scan")}Skaner</button></div></div><div class="goods"></div></section>
    <section class="cart"><form novalidate><h2>Kelgan yuk</h2><div class="lines"></div>${own && html`<div class="total"><span>Jami</span><strong id="load-total"></strong></div>`}
      <label class="f"><span>Kimdan olindi</span><select name="supplier"><option value="">Yangi yetkazib beruvchi</option>${suppliers.map((s) => html`<option value="${s.id}">${s.name}, ${s.region}</option>`)}</select></label><div id="who"></div>
      ${own && html`<div class="f pay4"><span>To‘lov turi</span>${seg("pay", pay, [...PAY_OUT, ["debt", "Qarzga"]])}</div><div id="debt"></div>`}
      <div class="f"><span>Yuk surati</span>${arrival && shots(arrival.photos)}<div id="cam"></div></div>
      ${field("note", "Izoh (mashina, haydovchi, hujjat raqami)", arrival?.note ?? "")}
      <div class="foot"><button class="btn wide" type="submit">Omborga qabul qilish</button></div></form></section></div><button class="btn gocart" hidden></button>`);
  const find = $("#find", el), goods = $(".goods", el), box = $(".cart", el), form = $("form", box), go = $(".gocart", el);
  const photos = photoTaker($("#cam", box), form);
  const total = () => [...lines.values()].reduce((s, l) => s + l.qty * l.cost, 0);
  const sums = () => {
    if (own) $("#load-total", box).textContent = som(total());
    const o = $("#left", box);
    if (o) o.textContent = "Qarzimiz bo‘ladi: " + som(Math.max(0, total() - digits(form.paid.value)));
    go.hidden = !lines.size || seen;
    draw(go, html`<span>Yukda: ${lines.size} xil tovar</span>${own && html`<span>${som(total())}</span>`}`);
  };
  new IntersectionObserver(([x]) => { seen = x.isIntersecting; sums(); }, { rootMargin: "0px 0px -140px" }).observe(box);
  const showGoods = () => {
    const found = products.filter((p) => matches(find.value.trim(), p.name, p.code));
    draw(goods, found.length ? found.map((p) => { const l = lines.get(String(p.id)); return html`<button class="good-card ${l ? "on" : ""}" data-p="${p.id}">${pics && thumb(p)}<span><b>${p.name}</b>${p.code && html`<span class="code">${p.code}</span>`}</span><span>${own && html`<span class="sum">${som(p.cost)}</span>`}<span class="small mute">omborda ${num(p.stock)} ta</span></span>${l && html`<em>+${num(l.qty)}</em>`}</button>`; })
      : html`<p class="mute" style="grid-column:1/-1">Bunday tovar yo‘q. “Yangi tovar yozish”ni bosing.</p>`);
  };
  const paint = () => {
    showGoods();
    const input = (label, name, v) => html`<label class="in">${label}<input class="price" data-money data-f="${name}" inputmode="numeric" value="${v ? num(v) : ""}" placeholder="0"></label>`;
    const about = (l) => (!own ? !l.id && "Yangi tovar" : l.id ? html`<span class="${l.cost >= l.price ? "bad" : ""}">Sotish narxi ${som(l.price)}</span>` : "Yangi tovar, ikkala narxini yozing");
    draw($(".lines", box), lines.size ? [...lines].map(([k, l]) => html`<div class="line" data-l="${k}"><span><b>${l.name}</b><br><span class="small mute">${about(l)}</span></span><button type="button" class="icon" data-x aria-label="${l.name}: olib tashlash">${icon("x")}</button>
      ${own && input("Bittasining kelish narxi", "cost", l.cost)}${input("Nechta keldi", "qty", l.qty)}${own && !l.id && input("Sotish narxi", "price", l.price)}</div>`) : html`<p class="mute">Kelgan tovarni bosing, shu yerga tushadi.</p>`);
    sums();
  };
  const add = (p) => {
    const l = lines.get(String(p.id));
    if (l) l.qty++; else lines.set(String(p.id), { id: p.id, name: p.name, price: p.price, cost: p.cost, qty: 1 });
    paint();
  };
  const scanned = (raw) => {
    const code = raw.replace(/\s/g, "").toUpperCase(), p = code && products.find((x) => x.code === code);
    if (p) add(p);
    const text = p ? `${p.name}: ${num(lines.get(String(p.id)).qty)} ta` : `${raw} kodli tovar topilmadi`;
    toast(text);
    return text;
  };
  goods.onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) add(by(products, b.dataset.p)); };
  find.oninput = showGoods;
  $("#scan", el).onclick = () => cameraScan(scanned, { many: true });
  el.leave = keyboardScan(scanned);
  $("#new", el).onclick = () => sheet("Yangi tovar", html`${field("name", "Nomi", find.value.trim())}<div class="two">${own && html`${money("cost", "Kelish narxi, so‘m")}${money("price", "Sotish narxi, so‘m")}`}${money("qty", "Nechta keldi")}</div>`, {
    action: "Yukka qo‘shish", submit: async (f) => {
      const l = { name: f.name.value.trim(), cost: digits(f.cost?.value ?? ""), price: digits(f.price?.value ?? ""), qty: digits(f.qty.value) };
      if (!l.name || !l.qty || (own && (!l.cost || !l.price))) throw new Error(own ? "Nomi, ikkala narxi va sonini yozing." : "Nomi va sonini yozing.");
      if ([...products, ...lines.values()].some((p) => norm(p.name) === norm(l.name))) throw new Error(`“${l.name}” nomli tovar bor. Ro‘yxatdan tanlang.`);
      lines.set(`yangi-${++fresh}`, l); find.value = ""; paint();
    } });
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-x]"); if (b) { lines.delete(b.closest(".line").dataset.l); paint(); } });
  box.addEventListener("input", (e) => {
    const row = e.target.closest(".line");
    if (row) { const l = lines.get(row.dataset.l); l[e.target.dataset.f] = digits(e.target.value); showGoods(); }
    sums();
  });
  const showWho = () => draw($("#who", box), form.supplier.value ? "" : html`${field("s_name", "Ismi yoki firma nomi")}${regionField()}${field("s_phone", "Telefon", "", 'type="tel" inputmode="tel" placeholder="+998"')}`);
  form.supplier.onchange = showWho;
  onSeg(box, "pay", (v) => {
    pay = v;
    draw($("#debt", box), v === "debt" ? html`${money("paid", "Hozir to‘laganingiz (bo‘lmasa bo‘sh qoldiring)")}<div class="f">${seg("part", "cash", PAY_OUT)}</div>${dateField("", "Qarzni qachon berasiz")}<p id="left" class="sum" style="margin-bottom:14px"></p>` : "");
    onSeg(box, "part");
    sums();
  });
  go.onclick = () => box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    busy(form, async () => {
      const a = { key, items: own ? [...lines.values()] : [...lines.values()].map(({ id, name, qty }) => ({ id, name, qty })), note: form.note.value, photos: photos() };
      if (own) Object.assign(a, { method: pay, paid: total(), arrival_id: arrival?.id });
      if (pay === "debt") Object.assign(a, { method: segValue(box, "part"), paid: digits(form.paid.value), due_date: form.due_date.value });
      if (form.supplier.value) a.supplier_id = +form.supplier.value;
      else a.supplier = { name: form.s_name.value, region: form.region.value, phone: form.s_phone.value };
      if (!own) {
        await api("arrival_save", a);
        toast("Yuk qabul qilindi. Do‘kon egasi tasdiqlaydi");
        location.hash = "#ombor";
        return;
      }
      const r = await api("load_save", a);
      toast(r.debt ? `Yuk qabul qilindi. ${som(r.debt)} qarz yozildi` : `Yuk qabul qilindi: ${som(r.total)}`);
      loadTab = "loads"; Object.assign(loadFilter, { q: "", region: "", pay: "" });
      location.hash = "#ombor";
    });
  });
  if (arrival) {
    form.supplier.value = arrival.supplier_id;
    for (const i of arrival.items) {
      // Yangi tovar shu orada ro‘yxatga qo‘shilgan bo‘lishi mumkin
      const p = by(products, i.product_id) ?? products.find((x) => norm(x.name) === norm(i.name));
      if (p) lines.set(String(p.id), { id: p.id, name: p.name, price: p.price, cost: p.cost, qty: (lines.get(String(p.id))?.qty ?? 0) + i.qty });
      else lines.set(`yangi-${++fresh}`, { name: i.name, price: 0, cost: 0, qty: i.qty });
    }
  }
  const stopKeys = el.leave;
  el.leave = () => { stopKeys(); photos.stop(); };
  showWho(); paint();
}

/* ================= qarzdorlar ================= */
let onlyDebt = "1";
async function debtorsView(el) {
  const rows = await api("customers"), total = rows.reduce((s, c) => s + c.debt, 0);
  draw(el, html`<div class="bar"><h1>Qarzdorlar</h1><button class="btn" id="add">Qarz yozish</button></div>
    <p style="margin-bottom:16px">Jami qarz <span class="sum">${som(total)}</span>, <span class="mute">${rows.filter((c) => c.debt).length} mijozda</span></p>
    <div class="tools"><input type="search" id="find" placeholder="Ism, telefon yoki manzil" aria-label="Mijoz qidirish">${seg("only", onlyDebt, [["1", "Qarzi bor"], ["0", "Hamma mijozlar"]])}</div><ul class="list"></ul>`);
  const show = () => {
    const q = $("#find", el).value.trim();
    const found = rows.filter((c) => (onlyDebt === "0" || c.debt) && (matches(q, c.name, c.address) || phoneMatch(q, c.phone)));
    draw($(".list", el), found.length ? found.map((c) => html`<li><a class="row" href="#mijoz-${c.id}"><span><b>${c.name}</b><br><span class="sub">${c.phone}${c.address && ", " + c.address}</span></span><span class="r">${c.debt ? html`<span class="sum">${som(c.debt)}</span><br>${due(c.due_date)}` : html`<span class="mute">Qarzi yo‘q</span>`}</span></a></li>`)
      : html`<li class="empty">${rows.length ? "Bunday mijoz topilmadi." : "Hali qarzdor yo‘q. Daftardagi eski qarzlarni “Qarz yozish” tugmasi bilan kiriting."}</li>`);
  };
  $("#find", el).oninput = show; onSeg(el, "only", (v) => { onlyDebt = v; show(); }); show();
  $("#add", el).onclick = () => debtForm(rows);
}
function debtForm(customers, fixed) {
  const key = newKey();
  let get = () => ({ customer_id: fixed.id });
  const d = sheet(fixed ? `${fixed.name}: qarz qo‘shish` : "Qarz yozish", html`<p class="note">Bu daftardagi eski qarz uchun. Ombordan tovar ayrilmaydi. Hozir tovar berayotgan bo‘lsangiz, “Sotish” bo‘limida “Qarzga”ni tanlang.</p>
    <div id="who"></div>${money("amount", "Qarz summasi, so‘m")}${dateField()}${field("note", "Izoh (nima olgani)")}`, {
    action: "Qarzni yozish", submit: async (f) => {
      await api("debt_add", { key, ...get(), amount: digits(f.amount.value), due_date: f.due_date.value, note: f.note.value });
      toast("Qarz yozildi"); refresh();
    } });
  if (!fixed) get = customerPicker($("#who", d), customers);
}
async function customerView(el, id) {
  const c = await api("customer", { id: +id });
  const open = c.sales.filter((s) => s.debt > 0);
  const what = (s) => s.items ?? (s.note || "Eski qarz");
  const history = [
    ...c.sales.map((s) => ({ at: s.created_at, t: s.kind === "opening" ? "Eski qarz yozildi" : `Sotuv №${s.id}`, sub: what(s), n: som(s.total), sale: s.kind === "sale" && s.id })),
    ...c.payments.map((p) => ({ at: p.created_at, t: "Qarz to‘ladi", sub: `${p.method === "cash" ? "Naqd" : "Karta"}, ${p.user}`, n: "+" + som(p.amount), good: true })),
    ...c.returns.map((r) => ({ at: r.created_at, t: `Vozvrat, sotuv №${r.sale_id}`, sub: r.refund ? `Qaytarilgan pul ${som(r.refund)}` : "Qarzidan ayrildi", n: som(r.total), sale: r.sale_id })),
  ].sort((a, b) => b.at - a.at);
  draw(el, html`<a href="#qarzdorlar">Qarzdorlar ro‘yxati</a><div class="bar" style="margin:12px 0 4px"><h1>${c.name}</h1><button class="btn alt" id="edit">Tahrirlash</button></div>
    <p><a href="tel:${c.phone.replace(/[^+\d]/g, "")}">${c.phone}</a>${c.address && html`<br>${c.address}`}${c.note && html`<br><span class="mute">${c.note}</span>`}</p>
    <div class="debtbox ${c.debt ? "" : "none"}">${c.debt ? html`<p>Hozirgi qarzi</p><p class="big">${num(c.debt)} <small>so‘m</small></p>` : html`<p class="sum">Qarzi yo‘q</p>`}
      <div class="acts">${c.debt > 0 && html`<button class="btn" id="pay">To‘lov olish</button><button class="btn alt" id="sms">SMS matni</button>`}<button class="btn alt" id="more">Eski qarz qo‘shish</button></div></div>
    <div class="cols"><section><h2>To‘lanmagan qarzlar</h2>${open.length ? html`<ul class="list">${open.map((s) => html`<li class="row"><span><b>${what(s)}</b><br><span class="sub">${time(s.created_at)}, jami ${som(s.total)}</span></span><span class="r"><span class="sum">${som(s.debt)}</span><br>${due(s.due_date)}<br><button class="link small" data-due="${s.id}">Muddatni surish</button></span></li>`)}</ul>` : html`<p class="mute" style="padding-top:8px">Hammasi to‘langan.</p>`}</section>
    <section><h2>Tarix</h2><ul class="list">${history.map((h) => { const r = html`<span><b>${h.t}</b><br><span class="sub">${h.sub}<br>${time(h.at)}</span></span><span class="sum ${h.good ? "good" : ""}">${h.n}</span>`; return html`<li>${h.sale ? html`<button class="row" data-sale="${h.sale}">${r}</button>` : html`<div class="row">${r}</div>`}</li>`; })}</ul></section></div>`);
  $("#edit", el).onclick = () => sheet("Mijozni tahrirlash", html`${field("name", "Ism", c.name)}${field("phone", "Telefon", c.phone, 'type="tel"')}${field("address", "Manzil", c.address)}${field("note", "Izoh", c.note)}`, {
    action: "Saqlash", submit: async (f) => { await api("customer_save", { id: c.id, name: f.name.value, phone: f.phone.value, address: f.address.value, note: f.note.value }); toast("Saqlandi"); refresh(); } });
  $("#more", el).onclick = () => debtForm([], c);
  if (c.debt) $("#sms", el).onclick = () => smsSheet(c, open);
  if (c.debt) $("#pay", el).onclick = () => {
    const key = newKey();
    const d = sheet("To‘lov olish", html`<p style="margin-bottom:14px">${c.name}, qarzi <b>${som(c.debt)}</b></p>${money("amount", "Qancha berdi, so‘m", "", html`<div class="chips"><button type="button" id="all">Hammasini to‘ladi</button></div>`)}${seg("method", "cash", PAY)}`, {
      action: "To‘lovni yozish", submit: async (f) => { const r = await api("pay", { key, customer_id: c.id, amount: digits(f.amount.value), method: segValue(f, "method") }); toast(r.left ? `Yozildi. ${som(r.left)} qoldi` : "Yozildi. Qarzi yopildi"); refresh(); } });
    onSeg(d, "method");
    $("#all", d).onclick = (e) => { e.preventDefault(); $("[name=amount]", d).value = num(c.debt); };
  };
  $$("[data-due]", el).forEach((b) => (b.onclick = () => sheet("Muddatni surish", dateField(by(open, b.dataset.due).due_date), {
    action: "Saqlash", submit: async (f) => { await api("debt_due", { sale_id: +b.dataset.due, due_date: f.due_date.value }); toast("Muddat o‘zgardi"); refresh(); } })));
  $$("[data-sale]", el).forEach((b) => (b.onclick = () => saleSheet(+b.dataset.sale)));
}

// Bepul yo‘l: tayyor matn telefonning o‘z SMS ilovasida ochiladi, yuborishni odam bosadi
function smsSheet(c, open) {
  const date = open.map((s) => s.due_date).sort()[0].split("-").reverse().join(".");
  const text = `Assalomu alaykum, ${c.name}! Furabop do'konidan qarzingiz ${num(c.debt)} so'm. Qaytarish sanasi: ${date}.`.replace(/\u00a0/g, " ");
  const d = sheet("SMS matni", html`<p class="chosen" style="margin-bottom:14px">${text}</p><p class="mute small">Telefonda SMS ilovasi tayyor matn bilan ochiladi, yuborishni o‘zingiz bosasiz. SMS sizning tarifingizdan ketadi.</p>
    <div class="foot"><a class="btn" href="sms:${c.phone.replace(/[^+\d]/g, "")}?&body=${encodeURIComponent(text)}">SMS ilovasini ochish</a><button type="button" class="btn alt" id="copy">Matnni nusxalash</button></div>`);
  $("#copy", d).onclick = async () => { try { await navigator.clipboard.writeText(text); toast("Nusxa olindi"); d.close(); } catch { toast("Nusxa olinmadi. Matnni belgilab, ko‘chiring."); } };
}

/* ================= vozvrat ================= */
let returnsTab = "sales";
async function returnsView(el) {
  draw(el, html`<div class="bar"><h1>Vozvrat</h1></div><div class="tools">${seg("tab", returnsTab, [["sales", "Sotuvlar"], ["returns", "Qaytganlar"]])}
    ${returnsTab === "sales" && html`<input type="search" id="find" placeholder="Sotuv raqami, tovar, kod yoki mijoz" aria-label="Sotuv qidirish">`}</div>
    ${returnsTab === "sales" && html`<p class="mute" style="margin-bottom:6px">Qaytgan tovar qaysi sotuvdan ekanini tanlang.</p>`}<ul class="list"></ul><button class="btn alt" id="next" hidden>Yana ko‘rsatish</button>`);
  onSeg(el, "tab", (v) => { returnsTab = v; refresh(); });
  const list = $(".list", el), next = $("#next", el), find = $("#find", el);
  let rows = [], ask = 0;
  const load = async (fresh) => {
    const my = ++ask;
    const r = await api(returnsTab, { q: find?.value ?? "", before: fresh ? null : rows.at(-1).id });
    if (my !== ask) return;
    rows = fresh ? r.rows : [...rows, ...r.rows];
    next.hidden = !r.more;
    draw(list, rows.length ? rows.map(returnsTab === "sales"
      ? (s) => html`<li><button class="row" data-sale="${s.id}"><span><b>${s.items}</b><br><span class="sub">№${s.id}, ${time(s.created_at)}, ${s.seller}${s.customer && ", mijoz " + s.customer}</span></span><span class="r"><span class="sum">${som(s.total)}</span><br>${s.returned ? html`<span class="tag warn">Qaytgan ${num(s.returned)}</span>` : s.debt ? html`<span class="tag">Qarz ${num(s.debt)}</span>` : ""}</span></button></li>`
      : (r) => html`<li><button class="row" data-sale="${r.sale_id}"><span><b>${r.items}</b><br><span class="sub">Sotuv №${r.sale_id}, ${time(r.created_at)}, ${r.user}${r.customer && ", mijoz " + r.customer}</span></span><span class="r"><span class="sum">${som(r.total)}</span><br><span class="small mute">${r.refund ? "Pul qaytdi " + num(r.refund) : "Qarzdan ayrildi"}</span></span></button></li>`)
      : html`<li class="empty">${find?.value ? "Bunday sotuv topilmadi." : returnsTab === "sales" ? "Hali sotuv yo‘q." : "Hali qaytgan tovar yo‘q."}</li>`);
  };
  await load(true);
  let t;
  if (find) find.oninput = () => { clearTimeout(t); t = setTimeout(() => load(true).catch((e) => toast(e.message)), 250); };
  next.onclick = () => load(false).catch((e) => toast(e.message));
  list.onclick = (e) => { const b = e.target.closest("[data-sale]"); if (b) saleSheet(+b.dataset.sale); };
}
async function saleSheet(id) {
  let s;
  try { s = await api("sale", { id }); } catch (e) { return toast(e.message); }
  const d = sheet(`Sotuv №${s.id}`, html`<p class="mute">${time(s.created_at)}, ${s.seller}${s.customer && html`, mijoz <a href="#mijoz-${s.customer_id}" data-close>${s.customer}</a>`}</p>
    <ul class="list">${s.items.map((i) => html`<li class="row"><span><b>${i.name}</b><br><span class="sub">${num(i.qty)} ta × ${som(i.price)}${i.returned > 0 && html`, <span class="bad">${num(i.returned)} ta qaytgan</span>`}</span></span><span class="sum">${som(i.qty * i.price)}</span></li>`)}</ul>
    <div class="total"><span>Jami</span><strong>${som(s.total)}</strong></div>
    <p>${s.paid ? `${s.method === "cash" ? "Naqd" : "Karta"} to‘langan: ${som(s.paid)}` : "Hammasi qarzga berilgan"}</p>${s.debt > 0 && html`<p class="bad">Shu sotuvdan qolgan qarz: ${som(s.debt)}</p>`}
    ${s.returns.map((r) => html`<p class="mute small">${time(r.created_at)} vozvrat ${som(r.total)}, ${r.user}</p>`)}
    <div class="foot">${s.items.some((i) => i.returned < i.qty) && html`<button type="button" class="btn" id="ret">Vozvrat qilish</button>`}<button type="button" class="btn alt" id="check">Chek chiqarish</button></div>`);
  $("#check", d).onclick = () => { d.close(); printSale(s.id); };
  const b = $("#ret", d);
  if (b) b.onclick = () => { d.close(); returnSheet(s); };
}
function returnSheet(s) {
  const key = newKey(), left = s.items.filter((i) => i.returned < i.qty);
  const d = sheet("Vozvrat qilish", html`<p class="mute">Sotuv №${s.id}. Nechta qaytganini belgilang.</p>
    ${left.map((i) => html`<div class="line" data-i="${i.id}"><span><b>${i.name}</b><br><span class="small mute">${som(i.price)}, ko‘pi bilan ${num(i.qty - i.returned)} ta</span></span>
      <span class="step"><button type="button" class="alt" data-d="-1" aria-label="Kamaytirish">−</button><input inputmode="numeric" value="0" aria-label="${i.name}: nechta qaytdi"><button type="button" data-d="1" aria-label="Ko‘paytirish">+</button></span></div>`)}
    <div id="sum" style="padding-top:16px"></div><div id="how" hidden style="margin-top:10px">${seg("method", s.method, [["cash", "Naqd qaytaramiz"], ["card", "Kartaga"]])}</div>`, {
    action: "Vozvratni yozish", submit: async (f) => {
      const items = pick().filter((x) => x.qty);
      if (!items.length) throw new Error("Nechta qaytganini belgilang.");
      const r = await api("return_goods", { key, sale_id: s.id, items, method: segValue(f, "method") });
      toast(r.refund ? `Yozildi. Mijozga ${som(r.refund)} qaytaring` : "Yozildi. Qarzidan ayrildi"); refresh();
    } });
  onSeg(d, "method");
  const pick = () => $$("[data-i]", d).map((r) => ({ id: +r.dataset.i, qty: digits($("input", r).value) }));
  const show = () => {
    const total = pick().reduce((t, x) => t + x.qty * by(left, x.id).price, 0), debt = Math.min(total, s.customer_debt);
    $("#how", d).hidden = total - debt <= 0;
    draw($("#sum", d), total ? html`${debt > 0 && html`<p>Qarzidan ayriladi: <b>${som(debt)}</b></p>`}<p>Mijozga qaytariladigan pul: <b>${som(total - debt)}</b></p>` : "");
  };
  const set = (r, n) => { const i = by(left, r.dataset.i); $("input", r).value = Math.max(0, Math.min(i.qty - i.returned, n)); show(); };
  d.addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (b) { const r = b.closest("[data-i]"); set(r, digits($("input", r).value) + +b.dataset.d); } });
  d.addEventListener("change", (e) => { const r = e.target.closest("[data-i]"); if (r) set(r, digits(e.target.value)); });
}

/* ================= zametka ================= */
async function notesView(el) {
  const rows = await api("notes");
  let key = newKey();
  draw(el, html`<div class="bar"><h1>Zametka</h1></div>
    <form class="write" novalidate><textarea name="text" maxlength="2000" placeholder="Nimani yozib qo‘yamiz?" aria-label="Yangi zametka"></textarea><button class="btn" type="submit">Yozib qo‘yish</button></form>
    ${rows.length > 5 && html`<div class="tools"><input type="search" id="find" placeholder="Zametkadan qidirish" aria-label="Zametkadan qidirish"></div>`}<div id="out"></div>`);
  const form = $("form", el), find = $("#find", el);
  const show = () => {
    const found = rows.filter((n) => matches(find?.value.trim() ?? "", n.text));
    draw($("#out", el), found.length ? html`<div class="notes">${found.map((n) => html`<article class="notecard ${n.done ? "done" : ""}" data-n="${n.id}"><p>${n.text}</p><p class="mute small" style="margin-top:8px">${time(n.created_at)}</p>
      <div class="acts"><button class="link small" data-a="done">${n.done ? "Qaytarish" : "Bajarildi"}</button><button class="link small" data-a="edit">Tahrirlash</button><button class="link small bad" data-a="remove">O‘chirish</button></div></article>`)}</div>`
      : html`<p class="mute">${rows.length ? "Bunday zametka topilmadi." : "Hali zametka yo‘q. Yozganlaringizni faqat o‘zingiz ko‘rasiz."}</p>`);
  };
  if (find) find.oninput = show;
  show();
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    busy(form, async () => { await api("note_save", { key, text: form.text.value }); toast("Yozib qo‘yildi"); await refresh(); });
  });
  const ACT = {
    done: async (n) => { try { await api("note_done", { id: n.id, done: !n.done }); n.done = n.done ? 0 : 1; rows.sort((a, b) => a.done - b.done || b.id - a.id); show(); } catch (e) { toast(e.message); } },
    edit: (n) => sheet("Zametkani tahrirlash", html`<textarea name="text" maxlength="2000" rows="7" aria-label="Zametka">${n.text}</textarea>`, {
      action: "Saqlash", submit: async (f) => { await api("note_save", { id: n.id, text: f.text.value }); n.text = f.text.value.trim(); show(); toast("Saqlandi"); } }),
    remove: (n) => sheet("Zametkani o‘chirish", html`<p>Bu zametka butunlay o‘chadi, qaytarib bo‘lmaydi.</p>`, {
      action: "O‘chirish", risk: true, submit: async () => { await api("note_remove", { id: n.id }); rows.splice(rows.indexOf(n), 1); show(); toast("O‘chirildi"); } }),
  };
  $("#out", el).onclick = (e) => { const b = e.target.closest("[data-a]"); if (b) ACT[b.dataset.a](by(rows, b.closest("[data-n]").dataset.n)); };
}

/* ================= sozlamalar ================= */
async function settingsView(el) {
  const [users, shop] = isOwner() ? await Promise.all([api("users"), api("shop")]) : [[]];
  const sellers = users.filter((u) => u.role === "seller");
  draw(el, html`<div class="bar"><h1>Sozlamalar</h1></div><div class="cols">
    ${isOwner() && html`<section><div class="bar"><h2>Sotuvchilar</h2><button class="btn" id="add">Sotuvchi qo‘shish</button></div>
      ${sellers.length ? html`<ul class="list">${sellers.map((u) => html`<li><button class="row" data-u="${u.id}"><span><b>${u.name}</b><br><span class="sub">Login: ${u.login}, ${num(u.sales)} ta sotuv</span></span>${u.active ? html`<span class="tag">Ishlayapti</span>` : html`<span class="tag bad">Bloklangan</span>`}</button></li>`)}</ul>` : html`<p class="mute">Hozircha faqat siz kirasiz. Sotuvchi qo‘shsangiz, u o‘z logini bilan kiradi, kelish narxi va foydani ko‘rmaydi.</p>`}</section>
    <section><h2>Excel’ga yuklash</h2><p class="mute" style="margin:8px 0 14px">Tovarlar, sotuvlar, qarzlar, to‘lovlar va vozvratlar bitta faylda. Haftada bir marta yuklab, saqlab qo‘ying.</p><button class="btn alt" id="xls">Excel faylni yuklash</button></section>`}
    <section><h2>Ko‘rinish</h2><p class="mute" style="margin:8px 0 14px">Avto tanlansa, telefon yoki kompyuter sozlamasiga qaraydi.</p><div class="tools">${seg("theme", theme.mode, [["auto", "Avto"], ["day", "Kunduzgi"], ["night", "Tungi"]])}</div></section>
    ${isOwner() && html`<section><h2>Chek ma’lumotlari</h2><p class="mute" style="margin:8px 0 14px">${[shop.address, shop.phone, shop.note].filter(Boolean).join(". ") || "Chekda faqat do‘kon nomi chiqadi."}</p><button class="btn alt" id="shop">O‘zgartirish</button></section>`}
    <section><h2>Mening hisobim</h2><p style="margin:8px 0 14px">${me.name} <span class="mute">(${isOwner() ? "do‘kon egasi" : "sotuvchi"}, login: ${me.login})</span></p>
      <div class="tools"><button class="btn alt" id="pass">Parolni almashtirish</button><button class="btn risk" id="out">Chiqish</button></div></section>
    ${demo && html`<section><h2>Namuna ma’lumotlar</h2><p class="mute" style="margin:8px 0 14px">Kiritganlaringiz faqat shu brauzerda turadi.</p><button class="btn alt" id="reset">Namunani boshidan boshlash</button></section>`}</div>`);
  $("#out", el).onclick = logout;
  onSeg(el, "theme", (v) => theme.set(v));
  $("#pass", el).onclick = () => sheet("Parolni almashtirish", html`${field("old", "Hozirgi parol", "", 'type="password" autocomplete="current-password"')}${field("password", "Yangi parol (kamida 8 ta belgi)", "", 'type="password" autocomplete="new-password"')}`, {
    action: "Almashtirish", submit: async (f) => { await api("my_password", { old: f.old.value, password: f.password.value }); toast("Parol almashdi"); } });
  if (demo) $("#reset", el).onclick = () => { demo.reset(); loginPage(); };
  if (!isOwner()) return;
  $("#shop", el).onclick = () => sheet("Chek ma’lumotlari", html`${field("phone", "Do‘kon telefoni", shop.phone, 'type="tel"')}${field("address", "Do‘kon manzili", shop.address)}${field("note", "Chek ostidagi yozuv", shop.note)}`, {
    action: "Saqlash", submit: async (f) => { await api("shop_save", { phone: f.phone.value, address: f.address.value, note: f.note.value }); toast("Saqlandi"); refresh(); } });
  $("#xls", el).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await download(); toast("Excel fayl tayyor"); } catch (x) { toast(x.message); } finally { b.disabled = false; }
  };
  $("#add", el).onclick = () => sheet("Sotuvchi qo‘shish", html`${field("name", "Ismi")}${field("login", "Login (lotin harflarida)", "", 'autocapitalize="none" spellcheck="false"')}${field("password", "Parol (kamida 8 ta belgi)", "", 'autocapitalize="none" spellcheck="false"')}<p class="mute small">Login va parolni sotuvchiga o‘zingiz aytasiz.</p>`, {
    action: "Qo‘shish", submit: async (f) => { await api("user_add", { name: f.name.value, login: f.login.value, password: f.password.value }); toast("Sotuvchi qo‘shildi"); refresh(); } });
  $$("[data-u]", el).forEach((b) => (b.onclick = () => {
    const u = by(sellers, b.dataset.u);
    const d = sheet(u.name, html`<p class="mute">${u.active ? "Bloklasangiz, darrov paneldan chiqib ketadi. Eski sotuvlari saqlanib qoladi." : "Hozir panelga kira olmaydi."}</p>
      <div class="foot" style="display:grid"><button type="button" class="btn alt" data-a="pass">Yangi parol qo‘yish</button><button type="button" class="btn ${u.active ? "risk" : ""}" data-a="block">${u.active ? "Bloklash" : "Blokdan chiqarish"}</button></div>`);
    $("[data-a=pass]", d).onclick = () => { d.close(); sheet(`${u.name}: yangi parol`, field("password", "Yangi parol (kamida 8 ta belgi)", "", 'autocapitalize="none" spellcheck="false"'), { action: "Saqlash", submit: async (f) => { await api("user_password", { id: u.id, password: f.password.value }); toast("Parol almashdi"); } }); };
    $("[data-a=block]", d).onclick = async () => { try { await api("user_active", { id: u.id, active: !u.active }); d.close(); toast(u.active ? "Bloklandi" : "Blokdan chiqarildi"); refresh(); } catch (e) { toast(e.message); } };
  }));
}

/* ================= boshlash ================= */
try { me = await api("me"); } catch (e) { loginPage(e.message); }
if (me) shell(); else if (!$(".login")) loginPage();
