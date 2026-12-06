"""Serves the Vigilia screen with made-up data, so you can see it without a phone or a server.

    python scripts/demo_server.py [music|clock|message|outage]

Then open http://127.0.0.1:8799/ (resize the window to a landscape phone shape, or use the
browser's device toolbar).
"""
import json
import sys
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB, COVER = ROOT / "web", ROOT / "scripts" / "demo" / "cover.jpg"
MODES = ("music", "clock", "message", "outage")
MODE = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] in MODES else "music"
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
         ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf"}
PHRASE = "Lo importante no es llegar primero, es llegar con ganas de volver."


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

    def do_GET(self):
        path, now = self.path.partition("?")[0], datetime.now()
        if path == "/api/state":
            return self.reply({"mail": 3, "agents": 2, "problems": [], "place": [-31.42, -64.18],
                               "outage": MODE == "outage", "since": (now - timedelta(minutes=14)).isoformat(),
                               "reminders": [{"when": (now + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M"),
                                              "task": "Pick up bread"}]})
        if path == "/api/playing":
            if MODE != "music":
                return self.reply({"playing": False})
            return self.reply({"playing": True, "title": "Cruz Diablo!", "artist": "Patricio Rey y sus Redonditos de Ricota",
                               "album": "Luzbelito", "track": 2, "cover": "/cover.jpg",
                               "duration": 238, "position": 96})
        routes = {"/api/video": {}, "/gifs.json": [], "/manifest.json": {},
                  "/frases.json": [PHRASE] if MODE == "message" else []}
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


if __name__ == "__main__":
    print(f"Vigilia demo ({MODE}) on http://127.0.0.1:8799/")
    ThreadingHTTPServer(("127.0.0.1", 8799), Handler).serve_forever()
