import http.client
import json
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import demo_server  # noqa: E402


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

    def get(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request("GET", path)
        res = conn.getresponse()
        body = res.read()
        conn.close()
        return res.status, res.getheader("Content-Type"), body

    def test_the_match_mode_serves_a_game_with_the_next_one_and_the_others_serve_none(self):
        demo_server.MODE = "match"
        games = json.loads(self.get("/api/matches")[2])
        self.assertEqual((games[0]["home"], games[0]["details"]["score"]), ("River Plate", [2, 1]))
        self.assertEqual(games[0]["then"]["home"], "Boca Juniors")
        demo_server.MODE = "music"
        self.assertEqual(json.loads(self.get("/api/matches")[2]), [])

    def test_the_page_and_its_assets_are_served(self):
        for path, kind in [("/", "text/html"), ("/static/js/moto.js", "text/javascript"),
                           ("/static/js/video.js", "text/javascript"), ("/static/css/moto.css", "text/css")]:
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
        self.assertEqual((playing["playing"], playing["track"], playing["position"]), (True, 2, 96))
        self.assertEqual(self.get("/cover.jpg")[1], "image/jpeg")
        demo_server.MODE = "clock"
        self.assertEqual(json.loads(self.get("/api/playing")[2]), {"playing": False})

    def test_lyrics_follow_the_track_only_in_music_mode(self):
        demo_server.MODE = "music"
        found = json.loads(self.get("/api/lyrics")[2])
        self.assertEqual((found["ready"], len(found["lines"]), found["lines"][0][0]), (True, 12, 78))
        self.assertTrue(found["key"].endswith("|Cruz Diablo!"))
        demo_server.MODE = "clock"
        self.assertEqual(json.loads(self.get("/api/lyrics")[2])["lines"], [])

    def test_message_mode_serves_one_phrase_and_other_modes_none(self):
        demo_server.MODE = "message"
        self.assertEqual(len(json.loads(self.get("/frases.json")[2])), 1)
        demo_server.MODE = "clock"
        self.assertEqual(json.loads(self.get("/frases.json")[2]), [])

    def test_unknown_paths_and_path_traversal_return_404(self):
        for path in ["/nope", "/static/../scripts/demo_server.py", "/static/%2e%2e/LICENSE"]:
            self.assertEqual(self.get(path)[0], 404, path)


if __name__ == "__main__":
    unittest.main()
