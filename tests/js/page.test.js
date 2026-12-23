// Runs web/js/boot.js and web/js/moto.js against a small fake page, to pin what the screen does with the settings
// and the keyboard without a browser.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const WEB = path.join(__dirname, "..", "..", "web", "js");
const read = (name) => fs.readFileSync(path.join(WEB, name), "utf8");

class El {
  constructor(id) {
    this.id = id; this.textContent = ""; this.innerHTML = ""; this.hidden = false; this.dataset = {}; this.children = [];
    this.attrs = {}; this.handlers = {}; this.style = { setProperty() {}, removeProperty() {} }; this.firstChild = { style: {} };
    const on = new Set();
    this.classList = { add: (c) => on.add(c), remove: (c) => on.delete(c), contains: (c) => on.has(c), toggle: (c, f) => (f === undefined ? !on.delete(c) && on.add(c) : f ? on.add(c) : on.delete(c)) };
    this.parentElement = { classList: this.classList };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
  fire(type, event = {}) { for (const fn of this.handlers[type] || []) fn({ preventDefault() {}, ...event }); }
  querySelector() { return new El("q"); }
  replaceChildren(...kids) { this.children = kids; }
  append() {}
  getBoundingClientRect() { return { left: 0, width: 100 }; }
  setPointerCapture() {}
  closest() { return null; }
}

function page({ answers = {}, now = Date.parse("2026-12-10T12:00:00Z"), storage = new Map(), location = { search: "" } } = {}) {
  let clock = now;
  const els = new Map(), timers = [], sent = [];
  const get = (id) => els.get(id) || (els.set(id, new El(id)), els.get(id));
  const document = {
    getElementById: get, querySelectorAll: () => [], hidden: false, fonts: { ready: { then() {} } },
    documentElement: get("root"), createElement: (tag) => new El(tag), head: { append() {} },
  };
  const fetch = async (url, init = {}) => {
    sent.push([String(url), init.method || "GET", init.body, init.signal]);
    const body = answers[String(url).split("?")[0]];
    return { ok: body !== undefined, json: async () => { if (body === undefined) throw new Error("no"); return body; } };
  };
  const listeners = {};
  const sandbox = {
    document, fetch, console, Intl, AbortController, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } },
    Math, JSON, Promise, Number, String, Object, Array, Set, Map, RegExp, Error, parseInt, parseFloat, isNaN,
    setInterval: (fn, ms) => timers.push([fn, ms]), setTimeout: (fn, ms) => { timers.push([fn, ms, "once"]); return timers.length; }, clearTimeout() {}, clearInterval() {},
    localStorage: { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)) }, navigator: {}, screen: {}, location, performance: { now: () => 0 },
    innerWidth: 900, innerHeight: 400, MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn), dispatchEvent: () => {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  return { sandbox, els, get, timers, sent, listeners, advance: (ms) => { clock += ms; }, run: (code) => vm.runInContext(code, sandbox) };
}

const withSettings = (p, sent) => {
  p.run(read("lib.js"));
  p.sandbox.VIGILIA = p.sandbox.VigiliaLib.settings(sent);
  p.sandbox.t = p.sandbox.VigiliaLib.translator(p.sandbox.VIGILIA.lang);
};
const tick = () => new Promise((done) => setImmediate(done));

test("boot: asks for /config.json, applies the language to the page and falls back to the defaults", async () => {
  const p = page({ answers: { "/config.json": { lang: "es", locale: "es-AR" } } });
  const label = Object.assign(new El("l"), { dataset: { t: "mail" } });
  const html = Object.assign(new El("h"), { dataset: { tHtml: "hint" } });
  const aria = Object.assign(new El("a"), { dataset: { tLabel: "previous" } });
  p.sandbox.document.querySelectorAll = (sel) => (sel === "[data-t]" ? [label] : sel === "[data-t-html]" ? [html] : sel === "[data-t-label]" ? [aria] : []);
  p.run(read("lib.js"));
  p.run(read("boot.js"));
  await tick(); await tick();
  assert.equal(p.sandbox.VIGILIA.lang, "es");
  assert.equal(label.textContent, "CORREO");
  assert.match(html.innerHTML, /PERILLA/);
  assert.equal(aria.attrs["aria-label"], "Anterior");
  assert.equal(p.sandbox.document.documentElement.lang, "es");

  const down = page(); // no /config.json: the server is not ours to configure
  down.sandbox.document.querySelectorAll = () => [label];
  down.run(read("lib.js"));
  down.run(read("boot.js"));
  await tick(); await tick();
  assert.equal(down.sandbox.VIGILIA.lang, "en");
  assert.equal(label.textContent, "MAIL");

  const dimmed = page({ answers: { "/config.json": { night: { from: 23, to: 8 } } }, location: { search: "?dim=22-07" } });
  dimmed.run(read("lib.js"));
  dimmed.run(read("boot.js"));
  await tick(); await tick();
  assert.equal(dimmed.sandbox.VIGILIA.night.from, 22);
  assert.equal(dimmed.sandbox.VIGILIA.night.to, 7);
});

function started(sent = {}, answers = {}) {
  const p = page({ answers });
  withSettings(p, sent);
  p.run(read("moto.js"));
  return p;
}

test("moto: the clock follows the locale of the settings", () => {
  const en = started({ locale: "en-US", timezone: "UTC" });
  assert.match(en.get("date").textContent, /Thu/);
  const es = started({ locale: "es-AR", timezone: "UTC" });
  assert.match(es.get("date").textContent, /jue/);
  assert.equal(es.get("hm").textContent, "12:00");
});

test("moto: the idle box speaks the language of the settings", async () => {
  const state = { mail: 2, agents: 1, problems: [], reminders: [{ when: "2026-12-10T15:30", task: "Call" }] };
  const en = started({}, { "/api/state": state });
  await tick(); await tick();
  assert.equal(en.get("reminder").textContent, "NEXT · 15:30 Call");
  assert.equal(en.get("status").textContent, "● ALL CLEAR");
  const es = started({ lang: "es" }, { "/api/state": state });
  await tick(); await tick();
  assert.equal(es.get("reminder").textContent, "PRÓXIMO · 15:30 Call");
  assert.equal(es.get("status").textContent, "● TODO EN ORDEN");
});

test("moto: a server that is down is said in the language of the settings", async () => {
  const p = started({ lang: "es" });
  await tick(); await tick();
  assert.equal(p.get("server").textContent, "SIN CONEXIÓN");
  assert.equal(p.get("status").textContent, "▲ SIN CONEXIÓN CON EL SERVIDOR");
});

test("moto: the weather only asks for a forecast where there is a place", async () => {
  const none = started({}, { "/api/state": { reminders: [], problems: [] } });
  await tick(); await tick();
  assert.equal(none.sent.some(([url]) => url.includes("open-meteo")), false);
  const set = started({ place: { lat: 40.4, lon: -3.7 } }, { "/api/state": { reminders: [], problems: [] },
    "https://api.open-meteo.com/v1/forecast": { current: { temperature_2m: 20.4, weather_code: 0 }, daily: { temperature_2m_max: [25], temperature_2m_min: [11] } } });
  await tick(); await tick(); await tick();
  const call = set.sent.find(([url]) => url.includes("open-meteo"));
  assert.match(call[0], /latitude=40\.4&longitude=-3\.7/);
  assert.equal(set.get("sky").textContent, "☀ 20° Clear · ↑25° ↓11°");
});

test("moto: the time bar is a keyboard slider with ARIA values that follow the song", async () => {
  const song = { playing: true, title: "T", artist: "A", album: "B", track: 1, cover: "", duration: 200, position: 50 };
  const p = started({}, { "/api/playing": song, "/api/state": { reminders: [], problems: [] } });
  await tick(); await tick();
  const bar = p.get("bar");
  assert.equal(bar.attrs["aria-valuemin"], "0");
  assert.equal(bar.attrs["aria-valuemax"], "200");
  assert.equal(bar.attrs["aria-valuenow"], "50");
  assert.equal(bar.attrs["aria-valuetext"], "0:50 of 3:20");

  let ignored = false;
  bar.fire("keydown", { key: "x", preventDefault() { ignored = true; } });
  assert.equal(ignored, false); // not a slider key: left alone
  bar.fire("keydown", { key: "ArrowRight" });
  bar.fire("keydown", { key: "ArrowRight" });
  assert.equal(bar.attrs["aria-valuenow"], "60"); // two presses, 5 s each
  const seek = p.timers.find(([, ms, kind]) => ms === 350 && kind === "once");
  assert.ok(seek, "the order is sent after the last key, not after each");
  seek[0]();
  assert.deepEqual(p.sent.filter(([url]) => url === "/api/command").map(([, method, body]) => [method, body]), [["POST", "seek:60"]]);
  bar.fire("keydown", { key: "Home" });
  assert.equal(bar.attrs["aria-valuenow"], "0");
  bar.fire("keydown", { key: "End" });
  assert.equal(bar.attrs["aria-valuenow"], "200");
});

test("moto: the bar ignores the keyboard while nothing plays", async () => {
  const p = started({}, { "/api/state": { reminders: [], problems: [] } });
  await tick();
  let handled = false;
  p.get("bar").fire("keydown", { key: "ArrowRight", preventDefault() { handled = true; } });
  assert.equal(handled, false);
});

test("moto: a year sent by the server is shown without asking MusicBrainz", async () => {
  const song = { playing: true, title: "T", artist: "A", album: "B", year: 1998, track: 2, cover: "", duration: 200, position: 5 };
  const p = started({}, { "/api/playing": song, "/api/state": { reminders: [], problems: [] } });
  await tick(); await tick(); await tick();
  assert.equal(p.get("album").textContent, "B · 1998 · track 2");
  assert.equal(p.sent.some(([url]) => url.includes("musicbrainz")), false);
});

test("moto: MusicBrainz release-year cache persists in localStorage across reloads", async () => {
  const storage = new Map();
  const song = { playing: true, title: "T", artist: "A", album: "B", track: 2, cover: "", duration: 200, position: 5 };
  const mb = { "release-groups": [{ score: 100, "first-release-date": "1991-09-24" }] };
  const first = page({ answers: { "/api/playing": song, "/api/state": { reminders: [], problems: [] }, "https://musicbrainz.org/ws/2/release-group/": mb }, storage });
  withSettings(first, {});
  first.run(read("moto.js"));
  await tick(); await tick(); await tick();
  assert.equal(first.get("album").textContent, "B · 1991 · track 2");
  assert.equal(first.sent.some(([url]) => url.includes("musicbrainz")), true);
  assert.equal(storage.has("vigilia:years"), true);

  const second = page({ answers: { "/api/playing": song, "/api/state": { reminders: [], problems: [] } }, storage });
  withSettings(second, {});
  second.run(read("moto.js"));
  await tick(); await tick(); await tick();
  assert.equal(second.get("album").textContent, "B · 1991 · track 2");
  assert.equal(second.sent.some(([url]) => url.includes("musicbrainz")), false);
});

test("moto: keyboard shortcuts trigger toggle, previous, next and draw", async () => {
  const p = started({}, { "/api/state": { reminders: [], problems: [] } });
  await tick();
  const fire = (key) => {
    let prevented = false;
    for (const fn of p.listeners.keydown || []) fn({ key, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.equal(fire(" "), true);
  assert.equal(fire("ArrowLeft"), true);
  assert.equal(fire("ArrowRight"), true);
  assert.equal(fire("d"), true);
  assert.equal(fire("D"), true);
  assert.equal(fire("x"), false);
  const commands = p.sent.filter(([url]) => url === "/api/command").map(([, , body]) => body);
  assert.deepEqual(commands, ["toggle", "previous", "next", "draw", "draw"]);
});

test("moto: state, playing, lyrics, and weather fetches pass an AbortSignal", async () => {
  const song = { playing: true, title: "T", artist: "A", album: "B", year: 1998, track: 2, cover: "", duration: 200, position: 5 };
  const p = started(
    { place: { lat: 40.4, lon: -3.7 } },
    {
      "/api/state": { reminders: [], problems: [] },
      "/api/playing": song,
      "/api/lyrics": { key: "A|T", ready: true, lines: [] },
      "https://api.open-meteo.com": { current: { temperature_2m: 20, weather_code: 0 }, daily: { temperature_2m_max: [25], temperature_2m_min: [15] } },
    },
  );
  await tick(); await tick(); await tick();
  for (const prefix of ["/api/state", "/api/playing", "/api/lyrics", "https://api.open-meteo.com"]) {
    const call = p.sent.find(([url]) => url.startsWith(prefix));
    assert.ok(call, `expected fetch for ${prefix}`);
    assert.equal(typeof call[3]?.aborted, "boolean", `expected AbortSignal for ${prefix}`);
  }
});

test("moto: paused flag from /api/playing keeps paused UI and freezes progress and lyrics", async () => {
  const playing = { playing: true, paused: true, title: "T", artist: "A", album: "B", year: 1998, track: 2, cover: "", duration: 200, position: 50 };
  const answers = {
    "/api/state": { reminders: [], problems: [] },
    "/api/playing": playing,
    "/api/lyrics": { key: "A|T", ready: true, lines: [[45, "At 45"], [55, "At 55"]] },
  };
  const p = started({}, answers);
  await tick(); await tick(); await tick();
  const progressFn = p.timers.find(([fn]) => fn.name === "progress")[0];
  const lyricFn = p.timers.find(([fn]) => fn.name === "lyricTick")[0];
  const musicFn = p.timers.find(([fn]) => fn.name === "music")[0];
  lyricFn();
  assert.equal(p.get("toggle").classList.contains("paused"), true);
  assert.equal(p.get("state").textContent, "⏸︎ PAUSED");
  assert.equal(p.get("bar").attrs["aria-valuenow"], "50");
  assert.equal(p.get("ly-now").textContent, "At 45");

  // Even after 10 seconds pass, paused playback stays frozen at position 50
  p.advance(10000);
  progressFn();
  lyricFn();
  assert.equal(p.get("bar").attrs["aria-valuenow"], "50");
  assert.equal(p.get("pos").textContent, "0:50");
  assert.equal(p.get("ly-now").textContent, "At 45");

  // Once unpaused, playback state updates and elapsed time advances again
  playing.paused = false;
  await musicFn();
  p.advance(10000);
  progressFn();
  lyricFn();
  assert.equal(p.get("toggle").classList.contains("paused"), false);
  assert.equal(p.get("state").textContent, "▶︎ PLAYING");
  assert.equal(p.get("bar").attrs["aria-valuenow"], "60");
  assert.equal(p.get("ly-now").textContent, "At 55");
});

test("moto: relative cover URL is assigned once across polls and tainted canvas in paint() does not break playback", async () => {
  const song = { playing: true, title: "T", artist: "A", album: "B", year: 1998, track: 2, cover: "/cover.jpg", duration: 200, position: 50 };
  const p = page({ answers: { "/api/state": { reminders: [], problems: [] }, "/api/playing": song } });
  const cover = p.get("cover");
  let srcWrites = 0;
  Object.defineProperty(cover, "src", {
    get() { return cover.attrs.src ? `http://127.0.0.1:8799${cover.attrs.src}` : ""; },
    set(v) { srcWrites += 1; cover.attrs.src = String(v); },
  });
  let removedTone = false;
  p.get("root").style.removeProperty = (prop) => { if (prop === "--tone") removedTone = true; };
  const origCreate = p.sandbox.document.createElement;
  p.sandbox.document.createElement = (tag) => {
    const el = origCreate(tag);
    if (tag === "canvas") {
      el.getContext = () => ({
        drawImage() {},
        getImageData() { throw new Error("SecurityError: tainted canvas"); },
      });
    }
    return el;
  };
  withSettings(p, {});
  p.run(read("moto.js"));
  await tick(); await tick();
  const musicFn = p.timers.find(([fn]) => fn.name === "music")[0];
  await musicFn();
  await musicFn();
  assert.equal(srcWrites, 1, "relative cover URL must not be reassigned on every poll");

  // Re-showing the same cover after a gap calls paint() safely even on a tainted canvas
  p.get("root").classList.remove("covered");
  cover.fire("load");
  assert.equal(removedTone, true, "tainted canvas should clear --tone instead of throwing");
  removedTone = false;
  song.playing = false;
  await musicFn();
  song.playing = true;
  song.position = 75;
  await musicFn();
  assert.equal(srcWrites, 1, "re-showing the same cover should not reassign src");
  assert.equal(removedTone, true, "re-showing the same cover should call paint() and handle tainted canvas");
  assert.equal(p.get("bar").attrs["aria-valuenow"], "75");
});

test("moto: Space does not hijack focused buttons/links, contentEditable is ignored, and #knob activates with Enter/Space", async () => {
  const p = started({}, { "/api/state": { reminders: [], problems: [] } });
  await tick();
  const fireGlobal = (event) => {
    let prevented = false;
    for (const fn of p.listeners.keydown || []) fn({ preventDefault() { prevented = true; }, ...event });
    return prevented;
  };
  assert.equal(fireGlobal({ key: " ", target: { tagName: "BUTTON" } }), false);
  assert.equal(fireGlobal({ key: " ", target: { tagName: "A" } }), false);
  assert.equal(fireGlobal({ key: "d", target: { tagName: "DIV", isContentEditable: true } }), false);
  assert.deepEqual(p.sent.filter(([url]) => url === "/api/command"), []);

  // Focusing #knob and pressing Enter or Space triggers draw() without sending toggle
  let knobPrevented = 0;
  for (const key of ["Enter", " "]) {
    const ev = { key, defaultPrevented: false, target: { tagName: "BUTTON" }, preventDefault() { this.defaultPrevented = true; knobPrevented += 1; } };
    p.get("knob").fire("keydown", ev);
    for (const fn of p.listeners.keydown || []) fn(ev);
  }
  assert.equal(knobPrevented, 2);
  const commands = p.sent.filter(([url]) => url === "/api/command").map(([, , body]) => body);
  assert.deepEqual(commands, ["draw", "draw"]);
});

test("moto: weather falls back to configured place when /api/state fails, fetchJson rejects non-ok responses, and yearOf ignores NaN dates", async () => {
  // 1) /api/state is down, but CFG.place is configured -> Open-Meteo still runs
  const wx = started(
    { place: { lat: 40.4, lon: -3.7 } },
    { "https://api.open-meteo.com/v1/forecast": { current: { temperature_2m: 20.4, weather_code: 0 }, daily: { temperature_2m_max: [25], temperature_2m_min: [11] } } },
  );
  await tick(); await tick(); await tick();
  assert.equal(wx.get("sky").textContent, "☀ 20° Clear · ↑25° ↓11°");

  // 2) HTTP 500 with a JSON body must not be accepted as connected state
  const errPage = page();
  errPage.sandbox.fetch = async (url, init = {}) => {
    errPage.sent.push([String(url), init.method || "GET", init.body, init.signal]);
    if (String(url) === "/api/state") return { ok: false, status: 500, json: async () => ({ mail: 9, agents: 1, reminders: [], problems: [] }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  withSettings(errPage, {});
  errPage.run(read("moto.js"));
  await tick(); await tick();
  assert.equal(errPage.get("server").textContent, "NO CONNECTION");

  // 3) yearOf passes AbortSignal and ignores non-numeric first-release-date
  const mb = { "release-groups": [{ score: 100, "first-release-date": "????" }, { score: 95, "first-release-date": "1994-05-01" }] };
  const song = { playing: true, title: "T", artist: "A", album: "B", track: 1, cover: "", duration: 200, position: 5 };
  const yr = started({}, { "/api/state": { reminders: [], problems: [] }, "/api/playing": song, "https://musicbrainz.org/ws/2/release-group/": mb });
  await tick(); await tick(); await tick();
  const mbCall = yr.sent.find(([url]) => url.startsWith("https://musicbrainz.org"));
  assert.ok(mbCall);
  assert.equal(typeof mbCall[3]?.aborted, "boolean");
  assert.equal(yr.get("album").textContent, "B · 1994 · track 1");
});

test("video: blocked-embed notice uses the configured language and shows only on YouTube embed errors 101/150", () => {
  function runVideo(lang) {
    const p = page({ answers: { "/api/video": {}, "/api/level": 0 } });
    const appended = [];
    p.get("stage").append = (el) => appended.push(el);
    const origCreate = p.sandbox.document.createElement;
    p.sandbox.document.createElement = (tag) => {
      const el = origCreate(tag);
      if (tag === "canvas") el.getContext = () => ({ clearRect() {}, fillRect() {} });
      return el;
    };
    p.sandbox.getComputedStyle = () => ({ getPropertyValue: () => "#e8e2d6" });
    let events;
    p.sandbox.YT = {
      PlayerState: { PLAYING: 1 },
      Player: class {
        constructor(_id, opts) { events = opts.events; }
        mute() {}
        unloadModule() {}
        pauseVideo() {}
      },
    };
    withSettings(p, { lang });
    p.run(read("video.js"));
    p.sandbox.onYouTubeIframeAPIReady();
    return { blocked: appended.find((el) => el.id === "blocked"), events };
  }

  const en = runVideo("en");
  assert.ok(en.blocked);
  assert.equal(en.blocked.hidden, true);
  assert.equal(en.blocked.textContent, "THIS VIDEO CAN ONLY BE WATCHED ON THE PC");
  en.events.onError({ data: 150 });
  assert.equal(en.blocked.hidden, false);
  en.events.onError({ data: 2 });
  assert.equal(en.blocked.hidden, true);

  const es = runVideo("es");
  assert.equal(es.blocked.textContent, "ESTE VIDEO SE VE SOLO EN LA PC");
});
