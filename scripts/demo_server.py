"""Serves the Vigilia screen with made-up data, so you can see it without a phone or a server.

    python scripts/demo_server.py [music|clock|message|outage|match] [--config vigilia.config.json]

The page takes its language, timezone, place and team colours from your settings (see scripts/config.py);
the songs, mail and games it shows are made up.

Then open http://127.0.0.1:8799/ (resize the window to a landscape phone shape, or use the
browser's device toolbar).
"""
import copy
import json
import math
import sys
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import config

ROOT = Path(__file__).resolve().parent.parent
WEB, COVER = ROOT / "web", ROOT / "scripts" / "demo" / "cover.jpg"
MODES = ("music", "clock", "message", "outage", "match")
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
MODE = ARGS[0] if ARGS and ARGS[0] in MODES else "music"
CFG = copy.deepcopy(config.DEFAULTS)  # replaced by the settings file when run as a script
PLAYBACK = {"paused": False, "track": 2, "position": 96}
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
         ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf"}
PHRASE = "Small steps, taken daily."
ARTIST, TITLE = "The Sample Band", "Neon Harbour"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, body, kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    @staticmethod
    def matches(now):
        """The first team of the settings (or a made-up one) 2-1 up, and the game after it: what the match page draws."""
        team = CFG["teams"][0] if CFG["teams"] else {"key": "demo", "name": "Harbor City"}
        mine, rival, other = team["name"], "Northfield Rovers", "Eastgate Athletic"
        start = now - timedelta(minutes=70)
        late = (now + timedelta(days=4)).replace(hour=20, minute=0, second=0, microsecond=0)
        goals = [{"minute": "12'", "kind": "goal", "side": "home", "player": "Ortega"},
                 {"minute": "31'", "kind": "yellow", "side": "away", "player": "Lindqvist"},
                 {"minute": "44'", "kind": "goal", "side": "away", "player": "Okafor"},
                 {"minute": "58'", "kind": "goal", "side": "home", "player": "Marsh"}]
        return [{"home": mine, "away": rival, "key": team["key"], "live": True, "over": False,
                 "start": start.astimezone().isoformat(), "league": "Premier Cup", "homeBadge": "", "awayBadge": "",
                 "venue": "Harbor Park",
                 "details": {"score": [2, 1], "clock": "70'", "status": "2nd half", "events": goals,
                             "lineups": {"home": {"formation": "4-3-3", "players": []}, "away": {"formation": "4-4-2", "players": []}}},
                 "then": {"home": other, "away": mine, "start": late.astimezone().isoformat(), "league": "Premier Cup"}}]

    def do_GET(self):
        path, now = self.path.partition("?")[0], datetime.now()
        if path == "/api/state":
            return self.reply({"mail": 3, "agents": 2, "problems": [],
                               "outage": MODE == "outage", "since": (now - timedelta(minutes=14)).isoformat(),
                               "reminders": [{"when": (now + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M"),
                                              "task": "Pick up bread"}]})
        if path == "/api/playing":
            if MODE != "music":
                return self.reply({"playing": False})
            return self.reply({"playing": True, "paused": PLAYBACK["paused"], "title": TITLE, "artist": ARTIST,
                               "album": "Demo Tape", "year": 1998, "track": PLAYBACK["track"], "cover": "/cover.jpg",
                               "duration": 238, "position": PLAYBACK["position"]})
        if path == "/api/lyrics":  # made-up placeholder lines, one every six seconds, so the demo shows how they follow the song
            lines = [[78 + 6 * n, f"Sample lyric line {n + 1}"] for n in range(12)] if MODE == "music" else []
            return self.reply({"key": f"{ARTIST}|{TITLE}", "ready": True, "lines": lines})
        if path == "/api/matches":
            return self.reply(self.matches(now) if MODE == "match" else [])
        if path == "/api/level":
            level = round(0.5 + 0.35 * math.sin(now.timestamp() * 3.0), 3) if MODE == "music" else 0
            return self.reply(level)
        routes = {"/api/video": {}, "/gifs.json": [], "/manifest.json": {}, "/config.json": config.web(CFG),
                  "/frases.json": (CFG["phrases"] or [PHRASE]) if MODE == "message" else []}
        if path in routes:
            return self.reply(routes[path])
        if path == "/cover.jpg":
            return self.reply(COVER.read_bytes(), "image/jpeg")
        name = "moto.html" if path == "/" else path.removeprefix("/static/") if path.startswith("/static/") else None
        file = (WEB / name).resolve() if name else None
        if file and file.is_relative_to(WEB) and file.is_file():
            return self.reply(file.read_bytes(), TYPES.get(file.suffix, "application/octet-stream"))
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        path = self.path.partition("?")[0]
        if path != "/api/command":
            self.send_response(404)
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length") or 0)
        action = self.rfile.read(length).decode("utf-8", errors="replace").strip()
        if action == "toggle":
            PLAYBACK["paused"] = not PLAYBACK["paused"]
        elif action == "next":
            PLAYBACK["track"] += 1
            PLAYBACK["position"] = 0
        elif action == "previous":
            PLAYBACK["track"] = max(1, PLAYBACK["track"] - 1)
            PLAYBACK["position"] = 0
        elif action.startswith("seek:"):
            try:
                PLAYBACK["position"] = max(0, min(238, int(float(action.split(":", 1)[1]))))
            except ValueError:
                pass
        return self.reply({"ok": True, "action": action})


def settings_path(argv):
    """The file named after --config, or None."""
    return argv[argv.index("--config") + 1] if "--config" in argv and argv.index("--config") + 1 < len(argv) else None


if __name__ == "__main__":
    try:
        CFG = config.load(settings_path(sys.argv))
    except config.ConfigError as error:
        sys.exit(str(error))
    print(f"Vigilia demo ({MODE}) on http://127.0.0.1:8799/")
    ThreadingHTTPServer(("127.0.0.1", 8799), Handler).serve_forever()
