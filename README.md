<div align="center">

# Vigilia

**An old phone, a stand, and a screen that has something to say.**

A hi-fi deck for your desk: the clock, the song that's playing, the next thing on your list and a line to start the day, all on one landscape screen.

<br>

<img src="docs/images/vigilia-hero.jpg" width="900" alt="A phone in landscape showing Vigilia: album cover, track name, volume knob and transport keys">

<br>

[![Vanilla JS](https://img.shields.io/badge/frontend-vanilla%20JS-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](#how-it-works)
[![No build step](https://img.shields.io/badge/build%20step-none-82f59b?style=flat-square)](#how-it-works)
[![Spanish UI](https://img.shields.io/badge/screen-espa%C3%B1ol-c1272d?style=flat-square)](#vigilia-is-in-spanish)
[![License](https://img.shields.io/badge/license-Noncommercial-blue?style=flat-square)](LICENSE)

</div>

---

## Look at it first

<table>
<tr>
<td width="50%"><img src="docs/images/vigilia-music.jpg" alt="Music scene: cover art, title, progress bar and transport keys"><br><sub><b>Music.</b> The cover takes over the left window, the screen picks its colour from the artwork, and the bar is a row of LEDs.</sub></td>
<td width="50%"><img src="docs/images/vigilia-message.jpg" alt="A phrase typed out in three voices on the message window"><br><sub><b>A line for the day.</b> Every five minutes a phrase types itself out, in three different voices, then leaves.</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/vigilia-clock.jpg" alt="Idle scene with a year dial, clock, mail and running agents"><br><sub><b>Idle.</b> The time, the weather, the next reminder, unread mail and how many agents are running. A dial of years, 1985 to today, runs across the top.</sub></td>
</tr>
</table>

## What you get

**It behaves like a piece of audio gear.**

- **A dial that knows the year.** The strip across the top runs from 1985 to today (older albums stretch it back). Its needle lands on the release year of each record, which also shows under the title. While a song plays, the same dial becomes a level meter.
- **A knob that deals a record.** Hold it for a second and the PC puts on a random album. The needle sweeps the dial while it searches, like a radio looking for a station. A stray touch does nothing.
- **Tap the cover, hear the whole record.** Any artist, any album on Spotify. It starts from track one.
- **Real controls.** Previous, pause, next, and a time bar you can drag to jump through the song.
- **The screen takes its colours from the cover.** Swap the track and the sleeve swaps with it.

**It stays out of the way.**

- **Phrases never interrupt music.** They only appear when nothing is playing.
- **Power cut? It goes black.** A standby clock says how long the light has been out.
- **Made for a screen that stays on.** The layout drifts a pixel or two every minute against burn-in, and dims itself between 23:00 and 08:00.
- **A video on your PC becomes a companion.** Watch something on YouTube in another tab and Vigilia plays it too, in sync, with a level meter on the dial. Pause it, and the deck comes back.

## Try it in ten seconds

You need Python 3.11+ and a browser. No phone, no server.

```bash
git clone https://github.com/Lantieridev/vigilia.git
cd vigilia
python scripts/demo_server.py music     # or: clock, message, outage
```

Open `http://127.0.0.1:8799/`. The demo feeds the page made-up data (a song, a reminder, some mail) so you can see every window working.

## How it works

```
 PC (Windows)                     Phone (landscape tab)
 +-------------------+            +-------------------------+
 | media session     |  your own  | web/moto.html           |
 | buttons, volume   |--server--->| moto.js   video.js      |
 | video from Chrome |            | moto.css (900x400,      |
 +-------------------+            | scaled to the screen)   |
                                  +-------------------------+
```

The screen is one static page: no framework, no bundler, no dependencies. It is laid out at 900×400 and scaled to whatever phone you give it. It asks a small server for what to show, once a second for music and every thirty seconds for the rest:

| Endpoint | What it returns |
| --- | --- |
| `GET /api/state` | unread mail, running agents, reminders, problems, power cut flag, the place for the weather |
| `GET /api/playing` | title, artist, album, track number, cover URL, duration, position |
| `GET /api/video` | the video being watched on the PC and its position |
| `POST /api/command` | `previous`, `toggle`, `next`, `seek:<seconds>`, `draw`, `album` |
| `GET /frases.json`, `/gifs.json` | phrases and band GIFs kept on the phone |

The server that answers those is mine and tied to my setup, so it is not in this repo. The contract above is all the page needs, and [`scripts/demo_server.py`](scripts/demo_server.py) is a complete example of it in about 60 lines. The weather comes from Open-Meteo and release years from MusicBrainz, both without keys.

## Vigilia is in Spanish

The screen is in Rioplatense Spanish (`SONANDO`, `EN PAUSA`, `MANTENÉ LA PERILLA Y SALE UNO AL AZAR`). The strings live in `web/moto.html` and `web/js/moto.js`, in plain sight and easy to change.

## A calendar of the games

The same fixtures that fill the match pages are published as a calendar feed, so your phone calendar can hold them without an alarm or a key: <https://lantieridev.github.io/vigilia/partidos.ics>. A workflow rebuilds it every six hours from TheSportsDB's free API (River Plate and the Argentina men's national team) and publishes it with GitHub Pages. In Google Calendar choose *Other calendars → From URL* and paste the link; a subscribed calendar has no notifications unless you add them. `python scripts/matches_feed.py site` builds it locally.

## License

[MIT](LICENSE).
