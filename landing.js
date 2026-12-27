// Ichki oynalarni haqiqiy ekran o‘lchamida chizib, joyiga sig‘diradi
const fit = new ResizeObserver((list) => list.forEach(({ target, contentRect }) => {
  const f = target.querySelector("iframe"), w = +f.dataset.w, k = contentRect.width / w;
  f.style.width = w + "px";
  f.style.height = Math.ceil(contentRect.height / k) + "px";
  f.style.transform = `scale(${k})`;
}));
document.querySelectorAll(".lp-phone,.lp-window").forEach((x) => fit.observe(x));
// Ichki oynalarda surish chizig‘i ko‘rinmasin, o‘zi baribir suriladi
document.querySelectorAll("iframe").forEach((f) => f.addEventListener("load", () => { try { f.contentDocument.documentElement.style.scrollbarWidth = "none"; } catch {} }));
