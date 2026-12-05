// Idle scene fed by the phone's own server (/api/state) and Open-Meteo.
const $ = (id) => document.getElementById(id);
const time = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const day = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" });

function tick() {
  const [h, m] = time.format(new Date()).split(":");
  $("hm").textContent = `${h}:${m}`;
  $("date").textContent = day.format(new Date());
}

async function refresh() {
  try {
    const d = await (await fetch("/api/state")).json();
    const mail = d.mail === null ? "—" : d.mail;
    const agents = d.agents === null ? "—" : d.agents;
    $("summary").textContent = `correo ${mail} · agentes ${agents} · ${d.health}`;
    const next = d.reminders[0];
    $("reminder").textContent = next ? `${next.when.slice(11, 16)} ${next.task}` : "sin recordatorios";
    $("status").textContent = d.problems.join("; ") || "todo en orden";
    $("status").classList.toggle("bad", d.problems.length > 0);
  } catch {
    $("status").textContent = "Sin conexión con el servidor";
    $("status").classList.add("bad");
  }
}

const KINDS = [[0, "Despejado"], [3, "Nublado"], [48, "Niebla"], [67, "Lluvia"], [77, "Nieve"], [82, "Chaparrones"], [86, "Nieve"], [99, "Tormenta"]];

async function weather() {
  try {
    const [lat, lon] = (await (await fetch("/api/state")).json()).place; // set by the private server
    const w = await (await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
      "&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min" +
      "&forecast_days=1&timezone=auto")).json();
    const now = w.current;
    const [, label] = KINDS.find(([max]) => now.weather_code <= max);
    $("sky").textContent = `${Math.round(now.temperature_2m)}° ${label.toLowerCase()} · máx ` +
      `${Math.round(w.daily.temperature_2m_max[0])}° mín ${Math.round(w.daily.temperature_2m_min[0])}°`;
  } catch { /* keep the last reading */ }
}

// A band GIF saved on the phone, a new one every minute.
async function gif() {
  try {
    const all = await (await fetch("/gifs.json")).json();
    const others = all.filter((n) => !$("gif").src.endsWith("/gifs/" + n));
    if (!others.length) return;
    $("gif").src = "/gifs/" + others[Math.floor(Math.random() * others.length)];
    $("gif").hidden = false;
  } catch { /* keep the current one */ }
}

// A phrase every five minutes: typed letter by letter, then left on screen for 20 s. Never over music.
let typing, leaving;
function endPhrase() {
  clearInterval(typing);
  clearTimeout(leaving);
  $("screen").classList.remove("phrasing");
  Object.assign($("line").style, { transition: "none", width: "0" });
}

async function phrase() {
  try {
    const all = await (await fetch("/frases.json")).json();
    const busy = () => $("screen").classList.contains("music") || $("screen").classList.contains("phrasing");
    if (!all.length || document.hidden || busy()) return;
    const letters = [...all[Math.floor(Math.random() * all.length)]];
    let i = 0;
    $("typed").textContent = "";
    $("rest").textContent = letters.join("");
    $("mini").textContent = $("hm").textContent;
    $("screen").classList.add("phrasing");
    typing = setInterval(() => {
      i += 1;
      $("typed").textContent = letters.slice(0, i).join("");
      $("rest").textContent = letters.slice(i).join("");
      if (i < letters.length) return;
      clearInterval(typing);
      Object.assign($("line").style, { transition: "width 20s linear", width: "100%" });
      leaving = setTimeout(endPhrase, 20000);
    }, 70);
  } catch { /* try again next time */ }
}

// Music playing on the PC replaces the idle view.
const clockOf = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
let song = {};
// Advances every second between reports, so the bar does not jump.
function progress() {
  if (!song.duration) return;
  const at = Math.min(song.duration, song.position + Math.floor((Date.now() - song.seen) / 1000));
  $("bar").firstChild.style.width = `${(100 * at) / song.duration}%`;
  $("times").textContent = `${clockOf(at)} / ${clockOf(song.duration)}`;
}

let holdUntil = 0; // keeps the view after pausing from here, so there is a button to resume

async function music() {
  let p = {};
  try { p = await (await fetch("/api/playing")).json(); } catch { /* back to idle */ }
  const paused = !p.playing && Date.now() < holdUntil;
  $("toggle").textContent = paused ? "▶︎" : "⏸︎";
  if (paused) { song.duration = 0; return; }
  if (p.playing) endPhrase();
  $("screen").classList.toggle("music", !!p.playing);
  $("tag").textContent = p.playing ? "VIGILIA · SONANDO" : "VIGILIA · EN REPOSO";
  $("track").hidden = !p.playing;
  $("cover").hidden = !p.cover;
  $("gif").style.display = p.cover ? "none" : p.playing ? "block" : "";
  if (!p.playing) return;
  $("title").textContent = p.title;
  $("artist").textContent = p.artist;
  $("album").textContent = p.album;
  if (p.cover) $("cover").src = p.cover;
  $("bar").hidden = $("times").hidden = !p.duration;
  song = { ...p, seen: Date.now() };
  progress();
}

// The screen stays on only while visible. Against OLED burn-in: drift every minute, dim at night.
function care() {
  const [h, m] = time.format(new Date()).split(":").map(Number);
  const t = h * 60 + m, shell = $("screen");
  shell.style.transform = `translate(${(t % 7) - 3}px, ${(Math.floor(t / 7) % 5) - 2}px)`;
  shell.style.opacity = h >= 23 || h < 8 ? 0.45 : 0.9;
}
const awake = () => navigator.wakeLock?.request("screen").catch(() => {});

$("buttons").addEventListener("click", (event) => {
  const action = event.target.dataset.do;
  if (!action) return;
  holdUntil = action === "toggle" ? Date.now() + 120000 : 0;
  if (action === "toggle") $("toggle").textContent = $("toggle").textContent === "▶︎" ? "⏸︎" : "▶︎";
  fetch("/api/command", { method: "POST", headers: { "X-Vigilia": "1" }, body: action }).catch(() => {});
});

addEventListener("click", async (event) => {
  awake();
  if (!event.target.closest("#buttons")) setTimeout(phrase, 1500);
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await screen.orientation.lock("landscape");
  } catch { /* already fullscreen or not allowed */ }
});
addEventListener("visibilitychange", () => { if (!document.hidden) awake(); });

awake();
for (const [job, every] of [[tick, 1000], [refresh, 30000], [care, 30000], [gif, 60000], [weather, 900000], [music, 5000], [progress, 1000]]) {
  job();
  setInterval(job, every);
}
setTimeout(phrase, 3000);
setInterval(phrase, 300000);
