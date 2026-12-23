import http.client
import json
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import config  # noqa: E402
import demo_server  # noqa: E402

RICOTERA = config.load(Path(__file__).resolve().parent.parent / "presets" / "ricotera.json")


class DemoServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), demo_server.Handler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.addCleanup(setattr, demo_server, "MODE", demo_server.MODE)
        self.addCleanup(setattr, demo_server, "CFG", demo_server.CFG)
        self.addCleanup(demo_server.PLAYBACK.update, dict(demo_server.PLAYBACK))

    def get(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request("GET", path)
        res = conn.getresponse()
        body = res.read()
        conn.close()
        return res.status, res.getheader("Content-Type"), body

    def post(self, path, body=b""):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request("POST", path, body=body, headers={"Content-Length": str(len(body))})
        res = conn.getresponse()
        data = res.read()
        conn.close()
        return res.status, res.getheader("Content-Type"), data

    def test_post_command_updates_playback_state_and_returns_ok(self):
        demo_server.MODE = "music"
        status, _, body = self.post("/api/command", b"toggle")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)["ok"])
        playing = json.loads(self.get("/api/playing")[2])
        self.assertTrue(playing["paused"])

        self.post("/api/command", b"toggle")
        self.post("/api/command", b"seek:120")
        playing = json.loads(self.get("/api/playing")[2])
        self.assertFalse(playing["paused"])
        self.assertEqual(playing["position"], 120)

        self.post("/api/command", b"next")
        playing = json.loads(self.get("/api/playing")[2])
        self.assertEqual(playing["track"], 3)

        self.post("/api/command", b"previous")
        playing = json.loads(self.get("/api/playing")[2])
        self.assertEqual(playing["track"], 2)

        status, _, _ = self.post("/api/unknown", b"")
        self.assertEqual(status, 404)

    def test_post_command_rejects_invalid_and_oversized_content_length(self):
        for bad_header in ("abc", "-5"):
            with self.subTest(content_length=bad_header):
                conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
                conn.putrequest("POST", "/api/command")
                conn.putheader("Content-Length", bad_header)
                conn.endheaders()
                res = conn.getresponse()
                res.read()
                conn.close()
                self.assertEqual(res.status, 400)

        status, _, _ = self.post("/api/command", b"x" * 2048)
        self.assertEqual(status, 413)

    def test_parse_args_defaults_and_host_port_flags(self):
        defaults = demo_server.parse_args([])
        self.assertEqual(defaults.host, "127.0.0.1")
        self.assertEqual(defaults.port, 8799)
        self.assertEqual(defaults.mode, "music")
        self.assertIsNone(defaults.config)

        custom = demo_server.parse_args(["match", "--host", "0.0.0.0", "--port", "9000", "--config", "my.json"])
        self.assertEqual(custom.host, "0.0.0.0")
        self.assertEqual(custom.port, 9000)
        self.assertEqual(custom.mode, "match")
        self.assertEqual(custom.config, "my.json")

    def test_level_endpoint_uses_the_0_to_100_scale_of_a_real_server(self):
        # Issue #41: the page treats 8 as its silence floor on a 0-100 scale, so 0..1 never lit a bar
        demo_server.MODE = "music"
        status, kind, body = self.get("/api/level")
        self.assertEqual((status, kind), (200, "application/json"))
        level = json.loads(body)
        self.assertIsInstance(level, int)
        self.assertGreaterEqual(level, 0)
        self.assertLessEqual(level, 100)
        self.assertGreater(level, 8)

        demo_server.MODE = "clock"
        status, _, body = self.get("/api/level")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), 0)

    def test_the_match_mode_serves_a_game_with_the_next_one_and_the_others_serve_none(self):
        demo_server.MODE = "match"
        games = json.loads(self.get("/api/matches")[2])
        self.assertEqual((games[0]["home"], games[0]["key"], games[0]["details"]["score"]), ("Harbor City", "demo", [2, 1]))
        self.assertEqual(games[0]["then"]["away"], "Harbor City")
        demo_server.MODE = "music"
        self.assertEqual(json.loads(self.get("/api/matches")[2]), [])

    def test_the_demo_game_is_played_by_the_first_team_of_the_settings(self):
        demo_server.MODE, demo_server.CFG = "match", RICOTERA
        game = json.loads(self.get("/api/matches")[2])[0]
        self.assertEqual((game["home"], game["key"]), ("River Plate", "river"))

    def test_the_settings_the_page_needs_are_served_without_ids_or_urls(self):
        demo_server.CFG = RICOTERA
        status, kind, body = self.get("/config.json")
        sent = json.loads(body)
        self.assertEqual((status, kind, sent["lang"], sent["locale"]), (200, "application/json", "es", "es-AR"))
        self.assertNotIn("calendar", sent)
        self.assertNotIn("135171", body.decode())
        demo_server.CFG = config.load(environ={}, cwd="/")
        self.assertEqual(json.loads(self.get("/config.json")[2])["lang"], "en")

    def test_the_state_leaves_the_place_to_the_settings(self):
        self.assertNotIn("place", json.loads(self.get("/api/state")[2]))

    def test_settings_path_reads_the_config_flag(self):
        self.assertEqual(demo_server.settings_path(["music", "--config", "a.json"]), "a.json")
        self.assertIsNone(demo_server.settings_path(["music"]))
        self.assertIsNone(demo_server.settings_path(["music", "--config"]))

    def test_the_page_and_its_assets_are_served(self):
        for path, kind in [("/", "text/html"), ("/static/js/moto.js", "text/javascript"),
                           ("/static/js/video.js", "text/javascript"), ("/static/js/lib.js", "text/javascript"),
                           ("/static/js/boot.js", "text/javascript"), ("/static/css/moto.css", "text/css")]:
            status, content_type, body = self.get(path)
            self.assertEqual((status, content_type), (200, kind), path)
            self.assertTrue(body, path)

    def test_state_lists_one_reminder_and_no_outage(self):
        demo_server.MODE = "music"
        status, _, body = self.get("/api/state")
        state = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual((state["mail"], state["agents"], state["outage"]), (3, 2, False))
        self.assertEqual(state["reminders"][0]["task"], "Pick up bread")

    def test_outage_mode_flags_the_power_cut(self):
        demo_server.MODE = "outage"
        self.assertTrue(json.loads(self.get("/api/state")[2])["outage"])

    def test_music_mode_plays_a_track_and_other_modes_do_not(self):
        demo_server.MODE = "music"
        playing = json.loads(self.get("/api/playing")[2])
        self.assertEqual((playing["playing"], playing["track"], playing["position"], playing["year"]), (True, 2, 96, 1998))
        self.assertEqual(self.get("/cover.jpg")[1], "image/jpeg")
        demo_server.MODE = "clock"
        self.assertEqual(json.loads(self.get("/api/playing")[2]), {"playing": False})

    def test_lyrics_follow_the_track_only_in_music_mode(self):
        demo_server.MODE = "music"
        found = json.loads(self.get("/api/lyrics")[2])
        self.assertEqual((found["ready"], len(found["lines"]), found["lines"][0][0]), (True, 12, 78))
        self.assertTrue(found["key"].endswith("|Neon Harbour"))
        demo_server.MODE = "clock"
        self.assertEqual(json.loads(self.get("/api/lyrics")[2])["lines"], [])

    def test_message_mode_serves_one_phrase_and_other_modes_none(self):
        demo_server.MODE = "message"
        self.assertEqual(len(json.loads(self.get("/frases.json")[2])), 1)
        demo_server.CFG = config.merge(config.DEFAULTS, {"phrases": ["One", "Two"]})
        self.assertEqual(json.loads(self.get("/frases.json")[2]), ["One", "Two"])
        demo_server.MODE = "clock"
        self.assertEqual(json.loads(self.get("/frases.json")[2]), [])

    def test_unknown_paths_and_path_traversal_return_404(self):
        for path in ["/nope", "/static/../scripts/demo_server.py", "/static/%2e%2e/LICENSE"]:
            self.assertEqual(self.get(path)[0], 404, path)


if __name__ == "__main__":
    unittest.main()
