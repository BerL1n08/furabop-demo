// Shtrix-kod o‘qish: kamera (telefon) va USB yoki Bluetooth skaner (klaviatura kabi yozadi).
import { $, html, sheet } from "./ui.js";

let lib;
const load = () => (lib ??= new Promise((ok, no) => {
  const s = document.createElement("script");
  s.src = "vendor/zxing.js";
  s.onload = () => ok(window.ZXing);
  s.onerror = () => { lib = null; no(new Error("Skaner yuklanmadi. Internetni tekshiring.")); };
  document.head.append(s);
}));

function decoder() {
  const Z = window.ZXing, F = Z.BarcodeFormat, reader = new Z.MultiFormatReader();
  reader.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.QR_CODE]], [Z.DecodeHintType.TRY_HARDER, true]]));
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
  return (video) => {
    const w = (c.width = video.videoWidth), h = (c.height = video.videoHeight);
    if (!w) return "";
    g.drawImage(video, 0, 0);
    const px = g.getImageData(0, 0, w, h).data, grey = new Uint8ClampedArray(w * h);
    for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = (px[j] + 2 * px[j + 1] + px[j + 2]) >> 2;
    try { return reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(grey, w, h)))).getText(); }
    catch { return ""; } finally { reader.reset(); } // kadrda kod yo‘q
  };
}

// many: oyna ochiq qoladi, ketma-ket bir nechta tovar o‘qiladi. onCode matn qaytarsa, oynada ko‘rinadi.
export function cameraScan(onCode, { many = false } = {}) {
  const d = sheet("Kodni kameraga tuting", html`<div class="cam"><video muted playsinline></video></div><p id="scan-msg" role="status" style="padding-top:12px">Kamera ochilmoqda…</p>`);
  const say = (t) => { const m = $("#scan-msg", d); if (m) m.textContent = t; };
  let stream, closed = false, last = "", at = 0;
  const stop = () => stream?.getTracks().forEach((t) => t.stop());
  d.addEventListener("close", () => { closed = true; stop(); });
  (async () => {
    if (!navigator.mediaDevices) throw Object.assign(new Error(), { name: "NotFoundError" });
    [stream] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } }), load()]);
    if (closed) return stop();
    const video = $("video", d);
    video.srcObject = stream;
    await video.play();
    say("Shtrix-kodni ramka ichiga to‘g‘rilang.");
    const read = decoder();
    while (!closed) {
      const code = read(video), now = Date.now();
      // Kod kamera oldida turib qolsa, bir marta hisoblanadi
      if (code && (code !== last || now - at > 2000)) {
        navigator.vibrate?.(60);
        const text = onCode(code);
        if (many) say(text); else return d.close();
      }
      if (code) { last = code; at = now; }
      await new Promise((r) => setTimeout(r, 120));
    }
  })().catch((e) => say(
    e.name === "NotAllowedError" ? "Kameraga ruxsat berilmagan. Brauzer sozlamasida kameraga ruxsat bering yoki kodni qo‘lda yozing."
      : e.name === "NotFoundError" ? "Bu qurilmada kamera topilmadi. Kodni qo‘lda yozing yoki USB skaner ulang."
        : e.message || "Kamera ochilmadi. Kodni qo‘lda yozing."));
}

// Skaner belgilarni juda tez yozib, Enter bosadi. Maydon tanlanmagan bo‘lsa ham ushlaymiz.
export function keyboardScan(onCode) {
  let buf = "", at = 0;
  const on = (e) => {
    if (e.target.matches?.("input,select,textarea") || $("dialog")) return;
    const now = performance.now();
    if (now - at > 80) buf = "";
    at = now;
    if (e.key === "Enter" && buf.length >= 4) { e.preventDefault(); const c = buf; buf = ""; onCode(c); }
    else if (e.key.length === 1) buf += e.key;
  };
  document.addEventListener("keydown", on, true);
  return () => document.removeEventListener("keydown", on, true);
}
