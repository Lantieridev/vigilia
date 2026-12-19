const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("../../web/js/lib.js");

test("settings: the defaults stand when the server sent nothing or something unusable", () => {
  for (const sent of [null, undefined, "x", 5]) assert.deepEqual(lib.settings(sent), lib.DEFAULTS);
  assert.equal(lib.DEFAULTS.place, null);
  assert.deepEqual(lib.DEFAULTS.teams, []);
});

test("settings: what the server sent lays over the defaults, objects key by key", () => {
  const cfg = lib.settings({ lang: "es", locale: "es-AR", night: { to: 7 }, teams: [{ key: "a", name: "A" }] });
  assert.equal(cfg.lang, "es");
  assert.deepEqual(cfg.night, { from: 23, to: 7 });
  assert.equal(cfg.teams.length, 1);
  assert.equal(lib.DEFAULTS.night.to, 8); // the defaults did not change
});

test("settings: an unknown language falls back to English", () => {
  assert.equal(lib.settings({ lang: "xx" }).lang, "en");
});

test("translator: fills slots, falls back to English and shows a missing key as itself", () => {
  const en = lib.translator("en"), es = lib.translator("es");
  assert.equal(en("track", { n: 3 }), "track 3");
  assert.equal(es("track", { n: 3 }), "tema 3");
  assert.equal(es("countdown", { time: "5 MIN" }), "FALTAN 5 MIN");
  assert.equal(lib.translator("xx")("live"), "LIVE");
  assert.equal(en("nope"), "nope");
  assert.equal(en("track"), "track "); // an unfilled slot is blank, not "undefined"
  assert.equal(en("sky").length, 8);
});

test("strings: both languages define exactly the same keys", () => {
  assert.deepEqual(Object.keys(lib.STRINGS.es).sort(), Object.keys(lib.STRINGS.en).sort());
  assert.equal(lib.STRINGS.es.sky.length, lib.STRINGS.en.sky.length);
});

test("clockOf: minutes and seconds under an hour, hours beyond", () => {
  assert.equal(lib.clockOf(0), "0:00");
  assert.equal(lib.clockOf(96), "1:36");
  assert.equal(lib.clockOf(3599), "59:59");
  assert.equal(lib.clockOf(3600), "1:00:00");
  assert.equal(lib.clockOf(3725), "1:02:05");
});

test("wrap: breaks on whole words at the width and never drops a word", () => {
  assert.deepEqual(lib.wrap("Small steps, taken daily."), ["Small steps, taken", "daily."]);
  assert.deepEqual(lib.wrap("supercalifragilisticexpialidocious ok"), ["supercalifragilisticexpialidocious", "ok"]);
  assert.deepEqual(lib.wrap(""), [""]);
  assert.equal(lib.wrap("a b c d e f g h i j k l m n o p q r s t u v").join(" "), "a b c d e f g h i j k l m n o p q r s t u v");
});

test("initials: up to three letters, or the leading number of a team like 2020", () => {
  assert.equal(lib.initials("Harbor City"), "HC");
  assert.equal(lib.initials("Real Club Deportivo Espanyol"), "RCD");
  assert.equal(lib.initials("  Northfield  "), "N");
  assert.equal(lib.initials("1860 Munich"), "1860");
});

test("elapsed and until: short spans in minutes, long ones in hours", () => {
  assert.equal(lib.elapsed(5), "5 min");
  assert.equal(lib.elapsed(125), "2 h 5 min");
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(lib.until("2026-12-10T12:05:00Z", now), "5 MIN");
  assert.equal(lib.until("2026-12-10T14:05:00Z", now), "2 H 05 MIN");
  assert.equal(lib.until("2026-12-10T11:00:00Z", now), ""); // already started
});

test("colorOf and isMine: a followed team's colour and name, by its pattern or by its name", () => {
  const teams = [{ key: "river", name: "River Plate", match: "river", color: "#e4202c" },
    { key: "arg", name: "Argentina", match: "^argentina$", color: "#74acdf" },
    { key: "city", name: "City (FC)", color: "#6cabdd" }, { key: "plain", name: "Plain" }];
  assert.equal(lib.colorOf(teams, { home: "Club Atlético River Plate", away: "Boca" }), "#e4202c");
  assert.equal(lib.colorOf(teams, { home: "Chile", away: "Argentina" }), "#74acdf");
  assert.equal(lib.colorOf(teams, { home: "Argentina U20", away: "Chile" }), ""); // the exact pattern
  assert.equal(lib.colorOf(teams, { home: "city (fc)", away: "x" }), "#6cabdd"); // no pattern: the escaped name
  assert.equal(lib.colorOf(teams, { home: "Plain", away: "x" }), ""); // no colour, no wash
  assert.equal(lib.colorOf([], { home: "A", away: "B" }), "");
  assert.equal(lib.isMine(teams, "river", "River Plate"), true);
  assert.equal(lib.isMine(teams, "river", "Boca"), false);
  assert.equal(lib.isMine(teams, "unknown", "River Plate"), false);
});

test("skyLabel: each WMO code gets the label of the first range that holds it", () => {
  const labels = lib.STRINGS.en.sky;
  assert.equal(lib.skyLabel(0, labels), "Clear");
  assert.equal(lib.skyLabel(2, labels), "Cloudy");
  assert.equal(lib.skyLabel(45, labels), "Fog");
  assert.equal(lib.skyLabel(63, labels), "Rain");
  assert.equal(lib.skyLabel(95, labels), "Storm");
  assert.equal(lib.skyLabel(120, labels), "Storm"); // beyond the table: the last label
});

test("skyGlyph: each WMO code gets a subtle weather glyph matching its range", () => {
  assert.equal(lib.skyGlyph(0), "☀");
  assert.equal(lib.skyGlyph(2), "☁");
  assert.equal(lib.skyGlyph(45), "≡");
  assert.equal(lib.skyGlyph(63), "☂");
  assert.equal(lib.skyGlyph(75), "❄");
  assert.equal(lib.skyGlyph(80), "☂");
  assert.equal(lib.skyGlyph(85), "❄");
  assert.equal(lib.skyGlyph(95), "⚡");
  assert.equal(lib.skyGlyph(120), "⚡");
});

test("isNight: a range may cross midnight and equal edges never dim", () => {
  const night = { from: 23, to: 8 };
  for (const h of [23, 0, 7]) assert.equal(lib.isNight(h, night), true, `hour ${h}`);
  for (const h of [8, 12, 22]) assert.equal(lib.isNight(h, night), false, `hour ${h}`);
  assert.equal(lib.isNight(14, { from: 13, to: 15 }), true);
  assert.equal(lib.isNight(15, { from: 13, to: 15 }), false);
  assert.equal(lib.isNight(3, { from: 6, to: 6 }), false);
});

test("seekTarget: arrows move 5 s, page keys 30 s, Home and End the ends, always inside the song", () => {
  assert.equal(lib.seekTarget("ArrowRight", 10, 200), 15);
  assert.equal(lib.seekTarget("ArrowLeft", 10, 200), 5);
  assert.equal(lib.seekTarget("ArrowUp", 10, 200), 15);
  assert.equal(lib.seekTarget("ArrowDown", 10, 200), 5);
  assert.equal(lib.seekTarget("PageUp", 10, 200), 40);
  assert.equal(lib.seekTarget("PageDown", 10, 200), 0);
  assert.equal(lib.seekTarget("Home", 99, 200), 0);
  assert.equal(lib.seekTarget("End", 99, 200), 200);
  assert.equal(lib.seekTarget("ArrowRight", 198, 200), 200);
  assert.equal(lib.seekTarget("a", 10, 200), null);
});

test("sliderValues: the ARIA values of the bar, with the spoken position", () => {
  assert.deepEqual(lib.sliderValues(96, 238, (pos, dur) => lib.translator("en")("sliderText", { pos, dur })), {
    "aria-valuemin": 0, "aria-valuemax": 238, "aria-valuenow": 96, "aria-valuetext": "1:36 of 3:58" });
});

test("parseDim: parses ?dim=FROM-TO when both hours are 0..23 and ignores invalid values", () => {
  assert.deepEqual(lib.parseDim("?dim=22-07"), { from: 22, to: 7 });
  assert.deepEqual(lib.parseDim("?foo=1&dim=0-23"), { from: 0, to: 23 });
  assert.equal(lib.parseDim(""), null);
  assert.equal(lib.parseDim("?dim=24-07"), null);
  assert.equal(lib.parseDim("?dim=22-25"), null);
  assert.equal(lib.parseDim("?dim=bad"), null);
});
