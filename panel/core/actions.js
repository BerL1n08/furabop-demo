// Panelning butun hisob-kitobi. Server ham, ko‘rish uchun demo ham shu faylni ishlatadi.
// ctx: { db, now(), hash(parol), verify(parol, hash) }

export class AppError extends Error {}
const fail = (m) => { throw new AppError(m); };

const TZ = 5 * 3600e3; // Toshkent, UTC+5, yozgi vaqt yo‘q
const DAY = 86400e3;
export const dayOf = (ms) => new Date(ms + TZ).toISOString().slice(0, 10);
const dayStart = (ms) => Math.floor((ms + TZ) / DAY) * DAY - TZ;

/* ---------- kiruvchi qiymatlarni tekshirish ---------- */
const MAX = 1e12;
const int = (v, what, min = 0, max = MAX) => {
  if (!Number.isSafeInteger(v) || v < min || v > max) fail(`${what}: noto‘g‘ri son kiritildi.`);
  return v;
};
const id = (v) => int(v, "Tanlov", 1, Number.MAX_SAFE_INTEGER);
const str = (v, what, max = 120, required = true) => {
  v = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (required && !v) fail(`${what} kiritilmagan.`);
  if (v.length > max) fail(`${what} juda uzun (${max} belgigacha).`);
  return v;
};
// Zametkada qatorlar saqlanadi
const lines = (v) => {
  v = typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "";
  if (!v) fail("Zametka bo‘sh. Biror narsa yozing.");
  if (v.length > 2000) fail("Zametka juda uzun (2000 belgigacha).");
  return v;
};
const method = (v) => (v === "cash" || v === "card" ? v : fail("To‘lov turini tanlang: naqd yoki karta."));
const key = (v) => (typeof v === "string" && /^[\w-]{16,64}$/.test(v) ? v : fail("So‘rov noto‘g‘ri. Sahifani yangilang."));
// Yetkazib beruvchiga pul ko‘chirish ham mumkin
const outMethod = (v) => (["cash", "card", "transfer"].includes(v) ? v : fail("To‘lov turini tanlang: naqd, karta yoki pul ko‘chirish."));
const date = (v, message = "Qaytarish sanasini tanlang.") => {
  const ok = typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
  return ok ? v : fail(message);
};
const login = (v) => {
  v = str(v, "Login", 32).toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(v)) fail("Login kamida 3 ta belgi: lotin harflari, raqam, nuqta yoki chiziqcha.");
  return v;
};
const password = (v) => {
  if (typeof v !== "string" || v.length < 8) fail("Parol kamida 8 ta belgi bo‘lsin.");
  if (v.length > 128) fail("Parol juda uzun.");
  return v;
};

/* ---------- umumiy yordamchilar ---------- */
const customerDebt = (db, cid) => db.get("SELECT COALESCE(SUM(debt),0) d FROM sales WHERE customer_id=?", [cid]).d;

const supplierDebt = (db, sid) => db.get("SELECT COALESCE(SUM(debt),0) d FROM loads WHERE supplier_id=?", [sid]).d;

// Pulni qarzlarga taqsimlaydi: avval firstSale, keyin muddati eng yaqini.
function closeDebts(db, cid, amount, ref, firstSale = 0) {
  const open = db.all("SELECT id,debt FROM sales WHERE customer_id=? AND debt>0 ORDER BY (id=?) DESC, due_date, id", [cid, firstSale]);
  let left = amount;
  for (const s of open) {
    if (!left) break;
    const part = Math.min(left, s.debt);
    db.run("UPDATE sales SET debt=debt-? WHERE id=?", [part, s.id]);
    db.run("INSERT INTO debt_allocs(sale_id,payment_id,return_id,amount) VALUES(?,?,?,?)", [s.id, ref.payment ?? null, ref.return ?? null, part]);
    left -= part;
  }
  return amount - left;
}
const move = (ctx, u, pid, delta, reason, ref = null) =>
  ctx.db.run("INSERT INTO stock_moves(product_id,delta,reason,ref_id,user_id,created_at) VALUES(?,?,?,?,?,?)", [pid, delta, reason, ref, u.id, ctx.now()]);

function newCustomer(ctx, c) {
  return ctx.db.run("INSERT INTO customers(name,phone,address,note,created_at) VALUES(?,?,?,?,?)", [
    str(c?.name, "Ism"), str(c?.phone, "Telefon", 40), str(c?.address, "Manzil", 200, false), str(c?.note, "Izoh", 300, false), ctx.now(),
  ]);
}
const pickCustomer = (ctx, a) => {
  if (a.customer) return newCustomer(ctx, a.customer);
  const c = ctx.db.get("SELECT id FROM customers WHERE id=?", [id(a.customer_id ?? 0)]);
  return c ? c.id : fail("Mijoz topilmadi.");
};
const supplierFields = (s) => [str(s?.name, "Yetkazib beruvchi ismi"), str(s?.region, "Viloyat", 60), str(s?.phone, "Telefon", 40, false)];
function pickSupplier(ctx, a) {
  const sid = a.supplier
    ? ctx.db.run("INSERT INTO suppliers(name,region,phone,created_at) VALUES(?,?,?,?)", [...supplierFields(a.supplier), ctx.now()])
    : id(a.supplier_id ?? 0);
  return ctx.db.get("SELECT * FROM suppliers WHERE id=?", [sid]) ?? fail("Yetkazib beruvchi topilmadi.");
}
// Olingan suratlarni yukka bog‘laydi. col: 'arrival_id' yoki 'load_id'
const MAX_PHOTOS = 8;
function attachPhotos(ctx, u, col, ref, photos = []) {
  if (!Array.isArray(photos)) fail("Suratlar noto‘g‘ri kelgan.");
  for (const p of new Set(photos)) {
    const f = ctx.db.get("SELECT id FROM load_photos WHERE id=? AND user_id=? AND arrival_id IS NULL AND load_id IS NULL", [id(p), u.id]) ?? fail("Surat topilmadi. Qaytadan oling.");
    ctx.db.run(`UPDATE load_photos SET ${col}=? WHERE id=?`, [ref, f.id]);
  }
  if (ctx.db.get(`SELECT COUNT(*) n FROM load_photos WHERE ${col}=?`, [ref]).n > MAX_PHOTOS) fail(`Bitta yukka ${MAX_PHOTOS} tagacha surat qo‘yiladi.`);
}
const photoIds = (db, col, ref) => db.all(`SELECT id FROM load_photos WHERE ${col}=? ORDER BY id`, [ref]).map((x) => x.id);
// undefined: tegilmaydi, null: o‘chiriladi, matn: base64 JPEG
function savePhoto(ctx, pid, jpeg) {
  if (jpeg === undefined) return;
  if (jpeg === null) {
    ctx.db.run("DELETE FROM product_photos WHERE product_id=?", [pid]);
    ctx.db.run("UPDATE products SET photo=0 WHERE id=?", [pid]);
    return;
  }
  if (typeof jpeg !== "string" || jpeg.length > 400e3 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(jpeg)) fail("Rasm to‘g‘ri kelmadi. Boshqa rasm tanlang.");
  ctx.db.run("INSERT INTO product_photos(product_id,jpeg) VALUES(?,?) ON CONFLICT(product_id) DO UPDATE SET jpeg=excluded.jpeg", [pid, jpeg]);
  ctx.db.run("UPDATE products SET photo=? WHERE id=?", [ctx.now(), pid]);
}
const getProduct = (db, pid) => db.get("SELECT * FROM products WHERE id=? AND active=1", [id(pid)]) ?? fail("Tovar topilmadi. U o‘chirilgan bo‘lishi mumkin.");

const ownNote = (db, u, nid) => db.get("SELECT id FROM notes WHERE id=? AND user_id=?", [id(nid), u.id]) ?? fail("Zametka topilmadi.");

const PAGE = 50;
const page = (rows) => ({ rows: rows.slice(0, PAGE), more: rows.length > PAGE });
const before = (v) => (v == null ? Number.MAX_SAFE_INTEGER : id(v));

/* ---------- amallar ---------- */
const any = (fn) => ({ fn });
const owner = (fn) => ({ fn, owner: true });

export const ACTIONS = {
  dashboard: any(({ db, now }, u, { days = 1 }) => {
    if (![1, 7, 30].includes(days)) days = 1;
    const isOwner = u.role === "owner";
    const today = dayStart(now());
    const from = today - (days - 1) * DAY;
    // Sotuvchi faqat o‘z savdosini ko‘radi
    const mine = isOwner ? "" : " AND user_id=" + Number(u.id);
    const s = db.get(`SELECT COALESCE(SUM(total),0) total, COUNT(*) n FROM sales WHERE kind='sale' AND created_at>=?${mine}`, [from]);
    const r = db.get(`SELECT COALESCE(SUM(total),0) total, COALESCE(SUM(cost_total),0) cost, COUNT(*) n FROM returns WHERE created_at>=?${mine}`, [from]);
    const cash = { cash: 0, card: 0 };
    for (const x of db.all(`
      SELECT method, SUM(a) a FROM (
        SELECT method, paid a FROM sales WHERE kind='sale' AND created_at>=?${mine}
        UNION ALL SELECT method, amount FROM payments WHERE created_at>=?${mine}
        UNION ALL SELECT method, -refund FROM returns WHERE created_at>=?${mine}
      ) GROUP BY method`, [from, from, from])) cash[x.method] = x.a;

    const chartFrom = today - 13 * DAY;
    const byDay = new Map();
    for (let i = 0; i < 14; i++) byDay.set(dayOf(chartFrom + i * DAY), 0);
    for (const x of db.all(`
      SELECT date((created_at+${TZ})/1000,'unixepoch') d, SUM(t) t FROM (
        SELECT created_at, total t FROM sales WHERE kind='sale' AND created_at>=?${mine}
        UNION ALL SELECT created_at, -total FROM returns WHERE created_at>=?${mine}
      ) GROUP BY d`, [chartFrom, chartFrom])) byDay.set(x.d, x.t);

    const day = dayOf(now());
    const out = {
      days, today: day,
      sales: s.total - r.total, sales_count: s.n, returns: r.total, returns_count: r.n,
      cash: cash.cash, card: cash.card,
      chart: [...byDay].map(([d, total]) => ({ day: d, total })),
      debt: db.get("SELECT COALESCE(SUM(debt),0) total, COUNT(DISTINCT customer_id) n FROM sales WHERE debt>0"),
      overdue: db.all(`SELECT c.id, c.name, c.phone, SUM(s.debt) debt, MIN(s.due_date) due_date FROM sales s JOIN customers c ON c.id=s.customer_id
        WHERE s.debt>0 AND s.due_date<=? GROUP BY c.id ORDER BY due_date LIMIT 20`, [day]),
      low: db.all("SELECT id,name,stock,low_stock FROM products WHERE active=1 AND stock<=low_stock ORDER BY stock, name LIMIT 20"),
    };
    if (isOwner) {
      const cost = db.get("SELECT COALESCE(SUM(i.cost*i.qty),0) c FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.created_at>=?", [from]).c;
      out.profit = s.total - cost - (r.total - r.cost);
      out.stock_value = db.get("SELECT COALESCE(SUM(cost*stock),0) v FROM products WHERE active=1").v;
      out.sellers = db.all(`SELECT u.name, COUNT(*) n, SUM(s.total) total FROM sales s JOIN users u ON u.id=s.user_id
        WHERE s.kind='sale' AND s.created_at>=? GROUP BY u.id ORDER BY total DESC`, [from]);
    }
    return out;
  }),

  /* --- tovarlar --- */
  products: any(({ db }, u) => {
    const cols = u.role === "owner" ? "id,code,name,cost,price,stock,low_stock,photo" : "id,code,name,price,stock,low_stock,photo";
    return db.all(`SELECT ${cols} FROM products WHERE active=1 ORDER BY name COLLATE NOCASE`);
  }),
  product_save: owner((ctx, u, a) => {
    const { db } = ctx;
    const name = str(a.name, "Tovar nomi");
    const cost = int(a.cost, "Kelish narxi"), price = int(a.price, "Sotish narxi", 1), low = int(a.low_stock, "Kam qolganda ogohlantirish", 0, 1e6);
    const dup = db.get("SELECT id FROM products WHERE active=1 AND name=? COLLATE NOCASE AND id<>?", [name, a.id ?? 0]);
    if (dup) fail(`“${name}” nomli tovar allaqachon bor.`);
    const code = str(a.code, "Mahsulot kodi", 64, false).replace(/\s/g, "").toUpperCase();
    const same = code && db.get("SELECT name FROM products WHERE code=? AND id<>?", [code, a.id ?? 0]);
    if (same) fail(`Bu kod “${same.name}” tovarida turibdi.`);
    if (a.id) {
      getProduct(db, a.id);
      db.run("UPDATE products SET code=?,name=?,cost=?,price=?,low_stock=? WHERE id=?", [code, name, cost, price, low, a.id]);
      savePhoto(ctx, a.id, a.photo);
      return { id: a.id };
    }
    const stock = int(a.stock ?? 0, "Soni", 0, 1e6);
    const pid = db.run("INSERT INTO products(code,name,cost,price,stock,low_stock,created_at) VALUES(?,?,?,?,?,?,?)", [code, name, cost, price, stock, low, ctx.now()]);
    if (stock) move(ctx, u, pid, stock, "intake");
    savePhoto(ctx, pid, a.photo);
    return { id: pid };
  }),
  // Yangi kelgan tovar: qoldiqqa qo‘shiladi. seen_stock ikki marta bosishdan himoya qiladi.
  product_intake: owner((ctx, u, a) => {
    const p = getProduct(ctx.db, a.id);
    const qty = int(a.qty, "Kelgan soni", 1, 1e6), cost = int(a.cost, "Kelish narxi");
    if (a.seen_stock !== p.stock) fail(`Qoldiq o‘zgargan: hozir ${p.stock} ta. Tekshirib, qaytadan saqlang.`);
    ctx.db.run("UPDATE products SET stock=stock+?, cost=? WHERE id=?", [qty, cost, p.id]);
    move(ctx, u, p.id, qty, "intake");
    return { stock: p.stock + qty };
  }),
  // Sanoqdan keyin haqiqiy qoldiqni yozish
  product_correct: owner((ctx, u, a) => {
    const p = getProduct(ctx.db, a.id);
    const stock = int(a.stock, "Haqiqiy qoldiq", 0, 1e6);
    if (a.seen_stock !== p.stock) fail(`Qoldiq o‘zgargan: hozir ${p.stock} ta. Tekshirib, qaytadan saqlang.`);
    if (stock !== p.stock) {
      ctx.db.run("UPDATE products SET stock=? WHERE id=?", [stock, p.id]);
      move(ctx, u, p.id, stock - p.stock, "correction");
    }
    return { stock };
  }),
  product_moves: owner(({ db }, u, a) =>
    db.all("SELECT m.delta,m.reason,m.created_at,u.name user FROM stock_moves m JOIN users u ON u.id=m.user_id WHERE m.product_id=? ORDER BY m.id DESC LIMIT 30", [id(a.id)])),
  product_remove: owner(({ db }, u, a) => {
    const p = getProduct(db, a.id);
    if (p.stock > 0) fail(`Omborda hali ${p.stock} ta bor. Avval qoldiqni 0 qiling.`);
    db.run("UPDATE products SET active=0, code='' WHERE id=?", [p.id]);
    return {};
  }),

  /* --- sotuv --- */
  sell: any((ctx, u, a) => {
    const { db } = ctx;
    const old = db.get("SELECT id,total,debt FROM sales WHERE key=?", [key(a.key)]);
    if (old) return old; // ikki marta bosilgan
    if (!Array.isArray(a.items) || !a.items.length) fail("Savat bo‘sh. Tovar tanlang.");
    if (a.items.length > 200) fail("Bitta sotuvda 200 xil tovardan ko‘p bo‘lmaydi.");
    const seen = new Set();
    let total = 0;
    const lines = a.items.map((it) => {
      const p = getProduct(db, it.id);
      if (seen.has(p.id)) fail("Bir tovar savatda ikki marta turibdi.");
      seen.add(p.id);
      const qty = int(it.qty, `${p.name} soni`, 1, 1e6);
      const price = int(it.price, `${p.name} narxi`, 1);
      if (price !== p.price && u.role !== "owner") fail(`${p.name} narxi o‘zgargan: hozir ${p.price} so‘m. Savatni yangilang.`);
      if (qty > p.stock) fail(p.stock ? `${p.name}: omborda faqat ${p.stock} ta bor.` : `${p.name} omborda qolmagan.`);
      total += qty * price;
      return { p, qty, price };
    });
    int(total, "Jami summa", 1);
    const paid = int(a.paid, "To‘langan summa");
    if (paid > total) fail("To‘langan summa jamidan ko‘p.");
    const debt = total - paid;
    const cid = debt || a.customer_id || a.customer ? pickCustomer(ctx, a) : null;
    const due = debt ? date(a.due_date) : null;
    if (due && due < dayOf(ctx.now())) fail("Qaytarish sanasi o‘tib ketgan kun bo‘lmasin.");
    const sid = db.run("INSERT INTO sales(key,user_id,customer_id,total,paid,method,debt,due_date,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
      [a.key, u.id, cid, total, paid, method(a.method), debt, due, ctx.now()]);
    for (const { p, qty, price } of lines) {
      db.run("INSERT INTO sale_items(sale_id,product_id,name,qty,price,cost) VALUES(?,?,?,?,?,?)", [sid, p.id, p.name, qty, price, p.cost]);
      db.run("UPDATE products SET stock=stock-? WHERE id=?", [qty, p.id]);
      move(ctx, u, p.id, -qty, "sale", sid);
    }
    return { id: sid, total, debt };
  }),
  sales: any(({ db }, u, a) => {
    const q = str(a.q, "Qidiruv", 60, false);
    const like = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
    return page(db.all(`SELECT s.id,s.total,s.paid,s.debt,s.method,s.created_at,u.name seller,c.name customer,
        (SELECT group_concat(name || ' × ' || qty, ', ') FROM sale_items WHERE sale_id=s.id) items,
        (SELECT COALESCE(SUM(total),0) FROM returns WHERE sale_id=s.id) returned
      FROM sales s JOIN users u ON u.id=s.user_id LEFT JOIN customers c ON c.id=s.customer_id
      WHERE s.kind='sale' AND s.id<? AND (?='' OR CAST(s.id AS TEXT)=? OR c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\'
        OR EXISTS(SELECT 1 FROM sale_items i JOIN products p ON p.id=i.product_id WHERE i.sale_id=s.id AND (i.name LIKE ? ESCAPE '\\' OR p.code=UPPER(?))))
      ORDER BY s.id DESC LIMIT ${PAGE + 1}`, [before(a.before), q, q, like, like, like, q]));
  }),
  sale: any(({ db }, u, a) => {
    const s = db.get(`SELECT s.id,s.kind,s.total,s.paid,s.method,s.debt,s.due_date,s.created_at,s.customer_id,u.name seller,c.name customer
      FROM sales s JOIN users u ON u.id=s.user_id LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=?`, [id(a.id)]) ?? fail("Sotuv topilmadi.");
    s.items = db.all("SELECT id,name,qty,price,returned FROM sale_items WHERE sale_id=? ORDER BY id", [s.id]);
    s.customer_debt = s.customer_id ? customerDebt(db, s.customer_id) : 0;
    s.returns = db.all("SELECT r.id,r.total,r.debt_reduced,r.refund,r.created_at,u.name user FROM returns r JOIN users u ON u.id=r.user_id WHERE r.sale_id=? ORDER BY r.id", [s.id]);
    return s;
  }),

  /* --- vozvrat --- */
  return_goods: any((ctx, u, a) => {
    const { db } = ctx;
    const old = db.get("SELECT id,total,debt_reduced,refund FROM returns WHERE key=?", [key(a.key)]);
    if (old) return old;
    const s = db.get("SELECT * FROM sales WHERE id=? AND kind='sale'", [id(a.sale_id)]) ?? fail("Sotuv topilmadi.");
    if (!Array.isArray(a.items) || !a.items.length) fail("Qaytayotgan tovar sonini kiriting.");
    let total = 0, cost = 0;
    const seen = new Set();
    const lines = a.items.map((it) => {
      const i = db.get("SELECT * FROM sale_items WHERE id=? AND sale_id=?", [id(it.id), s.id]) ?? fail("Bu tovar shu sotuvda yo‘q.");
      if (seen.has(i.id)) fail("Bir tovar ikki marta yozilgan.");
      seen.add(i.id);
      const qty = int(it.qty, `${i.name} soni`, 1, 1e6);
      if (qty > i.qty - i.returned) fail(`${i.name}: ko‘pi bilan ${i.qty - i.returned} ta qaytarish mumkin.`);
      total += qty * i.price; cost += qty * i.cost;
      return { i, qty };
    });
    const reduce = s.customer_id ? Math.min(total, customerDebt(db, s.customer_id)) : 0;
    const rid = db.run("INSERT INTO returns(key,sale_id,user_id,total,cost_total,debt_reduced,refund,method,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
      [a.key, s.id, u.id, total, cost, reduce, total - reduce, method(a.method), ctx.now()]);
    if (reduce) closeDebts(db, s.customer_id, reduce, { return: rid }, s.id);
    for (const { i, qty } of lines) {
      db.run("INSERT INTO return_items(return_id,sale_item_id,qty) VALUES(?,?,?)", [rid, i.id, qty]);
      db.run("UPDATE sale_items SET returned=returned+? WHERE id=?", [qty, i.id]);
      db.run("UPDATE products SET stock=stock+?, active=1 WHERE id=?", [qty, i.product_id]);
      move(ctx, u, i.product_id, qty, "return", rid);
    }
    return { id: rid, total, debt_reduced: reduce, refund: total - reduce };
  }),
  returns: any(({ db }, u, a) => page(db.all(`SELECT r.id,r.sale_id,r.total,r.debt_reduced,r.refund,r.created_at,u.name user,c.name customer,
      (SELECT group_concat(i.name || ' × ' || ri.qty, ', ') FROM return_items ri JOIN sale_items i ON i.id=ri.sale_item_id WHERE ri.return_id=r.id) items
    FROM returns r JOIN users u ON u.id=r.user_id JOIN sales s ON s.id=r.sale_id LEFT JOIN customers c ON c.id=s.customer_id
    WHERE r.id<? ORDER BY r.id DESC LIMIT ${PAGE + 1}`, [before(a.before)]))),

  /* --- qarzdorlar --- */
  customers: any(({ db }) => db.all(`SELECT c.id,c.name,c.phone,c.address, COALESCE(SUM(s.debt),0) debt,
      MIN(CASE WHEN s.debt>0 THEN s.due_date END) due_date
    FROM customers c LEFT JOIN sales s ON s.customer_id=c.id GROUP BY c.id ORDER BY (COALESCE(SUM(s.debt),0)>0) DESC, due_date, c.name COLLATE NOCASE`)),
  customer: any(({ db }, u, a) => {
    const c = db.get("SELECT * FROM customers WHERE id=?", [id(a.id)]) ?? fail("Mijoz topilmadi.");
    c.sales = db.all(`SELECT s.id,s.kind,s.total,s.paid,s.debt,s.due_date,s.note,s.created_at,u.name seller,
        (SELECT group_concat(name || ' × ' || qty, ', ') FROM sale_items WHERE sale_id=s.id) items
      FROM sales s JOIN users u ON u.id=s.user_id WHERE s.customer_id=? ORDER BY (s.debt>0) DESC, s.id DESC LIMIT 200`, [c.id]);
    c.payments = db.all("SELECT p.id,p.amount,p.method,p.created_at,u.name user FROM payments p JOIN users u ON u.id=p.user_id WHERE p.customer_id=? ORDER BY p.id DESC LIMIT 200", [c.id]);
    c.returns = db.all("SELECT r.id,r.sale_id,r.total,r.debt_reduced,r.refund,r.created_at FROM returns r JOIN sales s ON s.id=r.sale_id WHERE s.customer_id=? ORDER BY r.id DESC LIMIT 200", [c.id]);
    c.debt = customerDebt(db, c.id);
    return c;
  }),
  customer_save: any((ctx, u, a) => {
    if (!a.id) return { id: newCustomer(ctx, a) };
    const n = ctx.db.get("SELECT id FROM customers WHERE id=?", [id(a.id)]) ?? fail("Mijoz topilmadi.");
    ctx.db.run("UPDATE customers SET name=?,phone=?,address=?,note=? WHERE id=?",
      [str(a.name, "Ism"), str(a.phone, "Telefon", 40), str(a.address, "Manzil", 200, false), str(a.note, "Izoh", 300, false), n.id]);
    return { id: n.id };
  }),
  // Daftardagi eski qarz. Muddati o‘tgan bo‘lishi ham mumkin.
  debt_add: any((ctx, u, a) => {
    const old = ctx.db.get("SELECT id,customer_id FROM sales WHERE key=?", [key(a.key)]);
    if (old) return old;
    const amount = int(a.amount, "Qarz summasi", 1), due = date(a.due_date);
    const note = str(a.note, "Izoh", 300, false);
    const cid = pickCustomer(ctx, a);
    const sid = ctx.db.run("INSERT INTO sales(key,kind,user_id,customer_id,total,paid,method,debt,due_date,note,created_at) VALUES(?,'opening',?,?,?,0,'cash',?,?,?,?)",
      [a.key, u.id, cid, amount, amount, due, note, ctx.now()]);
    return { id: sid, customer_id: cid };
  }),
  debt_due: any(({ db }, u, a) => {
    const s = db.get("SELECT id FROM sales WHERE id=? AND debt>0", [id(a.sale_id)]) ?? fail("Bu qarz yopilgan.");
    db.run("UPDATE sales SET due_date=? WHERE id=?", [date(a.due_date), s.id]);
    return {};
  }),
  pay: any((ctx, u, a) => {
    const { db } = ctx;
    const old = db.get("SELECT id,customer_id FROM payments WHERE key=?", [key(a.key)]);
    if (old) return { id: old.id, left: customerDebt(db, old.customer_id) };
    const cid = id(a.customer_id), debt = customerDebt(db, cid);
    if (!debt) fail("Bu mijozning qarzi yo‘q.");
    const amount = int(a.amount, "To‘lov summasi", 1);
    if (amount > debt) fail(`To‘lov qarzdan ko‘p. Qarzi ${debt} so‘m.`);
    const pid = db.run("INSERT INTO payments(key,customer_id,user_id,amount,method,created_at) VALUES(?,?,?,?,?,?)", [a.key, cid, u.id, amount, method(a.method), ctx.now()]);
    closeDebts(db, cid, amount, { payment: pid });
    return { id: pid, left: debt - amount };
  }),

  /* --- sotuvchi yuk qabul qiladi: narx va qarz ko‘rinmaydi --- */
  supplier_names: any(({ db }) => db.all("SELECT id,name,region FROM suppliers ORDER BY name COLLATE NOCASE")),
  load_photo_add: any((ctx, u, a) => {
    if (typeof a.jpeg !== "string" || a.jpeg.length > 560e3 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(a.jpeg)) fail("Surat to‘g‘ri kelmadi. Qaytadan oling.");
    // Saqlanmay qolgan eski suratlar tozalanadi
    ctx.db.run("DELETE FROM load_photos WHERE arrival_id IS NULL AND load_id IS NULL AND created_at<?", [ctx.now() - DAY]);
    if (ctx.db.get("SELECT COUNT(*) n FROM load_photos WHERE user_id=? AND arrival_id IS NULL AND load_id IS NULL", [u.id]).n >= 40) fail("Saqlanmagan suratlar juda ko‘p. Avval yukni saqlang.");
    return { id: ctx.db.run("INSERT INTO load_photos(user_id,jpeg,created_at) VALUES(?,?,?)", [u.id, a.jpeg, ctx.now()]) };
  }),
  // items: { id, qty } yoki ro‘yxatda yo‘q tovar { name, qty }
  arrival_save: any((ctx, u, a) => {
    const { db } = ctx;
    const old = db.get("SELECT id FROM arrivals WHERE key=?", [key(a.key)]);
    if (old) return old;
    if (!Array.isArray(a.items) || !a.items.length) fail("Yukda tovar yo‘q. Kelgan tovarni tanlang.");
    if (a.items.length > 200) fail("Bitta yukda 200 xil tovardan ko‘p bo‘lmaydi.");
    const seen = new Set();
    const lines = a.items.map((it) => {
      const name = it?.id ? getProduct(db, it.id).name : str(it?.name, "Tovar nomi"), k = name.toLowerCase();
      if (seen.has(k)) fail("Bir tovar yukda ikki marta turibdi.");
      seen.add(k);
      return [it.id ?? null, name, int(it.qty, `${name} soni`, 1, 1e6)];
    });
    const s = pickSupplier(ctx, a);
    const aid = db.run("INSERT INTO arrivals(key,supplier_id,user_id,note,created_at) VALUES(?,?,?,?,?)", [a.key, s.id, u.id, str(a.note, "Izoh", 300, false), ctx.now()]);
    for (const l of lines) db.run("INSERT INTO arrival_items(arrival_id,product_id,name,qty) VALUES(?,?,?,?)", [aid, ...l]);
    attachPhotos(ctx, u, "arrival_id", aid, a.photos);
    return { id: aid };
  }),
  // Sotuvchi o‘zi qabul qilganlarini, egasi tasdiq kutayotgan hammasini ko‘radi
  arrivals: any(({ db }, u) => {
    const own = u.role === "owner";
    return db.all(`SELECT a.id,a.rejected,a.load_id IS NOT NULL accepted,a.created_at,s.name supplier,s.region,u.name user,
        (SELECT group_concat(name || ' × ' || qty, ', ') FROM arrival_items WHERE arrival_id=a.id) items,
        (SELECT COUNT(*) FROM load_photos WHERE arrival_id=a.id) photos
      FROM arrivals a JOIN suppliers s ON s.id=a.supplier_id JOIN users u ON u.id=a.user_id
      WHERE ${own ? "a.load_id IS NULL AND a.rejected=0" : "a.user_id=" + Number(u.id)} ORDER BY a.id DESC LIMIT 100`);
  }),
  arrival: any(({ db }, u, a) => {
    const r = db.get(`SELECT a.id,a.user_id,a.supplier_id,a.note,a.rejected,a.load_id IS NOT NULL accepted,a.created_at,s.name supplier,s.region,u.name user
      FROM arrivals a JOIN suppliers s ON s.id=a.supplier_id JOIN users u ON u.id=a.user_id WHERE a.id=?`, [id(a.id)]);
    if (!r || (u.role !== "owner" && r.user_id !== u.id)) fail("Yuk topilmadi.");
    r.items = db.all("SELECT product_id,name,qty FROM arrival_items WHERE arrival_id=? ORDER BY id", [r.id]);
    r.photos = photoIds(db, "arrival_id", r.id);
    return r;
  }),
  arrival_reject: owner(({ db }, u, a) => {
    const r = db.get("SELECT id FROM arrivals WHERE id=? AND load_id IS NULL AND rejected=0", [id(a.id)]) ?? fail("Bu yuk allaqachon ko‘rib chiqilgan.");
    db.run("UPDATE arrivals SET rejected=1 WHERE id=?", [r.id]);
    return {};
  }),
  load_photos_attach: owner((ctx, u, a) => {
    const l = ctx.db.get("SELECT id FROM loads WHERE id=?", [id(a.load_id)]) ?? fail("Yuk topilmadi.");
    attachPhotos(ctx, u, "load_id", l.id, a.photos);
    return {};
  }),

  /* --- ombor: kelgan yuklar. Kelish narxi ko‘ringani uchun qolgani faqat egasiga --- */
  warehouse: owner(({ db, now }, u, { days = 30 }) => {
    if (![1, 7, 30].includes(days)) days = 30;
    const from = dayStart(now()) - (days - 1) * DAY;
    const out = { days, cash: 0, card: 0, transfer: 0, ...db.get("SELECT COALESCE(SUM(total),0) total, COUNT(*) n FROM loads WHERE created_at>=?", [from]) };
    for (const x of db.all(`SELECT method, SUM(a) a FROM (
        SELECT method, paid a FROM loads WHERE created_at>=?
        UNION ALL SELECT method, amount FROM supplier_payments WHERE created_at>=?
      ) GROUP BY method`, [from, from])) out[x.method] = x.a;
    out.debt = db.get("SELECT COALESCE(SUM(debt),0) d FROM loads").d;
    return out;
  }),
  suppliers: owner(({ db }) => db.all(`SELECT s.id,s.name,s.region,s.phone,COUNT(l.id) loads,COALESCE(SUM(l.debt),0) debt,
      MIN(CASE WHEN l.debt>0 THEN l.due_date END) due_date
    FROM suppliers s LEFT JOIN loads l ON l.supplier_id=s.id GROUP BY s.id ORDER BY (COALESCE(SUM(l.debt),0)>0) DESC, due_date, s.name COLLATE NOCASE`)),
  supplier: owner(({ db }, u, a) => {
    const s = db.get("SELECT * FROM suppliers WHERE id=?", [id(a.id)]) ?? fail("Yetkazib beruvchi topilmadi.");
    s.loads = db.all(`SELECT l.id,l.total,l.paid,l.method,l.debt,l.due_date,l.created_at,
        (SELECT group_concat(name || ' × ' || qty, ', ') FROM load_items WHERE load_id=l.id) items
      FROM loads l WHERE l.supplier_id=? ORDER BY l.id DESC LIMIT 200`, [s.id]);
    s.payments = db.all("SELECT p.id,p.amount,p.method,p.created_at,u.name user FROM supplier_payments p JOIN users u ON u.id=p.user_id WHERE p.supplier_id=? ORDER BY p.id DESC LIMIT 200", [s.id]);
    s.debt = supplierDebt(db, s.id);
    return s;
  }),
  supplier_save: owner(({ db }, u, a) => {
    const s = db.get("SELECT id FROM suppliers WHERE id=?", [id(a.id)]) ?? fail("Yetkazib beruvchi topilmadi.");
    db.run("UPDATE suppliers SET name=?,region=?,phone=? WHERE id=?", [...supplierFields(a), s.id]);
    return { id: s.id };
  }),
  // pay: cash/card/transfer shu turda to‘langan yuklar, debt hali qarzi borlari
  loads: owner(({ db }, u, a) => {
    const q = str(a.q, "Qidiruv", 60, false), region = str(a.region, "Viloyat", 60, false);
    const pay = ["cash", "card", "transfer", "debt"].includes(a.pay) ? a.pay : "";
    const like = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
    return page(db.all(`SELECT l.id,l.region,l.total,l.paid,l.method,l.debt,l.due_date,l.created_at,s.name supplier,
        (SELECT group_concat(name || ' × ' || qty, ', ') FROM load_items WHERE load_id=l.id) items,
        (SELECT COUNT(*) FROM load_photos WHERE load_id=l.id) photos
      FROM loads l JOIN suppliers s ON s.id=l.supplier_id
      WHERE l.id<? AND (?='' OR l.region=?) AND (?='' OR (?='debt' AND l.debt>0) OR (l.method=? AND l.paid>0))
        AND (?='' OR CAST(l.id AS TEXT)=? OR s.name LIKE ? ESCAPE '\\' OR EXISTS(SELECT 1 FROM load_items i WHERE i.load_id=l.id AND i.name LIKE ? ESCAPE '\\'))
      ORDER BY l.id DESC LIMIT ${PAGE + 1}`, [before(a.before), region, region, pay, pay, pay, q, q, like, like]));
  }),
  load: owner(({ db }, u, a) => {
    const l = db.get(`SELECT l.id,l.supplier_id,l.region,l.total,l.paid,l.method,l.debt,l.due_date,l.note,l.created_at,s.name supplier,COALESCE(au.name,u.name) user
      FROM loads l JOIN suppliers s ON s.id=l.supplier_id JOIN users u ON u.id=l.user_id
      LEFT JOIN arrivals r ON r.load_id=l.id LEFT JOIN users au ON au.id=r.user_id WHERE l.id=?`, [id(a.id)]) ?? fail("Yuk topilmadi.");
    l.items = db.all("SELECT name,qty,cost FROM load_items WHERE load_id=? ORDER BY id", [l.id]);
    l.photos = photoIds(db, "load_id", l.id);
    return l;
  }),
  // items: bor tovar { id, qty, cost } yoki yangi tovar { name, price, qty, cost }
  load_save: owner((ctx, u, a) => {
    const { db } = ctx;
    const old = db.get("SELECT id,total,debt FROM loads WHERE key=?", [key(a.key)]);
    if (old) return old; // ikki marta bosilgan
    if (!Array.isArray(a.items) || !a.items.length) fail("Yukda tovar yo‘q. Kelgan tovarni tanlang.");
    if (a.items.length > 200) fail("Bitta yukda 200 xil tovardan ko‘p bo‘lmaydi.");
    // arrival_id: sotuvchi qabul qilgan yukni egasi narxini yozib tasdiqlayapti
    const arrival = a.arrival_id ? db.get("SELECT id FROM arrivals WHERE id=? AND load_id IS NULL AND rejected=0", [id(a.arrival_id)]) ?? fail("Bu yuk allaqachon ko‘rib chiqilgan.") : null;
    const seen = new Set();
    let total = 0;
    const lines = a.items.map((it) => {
      const what = it?.id ? getProduct(db, it.id).name : str(it?.name, "Tovar nomi");
      const qty = int(it.qty, `${what} soni`, 1, 1e6), cost = int(it.cost, `${what} kelish narxi`, 1);
      const pid = it.id || ACTIONS.product_save.fn(ctx, u, { name: what, cost, price: it.price, low_stock: 5 }).id;
      if (seen.has(pid)) fail("Bir tovar yukda ikki marta turibdi.");
      seen.add(pid);
      total += qty * cost;
      return { pid, what, qty, cost };
    });
    int(total, "Jami summa", 1);
    const paid = int(a.paid, "To‘langan summa");
    if (paid > total) fail("To‘langan summa jamidan ko‘p.");
    const debt = total - paid, due = debt ? date(a.due_date, "Qarzni qachon berishingizni tanlang.") : null;
    if (due && due < dayOf(ctx.now())) fail("To‘lash sanasi o‘tib ketgan kun bo‘lmasin.");
    const s = pickSupplier(ctx, a);
    const lid = db.run("INSERT INTO loads(key,supplier_id,region,user_id,total,paid,method,debt,due_date,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
      [a.key, s.id, s.region, u.id, total, paid, outMethod(a.method), debt, due, str(a.note, "Izoh", 300, false), ctx.now()]);
    for (const { pid, what, qty, cost } of lines) {
      db.run("INSERT INTO load_items(load_id,product_id,name,qty,cost) VALUES(?,?,?,?,?)", [lid, pid, what, qty, cost]);
      db.run("UPDATE products SET stock=stock+?, cost=? WHERE id=?", [qty, cost, pid]);
      move(ctx, u, pid, qty, "intake", lid);
    }
    if (arrival) {
      db.run("UPDATE arrivals SET load_id=? WHERE id=?", [lid, arrival.id]);
      db.run("UPDATE load_photos SET load_id=? WHERE arrival_id=?", [lid, arrival.id]);
    }
    attachPhotos(ctx, u, "load_id", lid, a.photos);
    return { id: lid, total, debt };
  }),
  // Yetkazib beruvchiga qarzimizni to‘lash: muddati eng yaqin yukdan boshlab yopiladi
  supplier_pay: owner((ctx, u, a) => {
    const { db } = ctx;
    const old = db.get("SELECT id,supplier_id FROM supplier_payments WHERE key=?", [key(a.key)]);
    if (old) return { id: old.id, left: supplierDebt(db, old.supplier_id) };
    const sid = id(a.supplier_id), debt = supplierDebt(db, sid);
    if (!debt) fail("Bu yetkazib beruvchidan qarzingiz yo‘q.");
    const amount = int(a.amount, "To‘lov summasi", 1);
    if (amount > debt) fail(`To‘lov qarzdan ko‘p. Qarzingiz ${debt} so‘m.`);
    const pid = db.run("INSERT INTO supplier_payments(key,supplier_id,user_id,amount,method,created_at) VALUES(?,?,?,?,?,?)", [a.key, sid, u.id, amount, outMethod(a.method), ctx.now()]);
    let left = amount;
    for (const l of db.all("SELECT id,debt FROM loads WHERE supplier_id=? AND debt>0 ORDER BY due_date, id", [sid])) {
      const part = Math.min(left, l.debt);
      if (part) db.run("UPDATE loads SET debt=debt-? WHERE id=?", [part, l.id]);
      left -= part;
    }
    return { id: pid, left: debt - amount };
  }),

  /* --- zametka: har kim faqat o‘zinikini ko‘radi va o‘zgartiradi --- */
  notes: any(({ db }, u) => db.all("SELECT id,text,done,created_at FROM notes WHERE user_id=? ORDER BY done, id DESC LIMIT 500", [u.id])),
  note_save: any((ctx, u, a) => {
    const text = lines(a.text);
    if (a.id) {
      const n = ownNote(ctx.db, u, a.id);
      ctx.db.run("UPDATE notes SET text=? WHERE id=?", [text, n.id]);
      return { id: n.id };
    }
    const old = ctx.db.get("SELECT id FROM notes WHERE key=? AND user_id=?", [key(a.key), u.id]);
    return old ?? { id: ctx.db.run("INSERT INTO notes(key,user_id,text,created_at) VALUES(?,?,?,?)", [a.key, u.id, text, ctx.now()]) };
  }),
  note_done: any(({ db }, u, a) => {
    db.run("UPDATE notes SET done=? WHERE id=?", [a.done ? 1 : 0, ownNote(db, u, a.id).id]);
    return {};
  }),
  note_remove: any(({ db }, u, a) => {
    db.run("DELETE FROM notes WHERE id=?", [ownNote(db, u, a.id).id]);
    return {};
  }),

  shop: any(({ db }) => db.get("SELECT phone,address,note FROM shop")),
  shop_save: owner(({ db }, u, a) => {
    db.run("UPDATE shop SET phone=?,address=?,note=?", [str(a.phone, "Telefon", 60, false), str(a.address, "Manzil", 120, false), str(a.note, "Chek ostidagi yozuv", 120, false)]);
    return {};
  }),

  /* --- sotuvchilar va parol --- */
  users: owner(({ db }) => db.all("SELECT u.id,u.name,u.login,u.role,u.active,(SELECT COUNT(*) FROM sales s WHERE s.user_id=u.id AND s.kind='sale') sales FROM users u ORDER BY u.role, u.name")),
  user_add: owner((ctx, u, a) => {
    const name = str(a.name, "Ism"), l = login(a.login), h = ctx.hash(password(a.password));
    if (ctx.db.get("SELECT 1 x FROM users WHERE login=?", [l])) fail("Bu login band. Boshqasini yozing.");
    return { id: ctx.db.run("INSERT INTO users(name,login,role,pass_hash,created_at) VALUES(?,?,'seller',?,?)", [name, l, h, ctx.now()]) };
  }),
  user_active: owner(({ db }, u, a) => {
    const s = db.get("SELECT id FROM users WHERE id=? AND role='seller'", [id(a.id)]) ?? fail("Sotuvchi topilmadi.");
    db.run("UPDATE users SET active=? WHERE id=?", [a.active ? 1 : 0, s.id]);
    if (!a.active) db.run("DELETE FROM sessions WHERE user_id=?", [s.id]);
    return {};
  }),
  user_password: owner((ctx, u, a) => {
    const s = ctx.db.get("SELECT id FROM users WHERE id=? AND role='seller'", [id(a.id)]) ?? fail("Sotuvchi topilmadi.");
    ctx.db.run("UPDATE users SET pass_hash=? WHERE id=?", [ctx.hash(password(a.password)), s.id]);
    ctx.db.run("DELETE FROM sessions WHERE user_id=?", [s.id]);
    return {};
  }),
  my_password: any((ctx, u, a) => {
    const me = ctx.db.get("SELECT pass_hash FROM users WHERE id=?", [u.id]);
    if (typeof a.old !== "string" || !ctx.verify(a.old, me.pass_hash)) fail("Hozirgi parol noto‘g‘ri.");
    ctx.db.run("UPDATE users SET pass_hash=? WHERE id=?", [ctx.hash(password(a.password)), u.id]);
    ctx.db.run("DELETE FROM sessions WHERE user_id=? AND token_hash<>?", [u.id, u.session ?? ""]);
    return {};
  }),

  export: owner(({ db, now }) => {
    const t = (ms) => new Date(ms + TZ).toISOString().slice(0, 16).replace("T", " ");
    const m = (x) => ({ cash: "Naqd", card: "Karta", transfer: "Pul ko‘chirish" })[x];
    const sheet = (name, head, rows) => ({ name, rows: [head, ...rows] });
    return {
      filename: `furabop-${dayOf(now())}.xlsx`,
      sheets: [
        sheet("Tovarlar", ["Kodi", "Nomi", "Kelish narxi", "Sotish narxi", "Qoldiq", "Ombordagi qiymati"],
          db.all("SELECT * FROM products WHERE active=1 ORDER BY name").map((p) => [p.code, p.name, p.cost, p.price, p.stock, p.cost * p.stock])),
        sheet("Sotuvlar", ["Sotuv №", "Vaqti", "Sotuvchi", "Mijoz", "Tovar", "Soni", "Narxi", "Kelish narxi", "Summa", "Qaytgan soni"],
          db.all(`SELECT s.id,s.created_at,u.name seller,c.name customer,i.* FROM sale_items i JOIN sales s ON s.id=i.sale_id JOIN users u ON u.id=s.user_id
            LEFT JOIN customers c ON c.id=s.customer_id ORDER BY i.id`).map((r) => [r.sale_id, t(r.created_at), r.seller, r.customer ?? "", r.name, r.qty, r.price, r.cost, r.qty * r.price, r.returned])),
        sheet("Qarzdorlar", ["Mijoz", "Telefon", "Manzil", "Qarz sanasi", "Jami", "Darhol to‘langan", "Qolgan qarz", "Qaytarish sanasi"],
          db.all("SELECT c.name,c.phone,c.address,s.* FROM sales s JOIN customers c ON c.id=s.customer_id WHERE s.debt>0 ORDER BY s.due_date").map((r) => [r.name, r.phone, r.address, t(r.created_at), r.total, r.paid, r.debt, r.due_date])),
        sheet("Qarz to‘lovlari", ["Vaqti", "Mijoz", "Summa", "Turi", "Kim oldi"],
          db.all("SELECT p.*,c.name customer,u.name user FROM payments p JOIN customers c ON c.id=p.customer_id JOIN users u ON u.id=p.user_id ORDER BY p.id").map((r) => [t(r.created_at), r.customer, r.amount, m(r.method), r.user])),
        sheet("Vozvrat", ["Vaqti", "Sotuv №", "Tovar", "Soni", "Summa", "Kim qabul qildi"],
          db.all(`SELECT r.created_at,r.sale_id,i.name,ri.qty,i.price,u.name user FROM return_items ri JOIN returns r ON r.id=ri.return_id
            JOIN sale_items i ON i.id=ri.sale_item_id JOIN users u ON u.id=r.user_id ORDER BY ri.id`).map((r) => [t(r.created_at), r.sale_id, r.name, r.qty, r.qty * r.price, r.user])),
        sheet("Kelgan yuklar", ["Yuk №", "Vaqti", "Yetkazib beruvchi", "Viloyat", "Tovar", "Soni", "Kelish narxi", "Summa"],
          db.all(`SELECT l.id,l.created_at,l.region,s.name supplier,i.name,i.qty,i.cost FROM load_items i JOIN loads l ON l.id=i.load_id
            JOIN suppliers s ON s.id=l.supplier_id ORDER BY i.id`).map((r) => [r.id, t(r.created_at), r.supplier, r.region, r.name, r.qty, r.cost, r.qty * r.cost])),
        sheet("Yuk hisobi", ["Yuk №", "Vaqti", "Yetkazib beruvchi", "Viloyat", "Jami", "Darhol to‘langan", "To‘lov turi", "Qolgan qarzimiz", "To‘lash sanasi"],
          db.all("SELECT l.*,s.name supplier FROM loads l JOIN suppliers s ON s.id=l.supplier_id ORDER BY l.id").map((r) => [r.id, t(r.created_at), r.supplier, r.region, r.total, r.paid, r.paid ? m(r.method) : "Qarzga", r.debt, r.due_date ?? ""])),
        sheet("Yuk qarzi to‘lovlari", ["Vaqti", "Yetkazib beruvchi", "Summa", "Turi", "Kim berdi"],
          db.all("SELECT p.*,s.name supplier,u.name user FROM supplier_payments p JOIN suppliers s ON s.id=p.supplier_id JOIN users u ON u.id=p.user_id ORDER BY p.id").map((r) => [t(r.created_at), r.supplier, r.amount, m(r.method), r.user])),
      ],
    };
  }),
};

// Yagona kirish nuqtasi: huquqni tekshiradi va amalni bitta tranzaksiyada bajaradi.
export function call(ctx, user, name, args) {
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : fail("Bunday amal yo‘q.");
  if (action.owner && user.role !== "owner") fail("Bu amal faqat do‘kon egasi uchun.");
  if (args === null || typeof args !== "object" || Array.isArray(args)) args = {};
  return ctx.db.tx(() => action.fn(ctx, user, args));
}
