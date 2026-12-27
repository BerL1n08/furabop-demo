// Tungi rejim. Sahifa chizilishidan oldin ishlaydi, shunda ekran oqarib ketmaydi.
{
  const KEY = "furabop-theme", dark = matchMedia("(prefers-color-scheme:dark)");
  const get = () => { try { return localStorage.getItem(KEY) || "auto"; } catch { return "auto"; } };
  let mode = get();
  const paint = () => {
    const night = mode === "night" || (mode === "auto" && dark.matches);
    document.documentElement.classList.toggle("night", night);
    dispatchEvent(new Event("themechange"));
  };
  window.theme = {
    get mode() { return mode; },
    get night() { return document.documentElement.classList.contains("night"); },
    set(m) { mode = m; try { localStorage.setItem(KEY, m); } catch {} paint(); },
  };
  dark.addEventListener("change", paint);
  paint();
}
