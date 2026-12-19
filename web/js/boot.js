// Starts the screen: asks the server for the settings (/config.json), falls back to the defaults, writes the strings
// into the page, then loads the scripts that need them. A server without /config.json simply gets the defaults.
(async () => {
  const lib = window.VigiliaLib;
  let sent = null;
  try {
    const reply = await fetch("/config.json");
    if (reply.ok) sent = await reply.json();
  } catch { /* no settings: the defaults apply */ }
  const cfg = (window.VIGILIA = lib.settings(sent));
  const dim = lib.parseDim(window.location?.search || "");
  if (dim) cfg.night = dim;
  const t = (window.t = lib.translator(cfg.lang));
  document.documentElement.lang = cfg.lang;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll("[data-t-html]")) el.innerHTML = t(el.dataset.tHtml);
  for (const el of document.querySelectorAll("[data-t-label]")) el.setAttribute("aria-label", t(el.dataset.tLabel));
  for (const src of ["/static/js/moto.js", "/static/js/video.js"]) {
    await new Promise((done) => document.head.append(Object.assign(document.createElement("script"), { src, onload: done, onerror: done })));
  }
})();
