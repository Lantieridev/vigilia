// Pure helpers of the Vigilia screen: settings, strings and the small calculations. No DOM, so Node can test them
// (tests/js). In the page they live on window.VigiliaLib; under Node they are module.exports.
(function (root) {
  // Keep in step with DEFAULTS in scripts/config.py (a test compares the two).
  const DEFAULTS = { lang: "en", locale: "en-US", timezone: "", place: null, night: { from: 23, to: 8 }, teams: [] };

  const STRINGS = {
    en: {
      dial: "DIAL", cassette: "CASSETTE", mail: "MAIL", unread: "UNREAD", agents: "AGENTS", running: "RUNNING",
      server: "SERVER", connected: "CONNECTED", disconnected: "NO CONNECTION", serverDown: "▲ CANNOT REACH THE SERVER",
      allGood: "● ALL CLEAR", next: "NEXT", noReminders: "NO REMINDERS", nothingNoted: "Nothing scheduled",
      hint: "HOLD THE KNOB<br>FOR A RANDOM RECORD", tuning: "TUNING", tuneFail: "COULD NOT ASK", loadingRecord: "LOADING THE RECORD",
      playing: "▶︎ PLAYING", paused: "⏸︎ PAUSED", track: "track {n}", message: "MESSAGE", standby: "STANDBY",
      powerOut: "POWER OUT", powerOutFor: "POWER OUT · {time} ago", after: "NEXT UP", vs: "VS", live: "LIVE",
      final: "FULL TIME", today: "TODAY {time}", halftime: "HALF TIME", countdown: "STARTS IN {time}",
      versus: "{home} v {away}", pageMusic: "Music", pageIdle: "Idle", goal: "Goal", card: "Card",
      pagesLabel: "Pages", knobLabel: "Hold the knob to draw a random record", sliderLabel: "Seek",
      sliderText: "{pos} of {dur}", previous: "Previous", toggle: "Play or pause", nextTrack: "Next",
      eventsLabel: "Goals and cards", videoBlocked: "THIS VIDEO CAN ONLY BE WATCHED ON THE PC",
      sky: ["Clear", "Cloudy", "Fog", "Rain", "Snow", "Showers", "Snow", "Storm"],
    },
    es: {
      dial: "DIAL", cassette: "CASSETTE", mail: "CORREO", unread: "SIN LEER", agents: "AGENTES", running: "CORRIENDO",
      server: "SERVIDOR", connected: "CONECTADO", disconnected: "SIN CONEXIÓN", serverDown: "▲ SIN CONEXIÓN CON EL SERVIDOR",
      allGood: "● TODO EN ORDEN", next: "PRÓXIMO", noReminders: "SIN RECORDATORIOS", nothingNoted: "Nada anotado",
      hint: "MANTENÉ LA PERILLA<br>Y SALE UNO AL AZAR", tuning: "SINTONIZANDO", tuneFail: "NO PUDE PEDIRLO", loadingRecord: "PONIENDO EL DISCO",
      playing: "▶︎ SONANDO", paused: "⏸︎ EN PAUSA", track: "tema {n}", message: "MENSAJE", standby: "STANDBY",
      powerOut: "SIN LUZ", powerOutFor: "SIN LUZ · hace {time}", after: "DESPUÉS", vs: "VS", live: "EN VIVO",
      final: "FINAL", today: "HOY {time}", halftime: "ENTRETIEMPO", countdown: "FALTAN {time}",
      versus: "{home} contra {away}", pageMusic: "Música", pageIdle: "Reposo", goal: "Gol", card: "Tarjeta",
      pagesLabel: "Páginas", knobLabel: "Mantené apretada la perilla para sortear un disco", sliderLabel: "Adelantar o atrasar",
      sliderText: "{pos} de {dur}", previous: "Anterior", toggle: "Pausar o seguir", nextTrack: "Siguiente",
      eventsLabel: "Goles y tarjetas", videoBlocked: "ESTE VIDEO SE VE SOLO EN LA PC",
      sky: ["Despejado", "Nublado", "Niebla", "Lluvia", "Nieve", "Chaparrones", "Nieve", "Tormenta"],
    },
  };
  const SKY_MAX = [0, 3, 48, 67, 77, 82, 86, 99]; // WMO weather codes: the last code each label covers
  const SKY_GLYPHS = ["☀", "☁", "≡", "☂", "❄", "☂", "❄", "⚡"];

  // `override` laid over `base`: objects merge key by key, lists and scalars are replaced. Neither input changes.
  function merge(base, override) {
    const out = { ...base };
    for (const [key, value] of Object.entries(override || {})) {
      const plain = (x) => x && typeof x === "object" && !Array.isArray(x);
      out[key] = plain(value) && plain(base[key]) ? merge(base[key], value) : value;
    }
    return out;
  }

  // The settings the page runs with: the defaults under whatever the server sent. A bad answer leaves the defaults.
  function settings(sent) {
    const cfg = merge(DEFAULTS, sent && typeof sent === "object" ? sent : {});
    if (!STRINGS[cfg.lang]) cfg.lang = DEFAULTS.lang;
    return cfg;
  }

  // The text for a key in a language, with {name} slots filled; a missing key shows itself so the gap is visible.
  function translator(lang) {
    const table = STRINGS[lang] || STRINGS[DEFAULTS.lang];
    return (key, vars = {}) => {
      const text = table[key] ?? STRINGS[DEFAULTS.lang][key] ?? key;
      return typeof text === "string" ? text.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? "") : text;
    };
  }

  const two = (n) => String(n).padStart(2, "0");
  const clockOf = (s) => (s < 3600 ? `${Math.floor(s / 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}`) + `:${two(s % 60)}`;

  // Splits a phrase into short lines of whole words.
  function wrap(text, width = 18) {
    const lines = [""];
    for (const word of text.split(/\s+/)) {
      const last = lines[lines.length - 1];
      if (last && `${last} ${word}`.length > width) lines.push(word);
      else lines[lines.length - 1] = last ? `${last} ${word}` : word;
    }
    return lines;
  }

  const initials = (name) => {
    const words = name.trim().split(/\s+/);
    return /\d/.test(words[0]) ? words[0].toUpperCase() : words.map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  };

  // "5 min" or "2 h 05 min": how long ago the light went out.
  const elapsed = (minutes) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

  // "5 MIN" or "2 H 05 MIN" until a game starts; "" once it is time.
  function until(start, now) {
    const minutes = Math.max(0, Math.round((new Date(start) - now) / 60000));
    if (!minutes) return "";
    return minutes < 60 ? `${minutes} MIN` : `${Math.floor(minutes / 60)} H ${two(minutes % 60)} MIN`;
  }

  const pattern = (team) => new RegExp(team.match || team.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

  // The colour of the first followed team that plays in the game, or "".
  function colorOf(teams, game) {
    const found = teams.find((team) => team.color && [game.home, game.away].some((name) => pattern(team).test(name)));
    return found ? found.color : "";
  }

  // Whether `name` is the followed team of this game page (key = the team's key), so the other side can be shown.
  function isMine(teams, key, name) {
    const team = teams.find((x) => x.key === key);
    return team ? pattern(team).test(name) : false;
  }

  // The weather label for a WMO code.
  function skyLabel(code, labels) {
    const at = SKY_MAX.findIndex((max) => code <= max);
    return labels[at === -1 ? labels.length - 1 : at];
  }

  // Subtle weather glyph for a WMO code.
  function skyGlyph(code) {
    return skyLabel(code, SKY_GLYPHS);
  }

  // Whether the screen should be dimmed at this hour; a range may cross midnight (23 to 8), and equal edges never dim.
  function isNight(hour, night) {
    if (night.from === night.to) return false;
    return night.from > night.to ? hour >= night.from || hour < night.to : hour >= night.from && hour < night.to;
  }

  // Parses ?dim=FROM-TO (0..23) from a URL search string, or null when absent or invalid.
  function parseDim(search) {
    const m = /[?&]dim=(\d{1,2})-(\d{1,2})(?:&|$)/.exec(search || "");
    if (!m) return null;
    const from = Number(m[1]), to = Number(m[2]);
    return from <= 23 && to <= 23 ? { from, to } : null;
  }

  const SEEK_STEP = 5, SEEK_BIG = 30;
  // Where a key press moves the time bar, or null when the key is not one of its keys.
  function seekTarget(key, position, duration) {
    const moves = { ArrowLeft: position - SEEK_STEP, ArrowDown: position - SEEK_STEP, ArrowRight: position + SEEK_STEP,
      ArrowUp: position + SEEK_STEP, PageDown: position - SEEK_BIG, PageUp: position + SEEK_BIG, Home: 0, End: duration };
    return key in moves ? Math.max(0, Math.min(duration, moves[key])) : null;
  }

  // The ARIA slider values of the time bar at a position.
  // `speak(pos, dur)` words the position for a screen reader, e.g. "1:36 of 3:58".
  function sliderValues(at, duration, speak) {
    return { "aria-valuemin": 0, "aria-valuemax": duration, "aria-valuenow": at, "aria-valuetext": speak(clockOf(at), clockOf(duration)) };
  }

  const lib = { DEFAULTS, STRINGS, merge, settings, translator, clockOf, wrap, initials, elapsed, until, colorOf, isMine,
    skyLabel, skyGlyph, isNight, parseDim, seekTarget, sliderValues };
  if (typeof module !== "undefined" && module.exports) module.exports = lib;
  else root.VigiliaLib = lib;
})(typeof window !== "undefined" ? window : globalThis);
