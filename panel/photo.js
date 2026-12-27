// Telefon rasmi bir necha MB bo‘ladi. Yuborishdan oldin 640 px JPEG’ga kichraytiramiz.
// limit: base64 belgilar soni, server shundan kattasini qabul qilmaydi
function jpeg(source, w, h, max = 640, limit = 390e3) {
  if (!w || !h) throw new Error("Rasm bo‘sh chiqdi. Yana bir marta urinib ko‘ring.");
  const k = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(source, 0, 0, c.width, c.height);
  let out;
  for (let q = 0.8; q > 0.2; q -= 0.15) if ((out = c.toDataURL("image/jpeg", q).split(",")[1]).length <= limit) return out;
  return jpeg(c, c.width, c.height, max * 0.7, limit);
}
export async function shrink(file, max, limit) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("Bu rasmni ochib bo‘lmadi. JPG yoki PNG tanlang.")); img.src = url; });
    return jpeg(img, img.naturalWidth, img.naturalHeight, max, limit);
  } finally { URL.revokeObjectURL(url); }
}

// Jonli kamera: video elementida ko‘rsatadi. take() kadrni JPEG qilib beradi, stop() kamerani o‘chiradi.
export async function liveCamera(video) {
  if (!navigator.mediaDevices) throw new Error("Bu qurilmada kamera topilmadi.");
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 960 } } });
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  try { video.srcObject = stream; await video.play(); } catch (e) { stop(); throw e; }
  return { stop, take: (max, limit) => jpeg(video, video.videoWidth, video.videoHeight, max, limit) };
}
