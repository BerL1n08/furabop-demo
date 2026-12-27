// Mijozga ko‘rsatiladigan demo: tovarlar do‘kondagidek, odamlar, savdo va kelish narxlari o‘ylab topilgan.
import { goods } from "./tovarlar.js";
export const codes = [];
export function seed(ctx, call, pass) {
  const end = ctx.now(), DAY = 86400e3, TZ = 5 * 3600e3, today0 = Math.floor((end + TZ) / DAY) * DAY - TZ;
  let t = end - 15 * DAY, k = 0, rnd = 11;
  const r = (n) => (rnd = (rnd * 16807) % 2147483647) % n;
  const c = { ...ctx, now: () => t };
  const key = () => "namuna-" + String(++k).padStart(12, "0");
  const plus = (n) => new Date(t + TZ + n * DAY).toISOString().slice(0, 10);
  const owner = { role: "owner", id: ctx.db.run("INSERT INTO users(name,login,role,pass_hash,created_at) VALUES('Do‘kon egasi','egasi','owner',?,?)", [ctx.hash(pass), t]) };
  const seller = { role: "seller", id: call(c, owner, "user_add", { name: "Sardor", login: "sotuvchi", password: pass }).id };

  // tovarlar tartibi: 0 akkumulyator, 1 lampa, 2 o‘t o‘chirgich, 3 monitor, 4 LED lenta, 5 bolt
  const plan = []; // { d, i, items: [[tovar, soni]] }
  for (let d = 13; d >= 0; d--) for (let i = 0, n = 2 + r(3); i < n; i++) {
    const a = [0, 1, 1, 2, 2, 4, 5, 5][r(8)], b = [1, 5, 2, 1][r(4)], qty = (g) => (g === 5 ? 20 + 10 * r(7) : g === 1 ? 1 + r(3) : 1);
    plan.push({ d, i, n, items: [...new Set(r(2) ? [a] : [a, b])].map((g) => [g, qty(g)]) });
  }
  plan.find((s) => s.d === 8).items = [[3, 1]];
  plan.find((s) => s.d === 2).items = [[3, 1], [1, 2]];
  const L = {
    12: { supplier: { name: "Andijon akkumulyator", region: "Andijon viloyati", phone: "+998 90 000 21 21" }, items: [[0, 10]], method: "cash", part: 1 },
    9: { supplier: { name: "Samarqand avto", region: "Samarqand viloyati", phone: "+998 93 000 31 31" }, items: [[1, 20], [2, 10]], method: "transfer", part: 0.5, due: 14 },
    6: { supplier: { name: "Navoiy metiz", region: "Navoiy viloyati", phone: "+998 97 000 41 41" }, items: [[5, 1000]], method: "card", part: 1 },
    4: { supplier: { name: "Toshkent elektronika", region: "Toshkent shahri", phone: "+998 99 000 51 51" }, items: [[3, 2]], method: "cash", part: 0, due: 9 },
  };
  // Oxirida qoldiq do‘kondagi songa teng chiqishi uchun boshlang‘ich son hisoblanadi
  const first = goods.map((g) => g.stock);
  for (const s of plan) for (const [g, q] of s.items) first[g] += q;
  for (const l of Object.values(L)) for (const [g, q] of l.items) first[g] -= q;
  const P = goods.map((g, i) => call(c, owner, "product_save", { name: g.name, code: g.code, cost: g.cost, price: g.price, low_stock: g.low, stock: first[i], photo: g.jpeg ?? undefined }).id);
  const M = [["Aziz Karimov", "+998 90 000 11 22", "Chilonzor"], ["Dilshod Rahimov", "+998 93 000 33 44", "Yunusobod"], ["Bekzod Tursunov", "+998 97 000 55 66", "Sergeli"]]
    .map(([name, phone, address]) => call(c, owner, "customer_save", { name, phone, address }).id);
  call(c, owner, "debt_add", { key: key(), customer_id: M[2], amount: 1500000, due_date: plus(14), note: "Daftardan: akkumulyator" });

  for (let d = 13; d >= 0; d--) {
    if (L[d]) {
      t = today0 - d * DAY + 8 * 3600e3;
      const { items, part, due, ...l } = L[d], total = items.reduce((s, [g, q]) => s + goods[g].cost * q, 0);
      call(c, owner, "load_save", { ...l, key: key(), items: items.map(([g, qty]) => ({ id: P[g], cost: goods[g].cost, qty })), paid: total * part, due_date: due && plus(due) });
    }
    for (const s of plan.filter((x) => x.d === d)) {
      t = d ? today0 - d * DAY + (9 + s.i * 2.3) * 3600e3 : today0 + ((end - today0) * (s.i + 1)) / (s.n + 1);
      const items = s.items.map(([g, qty]) => ({ id: P[g], qty, price: goods[g].price })), total = items.reduce((x, i) => x + i.qty * i.price, 0);
      const debt = s.i === 0 && { 8: [0, 12], 2: [1, 9] }[d];
      call(c, r(3) ? seller : owner, "sell", { key: key(), items, method: r(3) ? "cash" : "card", paid: debt ? Math.floor(total / 3000) * 1000 : total, ...(debt && { customer_id: M[debt[0]], due_date: plus(debt[1]) }) });
    }
    if (d === 3) call(c, owner, "supplier_pay", { key: key(), supplier_id: 2, amount: 1000000, method: "transfer" });
    if (d === 2) call(c, seller, "pay", { key: key(), customer_id: M[2], amount: 500000, method: "cash" });
  }
  // Tasdiq kutayotgan yuk va zametkalar
  t = end - 60e3;
  const photo = call(c, seller, "load_photo_add", { jpeg: goods[0].jpeg }).id;
  call(c, seller, "arrival_save", { key: key(), supplier_id: 1, items: [{ id: P[0], qty: 6 }, { name: "Shlang 10 m", qty: 20 }], note: "Isuzu, haydovchi Rustam", photos: [photo] });
  for (const text of ["Navoiy metizga qo‘ng‘iroq qilish:\nBolt 24 bormi, narxi qancha", "Dushanba kuni sanoq"]) call(c, owner, "note_save", { key: key(), text });
}
