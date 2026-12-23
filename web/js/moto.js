// Hi-fi deck screen fed by the phone's own server (/api/state) and Open-Meteo.
// boot.js loads this after the settings (window.VIGILIA), the strings (window.t) and lib.js (window.VigiliaLib).
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const lib = window.VigiliaLib, CFG = window.VIGILIA, t = window.t;
const zone = CFG.timezone ? { timeZone: CFG.timezone } : {};
const time = new Intl.DateTimeFormat(CFG.locale, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", ...zone });
const day = new Intl.DateTimeFormat(CFG.locale, { weekday: "short", day: "numeric", month: "short", ...zone });
let cutSince = null;

function tick() {
  const [h, m] = time.format(new Date()).split(":");
  for (const id of ["hm", "clock", "dark-hm"]) $(id).textContent = `${h}:${m}`;
  $("date").textContent = day.format(new Date()).replace(/[.,]/g, "");
  if (!cutSince) return;
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(cutSince)) / 60000));
  $("since").textContent = t("powerOutFor", { time: lib.elapsed(min) });
}

// Problems show in the idle box and, while music plays, under the track.
function report(text, bad) {
  $("status").textContent = text;
  $("status").classList.toggle("bad", bad);
  $("warn").textContent = bad ? text : "";
}

async function fetchJson(url, ms = 8000) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function refresh() {
  try {
    const d = await fetchJson("/api/state");
    cutSince = d.outage ? d.since || null : null;
    root.classList.toggle("outage", Boolean(d.outage));
    $("server").textContent = t("connected");
    $("server").classList.remove("bad");
    if (d.outage) return tick();
    $("mail").textContent = d.mail ?? "—";
    $("agents").textContent = d.agents ?? "—";
    $("mini").textContent = `✉ ${d.mail ?? "—"} · ⚙ ${d.agents ?? "—"} · ${$("hm").textContent}`;
    const next = d.reminders[0];
    $("reminder").textContent = next ? `${t("next")} · ${next.when.slice(11, 16)} ${next.task}` : t("noReminders");
    $("up-what").textContent = next ? `${next.when.slice(11, 16)} · ${next.task}` : t("nothingNoted");
    report(d.problems.length ? `▲ ${d.problems.join("; ")}` : t("allGood"), d.problems.length > 0);
  } catch {
    report(t("serverDown"), true);
    $("server").textContent = t("disconnected");
    $("server").classList.add("bad");
  }
}

// The weather shows only where there is a place: the server's own (/api/state) or the one in the settings.
async function weather() {
  try {
    let sent;
    try { sent = (await fetchJson("/api/state")).place; } catch { /* fall back to CFG.place */ }
    const [lat, lon] = sent || (CFG.place ? [CFG.place.lat, CFG.place.lon] : []);
    if (lat === undefined) return;
    const w = await fetchJson("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
      "&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min" +
      "&forecast_days=1&timezone=auto");
    const now = w.current;
    const label = lib.skyLabel(now.weather_code, t("sky"));
    const glyph = lib.skyGlyph(now.weather_code);
    $("sky").textContent = `${glyph} ${Math.round(now.temperature_2m)}° ${label} · ↑${Math.round(w.daily.temperature_2m_max[0])}° ` +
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
const wrap = lib.wrap;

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
  if (image.naturalWidth === 0) return;
  try {
    const canvas = Object.assign(document.createElement("canvas"), { width: 24, height: 24 });
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    pen.drawImage(image, 0, 0, 24, 24);
    const tone = dominant(pen.getImageData(0, 0, 24, 24).data);
    if (tone) root.style.setProperty("--tone", readable(...tone));
    else root.style.removeProperty("--tone"); // a black and white cover keeps the deck's own colour
  } catch {
    root.style.removeProperty("--tone");
  }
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
const clockOf = lib.clockOf;
let song = {};
// Advances every second between reports, so the bar does not jump.
function progress() {
  if (!song.duration) return;
  const elapsed = song.paused ? 0 : Math.floor((Date.now() - song.seen) / 1000);
  const at = Math.min(song.duration, song.position + elapsed);
  $("bar").firstChild.style.width = `${(100 * at) / song.duration}%`;
  $("pos").textContent = clockOf(at);
  $("dur").textContent = clockOf(song.duration);
  for (const [name, value] of Object.entries(lib.sliderValues(at, song.duration, (pos, dur) => t("sliderText", { pos, dur })))) $("bar").setAttribute(name, value);
}

// Release year from MusicBrainz (only artist and album are sent), remembered on the phone.
const YEARS_KEY = "vigilia:years";
const YEARS_MAX = 200;
const years = new Map();
try {
  const saved = JSON.parse(localStorage.getItem(YEARS_KEY) || "[]");
  if (Array.isArray(saved)) {
    for (const [k, v] of saved.slice(-YEARS_MAX)) {
      if (typeof k === "string" && Number(v) > 0) years.set(k, Number(v));
    }
  }
} catch {}

function saveYear(key, year) {
  years.delete(key);
  years.set(key, year);
  while (years.size > YEARS_MAX) years.delete(years.keys().next().value);
  try {
    const entries = [...years].filter(([, v]) => v > 0);
    localStorage.setItem(YEARS_KEY, JSON.stringify(entries));
  } catch {}
}

async function yearOf(artist, album) {
  const clean = (text) => text.replace(/\s*([([].*|- .*(remaster|edition|edición).*)$/i, "").replace(/["\\]/g, " ").trim();
  const key = `year:${artist}|${album}`;
  if (years.has(key)) return years.get(key);
  years.set(key, 0); // one request per album, even while it is pending
  if (!album) return 0;
  let year = 0;
  try {
    const query = `releasegroup:"${clean(album)}" AND artist:"${clean(artist)}"`;
    const found = await fetchJson(`https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=5&query=${encodeURIComponent(query)}`);
    const dates = (found["release-groups"] || []).filter((g) => g.score >= 90 && g["first-release-date"])
      .map((g) => Number(g["first-release-date"].slice(0, 4))).filter((y) => Number.isFinite(y) && y > 0);
    year = dates.length ? Math.min(...dates) : 0;
    if (year) saveYear(key, year);
  } catch { years.delete(key); }
  return year;
}

// The needle points at the year of what is playing.
let current = "";
async function showAlbum(p) {
  const key = (current = `${p.artist}|${p.album}`);
  const write = (year) => {
    $("album").textContent = [p.album, year || "", p.track ? t("track", { n: p.track }) : ""].filter(Boolean).join(" · ");
  };
  const cached = p.year || years.get(`year:${key}`);
  write(cached);
  if (cached && !root.classList.contains("tuning")) point(cached);
  const year = p.year || await yearOf(p.artist, p.album); // a server that knows the year spares the MusicBrainz lookup
  if (key !== current || !$("idle").hidden) return;
  write(year);
  if (!root.classList.contains("tuning")) point(year);
}

let realMusic = false; // a song with an artist is playing
let coverSrc = ""; // raw cover URL currently applied to #cover
let page = ""; // the page on screen: "music", "idle" or a game ("river|<start>")
const idleHeld = () => picked === "idle" && Date.now() - pickedAt < HOLD; // the idle page was picked by hand: it hides the player even while a song plays

let holdUntil = 0; // keeps the view after pausing from here, so there is a button to resume

// Synced lyrics: the phone finds them once per song (LRCLIB) and the screen follows the position by itself.
let lyr = { key: "", lines: [], ready: false, at: 0, i: -2 };
async function lyrics(p) {
  const key = `${p.artist}|${p.title}`;
  if (key !== lyr.key) lyr = { key, lines: [], ready: false, at: 0, i: -2 };
  if (lyr.ready || Date.now() - lyr.at < 3000) return;
  lyr.at = Date.now();
  try {
    const found = await fetchJson("/api/lyrics");
    if (found.key === key && lyr.key === key) { lyr.ready = found.ready; lyr.lines = found.lines; }
  } catch { /* try again in a few seconds */ }
}
function lyricTick() {
  const lines = lyr.lines, shown = lines.length > 0 && Boolean(song.duration) && realMusic;
  $("lyric").hidden = !shown;
  $("track").classList.toggle("lyrics", shown);
  if (!shown) return;
  const at = song.position + (song.paused ? 0 : (Date.now() - song.seen) / 1000);
  let i = -1;
  while (i + 1 < lines.length && lines[i + 1][0] <= at) i++;
  if (i === lyr.i) return;
  lyr.i = i;
  const text = (n) => (lines[n] ? lines[n][1] : "");
  $("ly-prev").textContent = text(i - 1);
  $("ly-now").textContent = text(i);
  $("ly-next").textContent = text(i + 1);
  $("lyric").classList.remove("turn");
  void $("lyric").offsetWidth;
  $("lyric").classList.add("turn");
}

async function music() {
  let p = {};
  try { p = await fetchJson("/api/playing"); } catch { /* back to idle */ }
  const heldPause = !p.playing && Date.now() < holdUntil;
  const paused = heldPause || Boolean(p.playing && p.paused);
  $("toggle").classList.toggle("paused", paused);
  $("state").textContent = paused ? t("paused") : t("playing");
  if (heldPause) { song.duration = 0; return; }
  const playing = Boolean(p.playing), on = playing && !idleHeld(), covered = on && Boolean(p.cover) && Boolean(p.artist);
  realMusic = playing && Boolean(p.artist);
  if (on) endPhrase();
  root.classList.toggle("music", on);
  root.classList.toggle("covered", covered);
  for (const [id, shown] of [["track", on], ["buttons", on], ["idle", !on], ["meters", !on], ["cover", covered]]) $(id).hidden = !shown;
  $("gif").hidden = covered || !$("gif").getAttribute("src");
  if (!covered) {
    coverSrc = "";
    root.style.removeProperty("--tone");
  }
  if (!on) {
    current = "";
    lyr = { key: "", lines: [], ready: false, at: 0, i: -2 };
    lyricTick();
    point(new Date().getFullYear());
    return;
  }
  $("title").textContent = p.title;
  $("artist").textContent = p.artist;
  showAlbum(p);
  if (realMusic) lyrics(p);
  if (covered && coverSrc !== p.cover) {
    coverSrc = p.cover;
    if ($("cover").getAttribute("src") !== p.cover) $("cover").src = p.cover;
    else paint($("cover"));
  }
  $("times").hidden = !p.duration;
  // After a seek, reports from before the jump are ignored until the PC catches up.
  const expected = song.position + (song.paused ? 0 : (Date.now() - song.seen) / 1000);
  if (Date.now() < seekUntil && Math.abs(p.position - expected) > 5) return;
  seekUntil = 0;
  song = { ...p, seen: Date.now() };
  progress();
}

// Pages: the player (when a song plays), the idle screen and one page per game of today, in the order the server lists them.
// The phone asks its own panel (/api/matches); a game of a team in the settings (teams) wears that team's colour.
const startFormat = new Intl.DateTimeFormat(CFG.locale, { hour: "2-digit", minute: "2-digit", hour12: false, ...zone });
const colorOf = (m) => lib.colorOf(CFG.teams, m);
const PAGE_ROWS = 5;
const HOLD = 120000; // a page picked by hand stays two minutes, then the home page comes back on its own
let games = [], empty = 0, picked = "", pickedAt = 0, shown = "";
const initials = lib.initials;
const gameId = (m) => `${m.key}|${m.start}`;
const isOver = (m) => m.over || m.details?.state === "post"; // the clock says so, or ESPN does
const pageIds = () => [...(realMusic ? ["music"] : []), "idle", ...games.map(gameId)];

function homePage() {
  const live = games.find((m) => m.live && !isOver(m)); // during a game its page is the home page; the first listed comes first
  return live ? gameId(live) : realMusic ? "music" : "idle";
}

function currentPage() {
  return picked && Date.now() - pickedAt < HOLD && pageIds().includes(picked) ? picked : homePage();
}

function pageLabel(id) {
  const m = games.find((g) => gameId(g) === id);
  return m ? t("versus", { home: m.home, away: m.away }) : id === "music" ? t("pageMusic") : t("pageIdle");
}

function countdown(start) {
  const left = lib.until(start, Date.now());
  return left && t("countdown", { time: left });
}

// The rows of one side: the goals and cards once there are any, else the starting eleven when it is known.
function sideRows(m, side) {
  const d = m.details || {};
  if ((d.events || []).length) return d.events.filter((e) => e.side === side).map((e) => ({ minute: e.minute, kind: e.kind, text: e.player || (e.kind === "goal" ? t("goal") : t("card")) }));
  return (d.lineups?.[side]?.players || []).map((p) => ({ minute: p.n, kind: "", text: p.name }));
}

// A side with more rows than fit rolls upwards slowly and without end; the list is drawn twice so the loop has no seam.
// It is only redrawn when its rows change, so the roll never restarts on its own.
const ROW_SECONDS = 2.4;
const drawnRows = {};
function drawRows(m) {
  for (const side of ["home", "away"]) {
    const rows = sideRows(m, side), signature = JSON.stringify(rows);
    if (drawnRows[side] === signature) continue;
    drawnRows[side] = signature;
    const rolling = rows.length > PAGE_ROWS, list = $(`events-${side}`);
    list.parentElement.classList.toggle("rolling", rolling);
    list.style.setProperty("--roll", `${rows.length * ROW_SECONDS}s`);
    list.replaceChildren(...(rolling ? [...rows, ...rows] : rows).map((e) => {
      const row = document.createElement("li");
      if (e.minute !== "") { const minute = document.createElement("b"); minute.textContent = e.minute; row.append(minute); }
      if (e.kind) { const icon = document.createElement("i"); icon.className = `ev ${e.kind}`; row.append(icon); }
      row.append(e.text);
      return row;
    }));
  }
}

const nextFormat = new Intl.DateTimeFormat(CFG.locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, ...zone });
// When the same page plays again: the other side's name and the day and hour, e.g. "Racing · mar 10 dic 20:00".
function nextGame(m) {
  const t = m.then;
  if (!t?.start) return "";
  const mine = (n) => lib.isMine(CFG.teams, m.key, n);
  return `${mine(t.home) ? t.away : t.home} · ${nextFormat.format(new Date(t.start)).replace(/[.,]/g, "")}`;
}

function drawGame(m) {
  const id = gameId(m), d = m.details || {};
  if (id !== shown) {
    shown = id;
    for (const side of ["home", "away"]) delete drawnRows[side];
    for (const [side, name, crest] of [["home", m.home, m.homeBadge], ["away", m.away, m.awayBadge]]) {
      $(`${side}-name`).textContent = name;
      if (crest) $(`${side}-crest`).src = crest; else $(`${side}-crest`).removeAttribute("src");
      $(`${side}-badge`).hidden = Boolean(crest); // a team without a crest (a Counter-Strike side) gets its initials in a ring
      $(`${side}-badge`).textContent = initials(name);
    }
    $("match-league").textContent = m.league || "";
  }
  $("match-page").textContent = m.venue || d.venue || ""; // the stadium (or the event, for a Counter-Strike series)
  const over = isOver(m), live = m.live && !over;
  $("match-state").classList.toggle("live", live);
  $("match-state").textContent = over ? t("final") : live ? t("live") : t("today", { time: startFormat.format(new Date(m.start)) });
  $("match-vs").textContent = d.score ? `${d.score[0]} – ${d.score[1]}` : t("vs");
  $("match-clock").textContent = over ? "" : live ? (/half ?time/i.test(d.status || "") ? t("halftime") : d.clock || "") : countdown(m.start);
  for (const side of ["home", "away"]) $(`${side}-form`).textContent = d.lineups?.[side]?.formation || "";
  const next = nextGame(m);
  $("match-next").hidden = !next;
  $("match-next-text").textContent = next;
  drawRows(m);
}

function applyPage() {
  const id = currentPage(), ids = pageIds(), m = games.find((g) => gameId(g) === id);
  const changed = id !== page;
  page = id;
  const nav = $("pages");
  if (nav.children.length !== ids.length || ids.some((x, i) => nav.children[i].dataset.page !== x)) {
    nav.replaceChildren(...ids.map((x) => {
      const dot = document.createElement("button");
      dot.dataset.page = x;
      dot.setAttribute("aria-label", pageLabel(x));
      dot.addEventListener("click", () => pick(x));
      return dot;
    }));
  }
  for (const dot of nav.children) dot.classList.toggle("on", dot.dataset.page === id);
  nav.hidden = ids.length < 2;
  $("match").hidden = !m;
  root.classList.toggle("match", Boolean(m));
  const color = m ? colorOf(m) : "";
  if (color) root.style.setProperty("--match-tone", color); else root.style.removeProperty("--match-tone");
  if (m) drawGame(m); else shown = "";
  if (changed) music(); // the player shows or hides with the page
}

function pick(id) {
  picked = id;
  pickedAt = Date.now();
  applyPage();
}

// One empty or lost answer is not the end of the day's games: what is on the screen stays until three in a row agree (45 s).
async function matchMode() {
  let list;
  try {
    list = (await fetchJson("/api/matches")).filter?.((m) => m?.home) ?? [];
  } catch { return; } // a slow or lost answer keeps what is on the screen
  if (!list.length && games.length && ++empty < 3) return;
  empty = 0;
  for (const m of list) { // just after a restart the details come a moment later: keep the ones already drawn
    const before = games.find((g) => gameId(g) === gameId(m));
    if (!m.details && before?.details) m.details = before.details;
  }
  games = list;
  applyPage();
}

setInterval(applyPage, 5000); // keeps the countdown and the state fresh
let swipe = null;
addEventListener("pointerdown", (e) => { swipe = e.target.closest("button, #bar") ? null : { x: e.clientX, y: e.clientY, at: performance.now() }; });
addEventListener("pointercancel", () => { swipe = null; });
addEventListener("pointerup", (e) => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, quick = performance.now() - swipe.at < 900;
  swipe = null;
  if (!quick || Math.abs(dx) < 60 || Math.abs(dy) > 70) return;
  const ids = pageIds(), at = ids.indexOf(page), next = ids[at + (dx < 0 ? 1 : -1)]; // slide left for the next page, right for the previous
  if (next) pick(next);
});

// The screen stays on only while visible. Against OLED burn-in: drift every minute, dim at night.
function care() {
  const [h, m] = time.format(new Date()).split(":").map(Number);
  const t = h * 60 + m;
  $("panel").style.translate = `${(t % 7) - 3}px ${(Math.floor(t / 7) % 5) - 2}px`;
  root.classList.toggle("night", lib.isNight(h, CFG.night));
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
  hint.textContent = t("tuning");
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
  send("draw").then((ok) => { if (!ok) stopTuning(t("tuneFail")); });
}
$("knob").addEventListener("pointerdown", () => {
  $("knob").classList.add("holding");
  holding = setTimeout(() => { $("knob").classList.remove("holding"); draw(); }, 1000);
});
for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
  $("knob").addEventListener(type, () => { clearTimeout(holding); $("knob").classList.remove("holding"); });
}
$("knob").addEventListener("contextmenu", (event) => event.preventDefault());
$("knob").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  draw();
});

function trigger(action) {
  holdUntil = action === "toggle" ? Date.now() + 120000 : 0;
  if (action === "toggle") $("toggle").classList.toggle("paused");
  send(action);
}

$("buttons").addEventListener("click", (event) => {
  const action = event.target.dataset.do;
  if (action) trigger(action);
});

addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target, tag = target && target.tagName;
  if (target === $("bar") || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
  if (event.key === " " && (tag === "BUTTON" || tag === "A")) return;
  const shortcuts = { " ": "toggle", ArrowLeft: "previous", ArrowRight: "next" };
  if (event.key in shortcuts) {
    event.preventDefault();
    trigger(shortcuts[event.key]);
  } else if (event.key === "d" || event.key === "D") {
    event.preventDefault();
    draw();
  }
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
const commitSeek = () => {
  dispatchEvent(new CustomEvent("deckseek", { detail: song.position })); // the picture jumps at once
  send(`seek:${song.position}`);
};
$("bar").addEventListener("pointerup", () => {
  if (!scrubbing) return;
  scrubbing = false;
  commitSeek();
});
// The bar is a slider: arrows move it 5 s, Page keys 30 s, Home and End go to the ends. Keys in a row send one order.
let keyed;
$("bar").addEventListener("keydown", (event) => {
  if (!song.duration) return;
  const elapsed = song.paused ? 0 : Math.floor((Date.now() - song.seen) / 1000);
  const target = lib.seekTarget(event.key, song.position + elapsed, song.duration);
  if (target === null) return;
  event.preventDefault();
  song = { ...song, position: target, seen: Date.now() };
  seekUntil = Date.now() + 8000;
  progress();
  clearTimeout(keyed);
  keyed = setTimeout(commitSeek, 350);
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
  $("state").textContent = t("loadingRecord");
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
for (const [job, every] of [[tick, 1000], [refresh, 30000], [care, 30000], [gif, 60000], [weather, 900000], [music, 1000], [progress, 1000], [lyricTick, 250], [matchMode, 15000]]) {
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
