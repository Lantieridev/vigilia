<div align="center">

# Vigilia

**An old phone, a stand, and a screen that has something to say.**

A hi-fi deck for your desk: the clock, the song that's playing, the next thing on your list and a line to start the day, all on one landscape screen. English and Spanish out of the box, and every personal detail (language, city, teams, night hours) lives in one settings file.

<br>

<img src="docs/images/vigilia-music.png" width="900" alt="Vigilia in landscape: cover art, track and synced lyrics, a time bar, transport keys and a volume knob">

<br>

[![Vanilla JS](https://img.shields.io/badge/frontend-vanilla%20JS-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](#how-it-works)
[![No build step](https://img.shields.io/badge/build%20step-none-82f59b?style=flat-square)](#how-it-works)
[![Languages](https://img.shields.io/badge/screen-English%20%C2%B7%20espa%C3%B1ol-c1272d?style=flat-square)](#languages)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

</div>

---

## Look at it first

Every picture below was made by this repo's own demo server, so the data on them is invented.

<table>
<tr>
<td width="50%"><img src="docs/images/vigilia-clock.png" alt="Idle scene with a year dial, a big clock, the weather, the next reminder, unread mail and running agents"><br><sub><b>Idle.</b> The time, the weather, the next reminder, unread mail and how many agents are running. A dial of years, 1985 to today, runs across the top.</sub></td>
<td width="50%"><img src="docs/images/vigilia-match.png" alt="A live match page: crests, score, clock, goals and cards, and the next game"><br><sub><b>A game.</b> One page per game of the day for the teams you follow, in their colours, with goals, cards and what is on next.</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/vigilia-message.gif" alt="A phrase typing itself out in three different voices"><br><sub><b>A line for the day.</b> Every five minutes a phrase types itself out in three voices, then leaves. It never interrupts music.</sub></td>
</tr>
</table>

## What you get

**It behaves like a piece of audio gear.**

- **A dial that knows the year.** The strip across the top runs from 1985 to today (older albums stretch it back) and its needle lands on the release year of what is playing.
- **A knob that deals a record.** Hold it for a second and the PC puts on a random album; a stray touch does nothing.
- **Tap the cover, hear the whole record.** It starts from track one.
- **Real controls.** Previous, pause, next, and a time bar you can drag, or move with the keyboard (arrows ±5 s, Page keys ±30 s, Home and End).
- **The screen takes its colours from the cover.**

**It stays out of the way.**

- **Phrases never interrupt music.**
- **Power cut? It goes black.** A standby clock says how long the light has been out.
- **Made for a screen that stays on.** The layout drifts a pixel or two every minute against burn-in and dims itself at night (hours are a setting).
- **A video on your PC becomes a companion.** Watch something in another tab and Vigilia plays it too, in sync.

## Requirements

| You need | For |
| --- | --- |
| Python 3.11 or newer | the demo server, the setup script and the calendar feed (no packages to install) |
| A browser (any phone or desktop) | the screen itself |
| Node.js 20 or newer *(optional)* | only to run the page tests |
| Internet *(optional)* | web fonts, the weather ([Open-Meteo](https://open-meteo.com), no key) and release years ([MusicBrainz](https://musicbrainz.org), no key) |

## Install

```bash
git clone https://github.com/Lantieridev/vigilia.git
cd vigilia
python scripts/setup.py                 # checks Python, writes vigilia.config.json, turns on the commit hook
python scripts/demo_server.py music --config vigilia.config.json
```

Open `http://127.0.0.1:8799/` (resize the window to a landscape phone shape, or use the browser's device toolbar). Swap `music` for `clock`, `message`, `match` or `outage` to see the other scenes.

`setup.py` takes flags so one command is enough:

```bash
python scripts/setup.py --lang es --timezone Europe/Madrid --lat 40.4 --lon -3.7
python scripts/setup.py --preset ricotera      # start from a file in presets/
```

It never overwrites an existing `vigilia.config.json` (add `--force` to). Skip it entirely if you like: with no settings file the defaults apply.

### Put it on a phone

Open the server's address in the phone's browser (the demo server listens on `127.0.0.1:8799` by default; pass `--host 0.0.0.0 --port 8799` to listen on your LAN or put your own server in front), add the page to the home screen and tap once: Vigilia goes fullscreen and locks to landscape.

## Configuration

Settings live in **`vigilia.config.json`** at the repo root (git-ignored, so your coordinates and teams never get committed). Copy [`vigilia.config.example.json`](vigilia.config.example.json) or run `scripts/setup.py`. Only the keys you write change; the rest keep their default. Point at another file with `--config path` or the `VIGILIA_CONFIG` environment variable (the flag wins).

| Key | Default | What it does |
| --- | --- | --- |
| `lang` | `"en"` | Language of every label on the screen: `"en"` or `"es"`. |
| `locale` | `"en-US"` | How dates and times are written, any [BCP 47](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl#locales_argument) tag (`"en-GB"`, `"es-AR"`, `"de-DE"`). |
| `timezone` | `""` | An IANA name such as `"Europe/Madrid"`. Empty uses the device's own. |
| `place` | `null` | `{"lat": 40.4, "lon": -3.7}` turns the weather on. `null` leaves it off, and nothing is asked of Open-Meteo. |
| `night.from`, `night.to` | `23`, `8` | Hours (0 to 23) between which the screen dims. A range may cross midnight; equal values never dim. Can also be overridden per screen with `?dim=22-07`. |
| `teams` | `[]` | Teams to follow, see below. |
| `phrases` | `[]` | Lines for the message window in the demo server (your own server sends its own). Empty uses one built-in line. |
| `calendar.title` | `"Fixtures"` | Name of the calendar feed and its page. |
| `calendar.file` | `"fixtures.ics"` | File name of the published feed. |
| `calendar.url` | `""` | Where you publish it; shown on the feed's page. |
| `calendar.api` | TheSportsDB's free test key URL | Where fixtures come from. |
| `calendar.leagues` | `{}` | Rename competitions: `{"english premier league": "Premier League"}` (lower-case key as the API words it). |

A **team** is `{"key": "city", "name": "City FC", "match": "city", "id": 133604, "color": "#6cabdd"}`:

- `key` identifies the team in your server's `/api/matches` answers; `name` is shown.
- `match` is a case-insensitive regular expression that recognises the team's name in a game (`"^argentina$"` to skip `Argentina U20`); it defaults to the name itself.
- `color` washes that team's game pages. Leave it out for the default look.
- `id` is the [TheSportsDB](https://www.thesportsdb.com) team id, used only by the calendar feed. Find it in the team's page URL.

A bad value stops the script that read it with a message naming the setting (`lang must be one of en, es, not 'fr'`), never a silent fallback. Unknown keys are refused too, so typos show up.

### Presets and the original setup

`presets/` holds complete settings files you can start from. [`presets/ricotera.json`](presets/ricotera.json) is the author's own setup: Spanish, `es-AR`, River Plate and Argentina with their colours, and a Spanish league map for the calendar. The `ricotera` branch keeps the project as it was before the settings file existed.

### Languages

The screen has two string tables, English and Spanish, in [`web/js/lib.js`](web/js/lib.js) (`STRINGS`). To add a language, copy the `en` table under a new code, translate it, and add the code to `LANGS` in `scripts/config.py`. A test fails if two languages do not define exactly the same keys.

## How it works

```
 your server                         phone or any browser
 +----------------------+            +------------------------------+
 | /config.json         |            | web/moto.html                |
 | /api/state, /playing |--HTTP----->| boot.js  loads settings      |
 | /api/matches, /video |            | moto.js  video.js            |
 | media session, mail  |            | moto.css (900x400, scaled)   |
 +----------------------+            +------------------------------+
```

The screen is one static page: no framework, no bundler, no dependencies. It is laid out at 900×400 and scaled to whatever screen you give it. `boot.js` asks for `/config.json` first (a server without it just gets the defaults), writes the strings into the page, then starts the rest. It then polls once a second for music and every thirty seconds for the rest:

| Endpoint | What it returns |
| --- | --- |
| `GET /config.json` | the page's settings: `lang`, `locale`, `timezone`, `place`, `night`, `teams` (`scripts/config.py` `web()` builds it) |
| `GET /api/state` | unread mail, running agents, reminders, problems, power cut flag, and optionally a `place` as `[lat, lon]` that wins over the settings |
| `GET /api/playing` | title, artist, album, optional `year` (skips the MusicBrainz lookup), track number, cover URL, duration, position |
| `GET /api/lyrics` | synced lyrics for the song, `[[seconds, "line"], ...]` |
| `GET /api/matches` | the games of the day, one page each |
| `GET /api/video` | the video being watched on the PC and its position |
| `GET /api/level` | the PC's output volume as an integer from 0 to 100 (0 when silent); drives the level meter on the video page |
| `POST /api/command` | `previous`, `toggle`, `next`, `seek:<seconds>`, `draw`, `album` |
| `GET /frases.json`, `/gifs.json` | phrases and GIFs kept on the phone |

This repo ships the **screen**, a complete **demo server** that implements that contract with invented data ([`scripts/demo_server.py`](scripts/demo_server.py), about 100 lines) and the **calendar feed**. Reading a real media session, mail or agents depends on your operating system and accounts, so that server is yours to write: any language works as long as it answers the table above. The demo server is the reference, and it already serves your settings and your phrases.

## A calendar of the games

The teams in your settings can also be published as a calendar feed your phone subscribes to, with no alarm and no key:

```bash
python scripts/matches_feed.py site --config vigilia.config.json   # writes site/<calendar.file> and site/index.html
```

To publish it automatically with GitHub Pages: enable Pages (source: GitHub Actions) in your fork, set the repository variable `VIGILIA_CONFIG` to a settings file that is committed in the repo (for example `presets/ricotera.json`, or your own copy of the example), and the `calendar` workflow rebuilds the feed every six hours from TheSportsDB. Unset, it builds from `vigilia.config.example.json`. In Google Calendar choose *Other calendars → From URL* and paste the link.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| `python scripts/setup.py` says Python 3.11 is needed | Install a newer Python; the scripts use only its standard library. |
| `settings file not found: …` | The path from `--config` or `VIGILIA_CONFIG` does not exist. Without either, `./vigilia.config.json` is optional. |
| `unknown setting: …` or `lang must be one of …` | The settings file has a typo or a bad value; the message names it. Compare with `vigilia.config.example.json`. |
| The screen shows English although I set `"lang": "es"` | The page got no settings. Open `/config.json` on your server: it must return JSON. A server that does not implement it always gets the defaults. |
| No weather | Set `place` (or send `place` from `/api/state`), and check the device can reach `api.open-meteo.com`. |
| Time is an hour off | Set `timezone` to an IANA name; empty uses the device's clock. |
| Fonts look wrong offline | The web fonts come from Google Fonts; offline the browser falls back to system fonts. Everything else still works. |
| The knob or keys do nothing | The demo server accepts commands but does nothing with them. A real server must handle `POST /api/command`. |
| Calendar feed workflow publishes the wrong teams | Set the `VIGILIA_CONFIG` repository variable to the settings file you want. |
| `no team with an id in the settings` | The feed needs at least one team with a TheSportsDB `id`. |
| Page tests fail with `node: command not found` | Install Node.js 20+, or skip them: Python tests run on their own. |

## Development

```bash
python -m unittest discover -s tests        # settings, demo server, setup script, calendar feed
node --test tests/js/*.test.js              # the page: strings, helpers, settings, keyboard slider
git config core.hooksPath .githooks         # the same checks plus a secret scan before every commit
```

CI runs both suites and a coverage gate for the Python scripts. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE).
