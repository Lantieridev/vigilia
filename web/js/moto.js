// Hi-fi deck screen fed by the phone's own server (/api/state) and Open-Meteo.
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const time = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const day = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short" });
let cutSince = null;

function tick() {
  const [h, m] = time.format(new Date()).split(":");
  for (const id of ["hm", "clock", "dark-hm"]) $(id).textContent = `${h}:${m}`;
  $("date").textContent = day.format(new Date()).replace(/[.,]/g, "");
  if (!cutSince) return;
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(cutSince)) / 60000));
  $("since").textContent = `SIN LUZ · hace ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`}`;
}

// Problems show in the idle box and, while music plays, under the track.
function report(text, bad) {
  $("status").textContent = text;
  $("status").classList.toggle("bad", bad);
  $("warn").textContent = bad ? text : "";
}

async function refresh() {
  try {
    const d = await (await fetch("/api/state")).json();
    cutSince = d.outage ? d.since || null : null;
    root.classList.toggle("outage", Boolean(d.outage));
    $("server").textContent = "CONECTADO";
    $("server").classList.remove("bad");
    if (d.outage) return tick();
    $("mail").textContent = d.mail ?? "—";
    $("agents").textContent = d.agents ?? "—";
    $("mini").textContent = `✉ ${d.mail ?? "—"} · ⚙ ${d.agents ?? "—"} · ${$("hm").textContent}`;
    const next = d.reminders[0];
    $("reminder").textContent = next ? `PRÓXIMO · ${next.when.slice(11, 16)} ${next.task}` : "SIN RECORDATORIOS";
    $("up-what").textContent = next ? `${next.when.slice(11, 16)} · ${next.task}` : "Nada anotado";
    report(d.problems.length ? `▲ ${d.problems.join("; ")}` : "● TODO EN ORDEN", d.problems.length > 0);
  } catch {
    report("▲ SIN CONEXIÓN CON EL SERVIDOR", true);
    $("server").textContent = "SIN CONEXIÓN";
    $("server").classList.add("bad");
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
    $("sky").textContent = `${Math.round(now.temperature_2m)}° ${label} · ↑${Math.round(w.daily.temperature_2m_max[0])}° ` +
      `↓${Math.round(w.daily.temperature_2m_min[0])}°`;
  } catch { /* keep the last reading */ }
}

// A band GIF saved on the phone, a new one every minute.
async function gif() {
  try {
    const all = await (await fetch("/gifs.json")).json();
    const others = all.filter((n) => !$("gif").src.endsWith("/gifs/" + n));
    if (!others.length) return;
    $("gif").src = "/gifs/" + others[Math.floor(Math.random() * others.length)];
    if (!root.classList.contains("covered")) $("gif").hidden = false;
  } catch { /* keep the current one */ }
}

// A phrase every five minutes: typed in three voices, then left for 20 s. Never over music.
let typing, leaving;
function endPhrase() {
  clearInterval(typing);
  clearTimeout(leaving);
  $("phrase").hidden = true;
}

const VOICES = ["big", "thin", "box-line"];
// Splits a phrase into short lines of whole words.
function wrap(text) {
  const lines = [""];
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && `${last} ${word}`.length > 18) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}

async function phrase() {
  try {
    const all = await (await fetch("/frases.json")).json();
    if (!all.length || document.hidden || root.classList.contains("music") || !$("phrase").hidden || !$("video").hidden) return;
    const lines = wrap(all[Math.floor(Math.random() * all.length)]);
    const spans = lines.map((_, i) => Object.assign(document.createElement("span"), { className: VOICES[i % 3] }));
    $("lines").replaceChildren(...spans);
    // Long phrases shrink to stay inside the window.
    $("lines").style.zoom = Math.min(1, 3.5 / lines.length);
    Object.assign($("line").firstChild.style, { transition: "none", width: "100%" });
    $("phrase").hidden = false;
    let i = 0;
    const total = lines.join("").length;
    typing = setInterval(() => {
      i += 1;
      let left = i;
      lines.forEach((line, n) => {
        spans[n].textContent = line.slice(0, Math.max(0, left));
        left -= line.length;
      });
      if (i < total) return;
      clearInterval(typing);
      Object.assign($("line").firstChild.style, { transition: "width 20s linear", width: "0" });
      leaving = setTimeout(endPhrase, 20000);
    }, 70);
  } catch { /* try again next time */ }
}

// The cover's real dominant colour: the strongest hue family, averaged, and only lightened if too dark to read.
function paint(image) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 24, height: 24 });
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(image, 0, 0, 24, 24);
  const tone = dominant(pen.getImageData(0, 0, 24, 24).data);
  if (tone) root.style.setProperty("--tone", readable(...tone));
  else root.style.removeProperty("--tone"); // a black and white cover keeps the deck's own colour
}
function dominant(data) {
  const families = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(r, g, b), chroma = max - Math.min(r, g, b);
    if (chroma < 40) continue;
    const turn = (max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) / 6;
    const family = families[Math.floor(((turn + 1) % 1) * 12) % 12];
    [r, g, b].forEach((value, k) => { family[k] += value * chroma; });
    family[3] += chroma;
  }
  const [r, g, b, weight] = families.reduce((best, family) => (family[3] > best[3] ? family : best));
  return weight / (data.length / 4) > 5 ? [r / weight, g / weight, b / weight] : null;
}
function readable(r, g, b) {
  const light = (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
  const mix = light < 0.52 ? (0.52 - light) / (1 - light) : 0;
  return `rgb(${[r, g, b].map((value) => Math.round(value + (255 - value) * mix)).join(" ")})`;
}
$("cover").addEventListener("load", () => {
  $("cover").classList.toggle("wide", $("cover").naturalWidth > $("cover").naturalHeight * 1.3);
  paint($("cover"));
});

// Music playing on the PC replaces the clock; its cover replaces the GIF.
const two = (n) => String(n).padStart(2, "0");
const clockOf = (s) => (s < 3600 ? `${Math.floor(s / 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}`) + `:${two(s % 60)}`;
let song = {};
// Advances every second between reports, so the bar does not jump.
function progress() {
  if (!song.duration) return;
  const at = Math.min(song.duration, song.position + Math.floor((Date.now() - song.seen) / 1000));
  $("bar").firstChild.style.width = `${(100 * at) / song.duration}%`;
  $("pos").textContent = clockOf(at);
  $("dur").textContent = clockOf(song.duration);
}

// Release year from MusicBrainz (only artist and album are sent), remembered on the phone.
const years = new Map();
async function yearOf(artist, album) {
  const clean = (text) => text.replace(/\s*([([].*|- .*(remaster|edition|edición).*)$/i, "").replace(/["\\]/g, " ").trim();
  const key = `year:${artist}|${album}`;
  if (years.has(key)) return years.get(key);
  let year = Number(localStorage.getItem(key)) || 0;
  years.set(key, year); // one request per album, even while it is pending
  if (year || !album) return year;
  try {
    const query = `releasegroup:"${clean(album)}" AND artist:"${clean(artist)}"`;
    const found = await (await fetch(`https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=5&query=${encodeURIComponent(query)}`)).json();
    const dates = found["release-groups"].filter((g) => g.score >= 90 && g["first-release-date"])
      .map((g) => Number(g["first-release-date"].slice(0, 4)));
    year = dates.length ? Math.min(...dates) : 0;
    years.set(key, year);
    if (year) localStorage.setItem(key, year);
  } catch { years.delete(key); }
  return year;
}

// The needle points at the year of what is playing.
let current = "";
async function showAlbum(p) {
  const key = (current = `${p.artist}|${p.album}`);
  const write = (year) => {
    $("album").textContent = [p.album, year || "", p.track ? `tema ${p.track}` : ""].filter(Boolean).join(" · ");
  };
  write(years.get(`year:${key}`));
  const year = await yearOf(p.artist, p.album);
  if (key !== current || !$("idle").hidden) return;
  write(year);
  if (!root.classList.contains("tuning")) point(year);
}

let realMusic = false; // a song with an artist is playing: it wins over the match

let holdUntil = 0; // keeps the view after pausing from here, so there is a button to resume

async function music() {
  let p = {};
  try { p = await (await fetch("/api/playing")).json(); } catch { /* back to idle */ }
  const paused = !p.playing && Date.now() < holdUntil;
  $("toggle").classList.toggle("paused", paused);
  $("state").textContent = paused ? "⏸︎ EN PAUSA" : "▶︎ SONANDO";
  if (paused) { song.duration = 0; return; }
  const on = Boolean(p.playing), covered = on && Boolean(p.cover) && Boolean(p.artist);
  realMusic = on && Boolean(p.artist);
  if (on) endPhrase();
  root.classList.toggle("music", on);
  root.classList.toggle("covered", covered);
  for (const [id, shown] of [["track", on], ["buttons", on], ["idle", !on], ["meters", !on], ["cover", covered]]) $(id).hidden = !shown;
  $("gif").hidden = covered || !$("gif").getAttribute("src");
  if (!covered) root.style.removeProperty("--tone");
  if (!on) {
    current = "";
    point(new Date().getFullYear());
    return;
  }
  $("title").textContent = p.title;
  $("artist").textContent = p.artist;
  showAlbum(p);
  if (covered) {
    if ($("cover").src !== p.cover) $("cover").src = p.cover;
    else paint($("cover"));
  }
  $("times").hidden = !p.duration;
  // After a seek, reports from before the jump are ignored until the PC catches up.
  if (Date.now() < seekUntil && Math.abs(p.position - (song.position + (Date.now() - song.seen) / 1000)) > 5) return;
  seekUntil = 0;
  song = { ...p, seen: Date.now() };
  progress();
}

// Match mode: the phone asks its own panel, which keeps the fixtures of River, Argentina and ~/matches.json.
const startFormat = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Argentina/Cordoba" });
let shownMatch = "";
let view = "match"; // which page a swipe picked while a game is on: "match" or "music"
let lastMatch = null, empty = 0, eventPage = 0;
const COLORS = [[/river/i, "#e4202c"], [/argentina/i, "#74acdf"], [/9z|nine ?z/i, "#8b5cf6"]]; // a game of these teams wears their colours (9z: violet)
const colorOf = (m) => COLORS.find(([pattern]) => pattern.test(`${m.home} ${m.away}`))?.[1] || "";
const PAGE_ROWS = 5;

function pagesOf(d) {
  const count = (side) => (d?.events || []).filter((e) => e.side === side).length;
  return Math.max(1, Math.ceil(count("home") / PAGE_ROWS), Math.ceil(count("away") / PAGE_ROWS));
}

function drawEvents(d) {
  const pages = pagesOf(d);
  $("match-page").textContent = pages > 1 ? `${eventPage % pages + 1} / ${pages}` : "";
  for (const side of ["home", "away"]) {
    const mine = (d?.events || []).filter((e) => e.side === side);
    const page = eventPage % Math.max(1, Math.ceil(mine.length / PAGE_ROWS));
    $(`events-${side}`).replaceChildren(...mine.slice(page * PAGE_ROWS, page * PAGE_ROWS + PAGE_ROWS).map((e) => {
      const row = document.createElement("li"), icon = document.createElement("i"), minute = document.createElement("b");
      icon.className = `ev ${e.kind}`;
      minute.textContent = e.minute;
      row.append(minute, icon, e.player || (e.kind === "goal" ? "Gol" : "Tarjeta"));
      return row;
    }));
  }
}

function showView(next) {
  view = next;
  applyMatch(lastMatch);
}

// One empty or lost answer is not the end of a game: what was on the screen stays until three in a row agree (45 s).
function applyMatch(m) {
  const exists = Boolean(m?.home);
  const wanted = exists && (m.live || !realMusic); // during the game the match is the home page; before kick-off a song wins
  const on = wanted && view === "match";
  $("match").hidden = !on;
  $("pages").hidden = !wanted;
  for (const button of $("pages").children) button.classList.toggle("on", button.dataset.view === view);
  root.classList.toggle("match", on);
  if (!wanted) view = "match";
  const color = on ? colorOf(m) : "";
  if (color) root.style.setProperty("--match-tone", color); else root.style.removeProperty("--match-tone");
  if (!on) { shownMatch = ""; return; }
  const key = `${m.home}|${m.away}|${m.start}`;
  if (key !== shownMatch) {
    shownMatch = key;
    eventPage = 0;
    for (const [side, name, crest] of [["home", m.home, m.homeBadge], ["away", m.away, m.awayBadge]]) {
      $(`${side}-name`).textContent = name;
      if (crest) $(`${side}-crest`).src = crest; else $(`${side}-crest`).removeAttribute("src");
    }
    $("match-league").textContent = m.league || "";
  }
  const d = m.details, over = d?.state === "post";
  $("match-state").classList.toggle("live", m.live && !over);
  $("match-state").textContent = over ? "FINAL" : m.live ? "EN VIVO" : `HOY ${startFormat.format(new Date(m.start))}`;
  $("match-vs").textContent = d?.score ? `${d.score[0]} – ${d.score[1]}` : "VS";
  $("match-clock").textContent = over ? "" : /half ?time/i.test(d?.status || "") ? "ENTRETIEMPO" : d?.clock || "";
  drawEvents(d);
}

async function matchMode() {
  let m;
  try {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
    m = await (await fetch("/api/match", { signal: stop.signal })).json();
    clearTimeout(timer);
  } catch { return; } // a slow or lost answer keeps what is on the screen
  if (!m.home && ++empty < 3) return;
  if (m.home) {
    empty = 0;
    const sameGame = lastMatch && `${lastMatch.home}|${lastMatch.away}|${lastMatch.start}` === `${m.home}|${m.away}|${m.start}`;
    if (sameGame && !m.details) m.details = lastMatch.details; // just after a restart the details come a moment later
  }
  lastMatch = m.home ? m : null;
  applyMatch(lastMatch);
}

setInterval(() => { eventPage++; if (lastMatch && view === "match") drawEvents(lastMatch.details); }, 5000);
for (const button of $("pages").children) button.addEventListener("click", () => showView(button.dataset.view));
let swipe = null;
addEventListener("pointerdown", (e) => { swipe = e.target.closest("button, #bar") ? null : { x: e.clientX, y: e.clientY, at: performance.now() }; });
addEventListener("pointercancel", () => { swipe = null; });
addEventListener("pointerup", (e) => {
  if (!swipe || !lastMatch?.home) { swipe = null; return; }
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, quick = performance.now() - swipe.at < 900;
  swipe = null;
  if (quick && Math.abs(dx) > 60 && Math.abs(dy) < 70) showView(dx < 0 ? "music" : "match"); // slide left for the music, right for the game
});

// The screen stays on only while visible. Against OLED burn-in: drift every minute, dim at night.
function care() {
  const [h, m] = time.format(new Date()).split(":").map(Number);
  const t = h * 60 + m;
  $("panel").style.translate = `${(t % 7) - 3}px ${(Math.floor(t / 7) % 5) - 2}px`;
  root.classList.toggle("night", h >= 23 || h < 8);
}
const awake = () => navigator.wakeLock?.request("screen").catch(() => {});
const fit = () => root.style.setProperty("--scale", Math.min(innerWidth / 900, innerHeight / 400));
addEventListener("resize", fit);

// The dial shows every year since 1985, or further back for older records. No year, no needle.
function point(year) {
  $("needle").hidden = !year;
  const first = Math.min(1985, year || 1985);
  if ($("years").dataset.first !== String(first)) {
    $("years").dataset.first = first;
    const marks = [];
    for (let y = first; y <= new Date().getFullYear(); y += 1) {
      marks.push(Object.assign(document.createElement("span"), { textContent: String(y).slice(2) }));
    }
    $("years").replaceChildren(...marks);
  }
  const index = year - first;
  [...$("years").children].forEach((mark, i) => mark.classList.toggle("on", i === index));
  const mark = $("years").children[index];
  if (mark) $("needle").style.left = `${12 + mark.offsetLeft + mark.offsetWidth / 2}px`;
}

const send = (action) => fetch("/api/command", { method: "POST", headers: { "X-Vigilia": "1" }, body: action })
  .then((r) => r.ok).catch(() => false);

// Holding the knob for a second asks the PC for a random record: a stray touch does nothing.
let holding;
// While the PC fetches the record, the needle sweeps the dial like a radio looking for a station.
const hint = $("side").querySelector(".lbl");
const idleHint = hint.innerHTML;
let tuning;
function stopTuning(message) {
  tuning?.stop();
  root.classList.remove("tuning");
  hint.innerHTML = message || idleHint;
  if (message) setTimeout(() => { hint.innerHTML = idleHint; }, 3000);
}
function draw() {
  stopTuning();
  root.classList.add("tuning");
  hint.textContent = "SINTONIZANDO";
  const was = $("title").textContent;
  const until = Date.now() + 25000;
  let at = Math.floor($("years").children.length / 2), way = 1;
  // The needle drifts slowly, but the new record is noticed within a fraction of a second.
  const drift = () => {
    const marks = $("years").children.length;
    at += way * (3 + Math.floor(Math.random() * 5));
    if (at >= marks - 1 || at <= 0) { at = Math.max(0, Math.min(marks - 1, at)); way = -way; }
    point(Number($("years").dataset.first) + at);
  };
  drift();
  const mover = setInterval(drift, 1500);
  const watcher = setInterval(() => {
    if ($("title").textContent !== was || Date.now() > until) {
      clearInterval(mover);
      stopTuning();
      current = "";
      music();
    }
  }, 200);
  tuning = { stop: () => { clearInterval(mover); clearInterval(watcher); } };
  send("draw").then((ok) => { if (!ok) stopTuning("NO PUDE PEDIRLO"); });
}
$("knob").addEventListener("pointerdown", () => {
  $("knob").classList.add("holding");
  holding = setTimeout(() => { $("knob").classList.remove("holding"); draw(); }, 1000);
});
for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
  $("knob").addEventListener(type, () => { clearTimeout(holding); $("knob").classList.remove("holding"); });
}
$("knob").addEventListener("contextmenu", (event) => event.preventDefault());

$("buttons").addEventListener("click", (event) => {
  const action = event.target.dataset.do;
  if (!action) return;
  holdUntil = action === "toggle" ? Date.now() + 120000 : 0;
  if (action === "toggle") $("toggle").classList.toggle("paused");
  send(action);
});

// Touching or dragging the time bar jumps there; the order is sent when the finger lifts.
let seekUntil = 0, scrubbing = false;
function scrub(event) {
  const box = $("bar").getBoundingClientRect();
  const part = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
  song = { ...song, position: Math.round(part * song.duration), seen: Date.now() };
  seekUntil = Date.now() + 8000;
  progress();
}
$("bar").addEventListener("pointerdown", (event) => {
  if (!song.duration) return;
  scrubbing = true;
  $("bar").setPointerCapture(event.pointerId);
  scrub(event);
});
$("bar").addEventListener("pointermove", (event) => { if (scrubbing) scrub(event); });
$("bar").addEventListener("pointerup", () => {
  if (!scrubbing) return;
  scrubbing = false;
  dispatchEvent(new CustomEvent("deckseek", { detail: song.position })); // the picture jumps at once
  send(`seek:${song.position}`);
});

// Key icons drawn with the same dots as the level meter.
const GLYPHS = { previous: ["1000001", "1000111", "1011111", "1111111", "1011111", "1000111", "1000001"],
  next: ["1000001", "1110001", "1111101", "1111111", "1111101", "1110001", "1000001"],
  pause: ["0110110", "0110110", "0110110", "0110110", "0110110", "0110110", "0110110"],
  play: ["0100000", "0111000", "0111110", "0111111", "0111110", "0111000", "0100000"] };
for (const icon of document.querySelectorAll("[data-led]")) {
  icon.innerHTML = GLYPHS[icon.dataset.led].flatMap((row, y) => [...row].map((on, x) =>
    `<circle cx="${x * 5 + 2.5}" cy="${y * 5 + 2.5}" r="1.8" opacity="${on === "1" ? 1 : 0.12}"/>`)).join("");
}

// Tapping the sleeve plays that whole record from its first track.
$("cover").addEventListener("click", () => {
  if (!root.classList.contains("music")) return;
  $("state").textContent = "PONIENDO EL DISCO";
  send("album");
});

addEventListener("click", async (event) => {
  awake();
  if (!$("phrase").hidden) endPhrase();
  else if (!event.target.closest("button")) setTimeout(phrase, 300);
  try {
    await root.requestFullscreen({ navigationUI: "hide" });
    await screen.orientation.lock("landscape");
  } catch { /* already fullscreen or not allowed */ }
});
addEventListener("visibilitychange", () => { if (!document.hidden) awake(); });

fit();
document.fonts.ready.then(() => { if (!current) point(new Date().getFullYear()); });
awake();
for (const [job, every] of [[tick, 1000], [refresh, 30000], [care, 30000], [gif, 60000], [weather, 900000], [music, 1000], [progress, 1000], [matchMode, 15000]]) {
  job();
  setInterval(job, every);
}
setTimeout(phrase, 3000);
setInterval(phrase, 300000);

// Long names are shown whole: the title shrinks until it fits.
function fitTitle() {
  const title = $("title");
  let size = 24;
  title.style.fontSize = `${size}px`;
  while (size > 12 && title.scrollHeight > title.clientHeight) title.style.fontSize = `${--size}px`;
}
new MutationObserver(fitTitle).observe($("title"), { childList: true, characterData: true, subtree: true });
new ResizeObserver(fitTitle).observe($("track"));
document.fonts.ready.then(fitTitle);
