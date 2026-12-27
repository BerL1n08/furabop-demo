// Baza tuzilmasi. Pul butun so‘mda, vaqt millisekundda (UTC), muddat 'YYYY-MM-DD'.
// Har bir element bitta migratsiya: eskilarini o‘zgartirmang, oxiriga yangisini qo‘shing.
export const MIGRATIONS = [
  `
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) > 0),
  login TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('owner','seller')),
  pass_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) > 0),
  cost INTEGER NOT NULL CHECK (cost >= 0),
  price INTEGER NOT NULL CHECK (price > 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  low_stock INTEGER NOT NULL DEFAULT 0 CHECK (low_stock >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at INTEGER NOT NULL
);
-- Qoldiqning har bir o‘zgarishi shu yerda qoladi
CREATE TABLE stock_moves (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (reason IN ('intake','sale','return','correction')),
  ref_id INTEGER,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX stock_moves_product ON stock_moves(product_id, id);

CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) > 0),
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

-- kind='opening': panelgacha daftarda yurgan eski qarz, savdo hisobiga kirmaydi
CREATE TABLE sales (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'sale' CHECK (kind IN ('sale','opening')),
  user_id INTEGER NOT NULL REFERENCES users(id),
  customer_id INTEGER REFERENCES customers(id),
  total INTEGER NOT NULL CHECK (total > 0),
  paid INTEGER NOT NULL CHECK (paid >= 0 AND paid <= total),
  method TEXT NOT NULL CHECK (method IN ('cash','card')),
  debt INTEGER NOT NULL CHECK (debt >= 0 AND debt <= total - paid),
  due_date TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  CHECK (paid = total OR (customer_id IS NOT NULL AND due_date IS NOT NULL))
);
CREATE INDEX sales_time ON sales(created_at);
CREATE INDEX sales_customer ON sales(customer_id);
CREATE INDEX sales_open ON sales(due_date) WHERE debt > 0;

CREATE TABLE sale_items (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  price INTEGER NOT NULL CHECK (price > 0),
  cost INTEGER NOT NULL CHECK (cost >= 0),
  returned INTEGER NOT NULL DEFAULT 0 CHECK (returned >= 0 AND returned <= qty)
);
CREATE INDEX sale_items_sale ON sale_items(sale_id);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash','card')),
  created_at INTEGER NOT NULL
);
CREATE INDEX payments_time ON payments(created_at);
CREATE INDEX payments_customer ON payments(customer_id);

CREATE TABLE returns (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  total INTEGER NOT NULL CHECK (total > 0),
  cost_total INTEGER NOT NULL CHECK (cost_total >= 0),
  debt_reduced INTEGER NOT NULL CHECK (debt_reduced >= 0),
  refund INTEGER NOT NULL CHECK (refund >= 0),
  method TEXT NOT NULL CHECK (method IN ('cash','card')),
  created_at INTEGER NOT NULL,
  CHECK (debt_reduced + refund = total)
);
CREATE INDEX returns_time ON returns(created_at);
CREATE INDEX returns_sale ON returns(sale_id);
CREATE TABLE return_items (
  id INTEGER PRIMARY KEY,
  return_id INTEGER NOT NULL REFERENCES returns(id),
  sale_item_id INTEGER NOT NULL REFERENCES sale_items(id),
  qty INTEGER NOT NULL CHECK (qty > 0)
);
CREATE INDEX return_items_return ON return_items(return_id);

-- Qaysi to‘lov yoki vozvrat qaysi qarzni qancha yopgani
CREATE TABLE debt_allocs (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  payment_id INTEGER REFERENCES payments(id),
  return_id INTEGER REFERENCES returns(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  CHECK ((payment_id IS NULL) <> (return_id IS NULL))
);
CREATE INDEX debt_allocs_sale ON debt_allocs(sale_id);
`,
  `
-- Mahsulot kodi: qadoqdagi shtrix-kod yoki do‘konning o‘z kodi
ALTER TABLE products ADD COLUMN code TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX products_code ON products(code) WHERE code <> '';
-- Chekda chiqadigan do‘kon ma’lumotlari
CREATE TABLE shop (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);
INSERT INTO shop(id, note) VALUES (1, 'Xaridingiz uchun rahmat!');
`,
  `
-- photo: 0 rasm yo‘q, aks holda rasm versiyasi (almashsa oshadi)
ALTER TABLE products ADD COLUMN photo INTEGER NOT NULL DEFAULT 0;
CREATE TABLE product_photos (
  product_id INTEGER PRIMARY KEY REFERENCES products(id),
  jpeg TEXT NOT NULL -- base64
);
`,
  `
-- Ombor: viloyatlardan kelgan yuklar va yetkazib beruvchilarga qarzimiz
CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) > 0),
  region TEXT NOT NULL CHECK (length(region) > 0),
  phone TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
-- paid: yuk kelganda to‘langani, debt: hozir qolgan qarzimiz
CREATE TABLE loads (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  region TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  total INTEGER NOT NULL CHECK (total > 0),
  paid INTEGER NOT NULL CHECK (paid >= 0 AND paid <= total),
  method TEXT NOT NULL CHECK (method IN ('cash','card','transfer')),
  debt INTEGER NOT NULL CHECK (debt >= 0 AND debt <= total - paid),
  due_date TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  CHECK (paid = total OR due_date IS NOT NULL)
);
CREATE INDEX loads_time ON loads(created_at);
CREATE INDEX loads_supplier ON loads(supplier_id);
CREATE TABLE load_items (
  id INTEGER PRIMARY KEY,
  load_id INTEGER NOT NULL REFERENCES loads(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  cost INTEGER NOT NULL CHECK (cost > 0)
);
CREATE INDEX load_items_load ON load_items(load_id);
CREATE TABLE supplier_payments (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash','card','transfer')),
  created_at INTEGER NOT NULL
);
CREATE INDEX supplier_payments_time ON supplier_payments(created_at);
CREATE INDEX supplier_payments_supplier ON supplier_payments(supplier_id);
`,
  `
-- Sotuvchi qabul qilgan yuk: narxsiz. Egasi tasdiqlasa load_id yoziladi va shundagina qoldiqqa qo‘shiladi
CREATE TABLE arrivals (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '',
  load_id INTEGER UNIQUE REFERENCES loads(id),
  rejected INTEGER NOT NULL DEFAULT 0 CHECK (rejected IN (0,1)),
  created_at INTEGER NOT NULL,
  CHECK (rejected=0 OR load_id IS NULL)
);
CREATE TABLE arrival_items (
  id INTEGER PRIMARY KEY,
  arrival_id INTEGER NOT NULL REFERENCES arrivals(id),
  product_id INTEGER REFERENCES products(id), -- NULL: ro‘yxatda yo‘q yangi tovar
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0)
);
CREATE INDEX arrival_items_arrival ON arrival_items(arrival_id);
-- Surat olinganda yuklanadi, yuk saqlanganda unga bog‘lanadi
CREATE TABLE load_photos (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  arrival_id INTEGER REFERENCES arrivals(id),
  load_id INTEGER REFERENCES loads(id),
  jpeg TEXT NOT NULL, -- base64
  created_at INTEGER NOT NULL
);
CREATE INDEX load_photos_arrival ON load_photos(arrival_id);
CREATE INDEX load_photos_load ON load_photos(load_id);
`,
  `
-- Zametka: har kim faqat o‘zinikini ko‘radi
CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL CHECK (length(text) > 0),
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX notes_user ON notes(user_id, done, id);
`,
];

export function migrate(db) {
  let v = db.get("PRAGMA user_version").user_version;
  for (; v < MIGRATIONS.length; v++) {
    db.tx(() => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
