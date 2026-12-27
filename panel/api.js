// Ko‘rish uchun namuna: serverdagi hisob-kitobning o‘zi, faqat baza brauzer ichida.
import { migrate } from "./core/schema.js";
import { call, AppError } from "./core/actions.js";
import { xlsx } from "./core/xlsx.js";
import { seed, codes } from "./seed.js";

const STORE = "furabop-demo-2";
const SQL = await window.initSqlJs({ locateFile: (f) => "sqljs/" + f });
let raw, user = null;
const db = {
  all(sql, p = []) { const s = raw.prepare(sql); try { s.bind(p); const o = []; while (s.step()) o.push(s.getAsObject()); return o; } finally { s.free(); } },
  get(sql, p) { return db.all(sql, p)[0]; },
  run(sql, p = []) { raw.run(sql, p); return db.get("SELECT last_insert_rowid() i").i; },
  exec: (sql) => raw.exec(sql),
  tx(fn) { raw.exec("BEGIN"); try { const r = fn(); raw.exec("COMMIT"); return r; } catch (e) { raw.exec("ROLLBACK"); throw e; } },
};
const PASS = "namuna-2026";
// Faqat namuna uchun. Haqiqiy serverda parollar scrypt bilan saqlanadi (server/db.js).
const hash = (p) => { let h = 5381; for (const c of p) h = (h * 33 + c.codePointAt(0)) >>> 0; return "demo" + h; };
const ctx = { db, now: Date.now, hash, verify: (p, h) => hash(p) === h };

function fresh() {
  raw = new SQL.Database();
  raw.exec("PRAGMA foreign_keys=ON");
  migrate(db);
  seed(ctx, call, PASS);
}
function save() {
  try { const b = raw.export(); raw.exec("PRAGMA foreign_keys=ON"); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); localStorage.setItem(STORE, btoa(s)); } catch {}
}
function open(s) {
  raw = new SQL.Database(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  raw.exec("PRAGMA foreign_keys=ON");
  migrate(db);
  db.get("SELECT id FROM users");
}
try {
  const s = localStorage.getItem(STORE);
  if (!s) throw 0;
  open(s);
} catch { fresh(); }
// Egasi va sotuvchi ikki oynada ochilsa, birida yozilgani ikkinchisida ham ko‘rinadi
addEventListener("storage", (e) => { if (e.key === STORE && e.newValue) try { open(e.newValue); } catch {} });
// ?kim=egasi yoki ?kim=sotuvchi: parolsiz kirish
const who = db.get("SELECT id,name,role,login FROM users WHERE login=? AND active=1", [new URLSearchParams(location.search).get("kim") ?? ""]);
if (who) user = who;

for (const [name, code] of codes) if (!db.get("SELECT 1 x FROM products WHERE code=?", [code])) db.run("UPDATE products SET code=? WHERE name=? AND code=''", [code, name]);

export const demo = {
  password: PASS,
  accounts: [{ login: "egasi", label: "Do‘kon egasi bo‘lib kirish" }, { login: "sotuvchi", label: "Sotuvchi bo‘lib kirish" }],
  reset() { user = null; fresh(); save(); },
};
const READS = new Set(["dashboard", "products", "product_moves", "sales", "sale", "returns", "customers", "customer", "users", "export", "shop", "warehouse", "suppliers", "supplier", "loads", "load", "supplier_names", "arrivals", "arrival", "notes"]);
export async function api(name, args = {}) {
  if (name === "me") return user;
  if (name === "logout") { user = null; return {}; }
  if (name === "login") {
    const u = db.get("SELECT * FROM users WHERE login=?", [String(args.login).trim().toLowerCase()]);
    if (!u || !ctx.verify(args.password, u.pass_hash)) throw new Error("Login yoki parol noto‘g‘ri.");
    if (!u.active) throw new Error("Bu login bloklangan. Do‘kon egasiga ayting.");
    return (user = { id: u.id, name: u.name, role: u.role, login: u.login });
  }
  if (!user) throw Object.assign(new Error("Qaytadan kiring."), { login: true });
  try {
    const r = call(ctx, user, name, structuredClone(args));
    if (!READS.has(name)) save();
    return structuredClone(r);
  } catch (e) {
    if (e instanceof AppError) throw new Error(e.message);
    console.error(e);
    throw new Error("Namunada xato chiqdi. Qayta urinib ko‘ring.");
  }
}
export async function download() {
  const f = await api("export");
  await saveFile(f.filename, new Blob([xlsx(f.sheets)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
}
export async function saveFile(filename, data) {
  if (window.claude) {
    const d = await window.claude.use("downloads");
    if (!d) throw new Error("Bu yerda fayl yuklab bo‘lmaydi. Haqiqiy saytda ishlaydi.");
    return void (await d.save({ filename, data }));
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export const photoUrl = (p) => "data:image/jpeg;base64," + (db.get("SELECT jpeg FROM product_photos WHERE product_id=?", [p.id])?.jpeg ?? "");
export const loadPhotoUrl = (id) => "data:image/jpeg;base64," + (db.get("SELECT jpeg FROM load_photos WHERE id=?", [id])?.jpeg ?? "");
