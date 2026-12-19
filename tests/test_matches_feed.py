import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import config  # noqa: E402
import matches_feed  # noqa: E402

CFG = config.load(Path(__file__).resolve().parent.parent / "presets" / "ricotera.json")

EVENT = {"strHomeTeam": "River Plate", "strAwayTeam": "Boca Juniors", "strTimestamp": "2026-12-10 23:00:00",
         "strLeague": "Argentinian Primera Division", "strVenue": "Estadio Monumental"}


def reply(events):
    return mock.MagicMock(__enter__=lambda s: io.BytesIO(json.dumps({"events": events}).encode()), __exit__=lambda *a: None)


class FeedTest(unittest.TestCase):
    def test_an_event_becomes_a_game_with_the_competition_as_the_settings_word_it(self):
        self.assertEqual(matches_feed.parse(EVENT, CFG["calendar"]["leagues"]), {"home": "River Plate", "away": "Boca Juniors", "start": "2026-12-10T23:00:00",
                                                     "league": "Liga Profesional", "venue": "Estadio Monumental"})
        self.assertEqual(matches_feed.league_name("Some Cup", {}), "Some Cup")  # an unknown name stays as it came

    def test_without_a_league_map_the_competition_stays_as_the_feed_gave_it(self):
        self.assertEqual(matches_feed.parse(EVENT)["league"], "Argentinian Primera Division")

    def test_the_date_and_time_fields_are_the_fallback_and_an_incomplete_event_is_dropped(self):
        event = {"strHomeTeam": "A", "strAwayTeam": "B", "dateEvent": "2026-12-11", "strTime": "20:00:00"}
        self.assertEqual(matches_feed.parse(event)["start"], "2026-12-11T20:00:00")
        self.assertIsNone(matches_feed.parse({"strHomeTeam": "A", "strAwayTeam": "B"}))  # no start
        self.assertIsNone(matches_feed.parse({"strAwayTeam": "B", "strTimestamp": "2026-12-11 20:00:00"}))  # no home team

    def test_fetch_joins_both_teams_without_repeating_a_game_and_survives_one_team_failing(self):
        calls = []

        def opener(url, timeout):
            calls.append(url)
            return reply([EVENT])  # both teams list the same game: River v Boca for example is in both feeds

        self.assertEqual(len(matches_feed.fetch(opener, cfg=CFG)), 1)
        self.assertEqual(len(calls), len(matches_feed.teams(CFG)))
        self.assertTrue(all(url.startswith("https://www.thesportsdb.com/api/v1/json/123/eventsnext.php?id=") for url in calls))
        outcomes = iter([OSError("down"), reply([EVENT, {"strHomeTeam": "x"}])])

        def flaky(url, timeout):
            outcome = next(outcomes)
            if isinstance(outcome, Exception):
                raise outcome
            return outcome

        self.assertEqual(len(matches_feed.fetch(flaky, CFG)), 1)
        broken = mock.MagicMock(__enter__=lambda s: io.BytesIO(b"not json"), __exit__=lambda *a: None)
        self.assertIsNone(matches_feed.fetch(lambda url, timeout: broken, CFG))  # nobody answered properly: the API is down

    def test_a_missing_events_list_is_an_empty_one(self):
        empty = mock.MagicMock(__enter__=lambda s: io.BytesIO(b'{"events": null}'), __exit__=lambda *a: None)
        self.assertEqual(matches_feed.fetch(lambda url, timeout: empty, CFG), [])  # answered, nothing scheduled

    def test_build_writes_the_calendar_with_crlf_and_a_page_that_says_where_it_is(self):
        game = matches_feed.parse(EVENT)
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(matches_feed.build(Path(d) / "site", [game], CFG), 1)
            data = (Path(d) / "site" / "partidos.ics").read_bytes()
            page = (Path(d) / "site" / "index.html").read_text(encoding="utf-8")
        self.assertTrue(data.startswith(b"BEGIN:VCALENDAR\r\n") and data.endswith(b"END:VCALENDAR\r\n"))
        self.assertIn(b"SUMMARY:River Plate vs Boca Juniors", data)
        self.assertIn(b"DTSTART:20261210T230000Z", data)
        self.assertIn("1 upcoming games", page)
        self.assertIn("https://lantieridev.github.io/vigilia/partidos.ics", page)

    def test_main_publishes_what_it_found_and_refuses_to_replace_a_good_calendar_with_an_empty_one(self):
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stdout"):
            self.assertEqual(matches_feed.main([d], cfg=CFG, grab=lambda: [matches_feed.parse(EVENT)]), 0)
            self.assertTrue((Path(d) / "partidos.ics").exists())
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stderr"):
            self.assertEqual(matches_feed.main([d], cfg=CFG, grab=lambda: None), 1)
            self.assertFalse((Path(d) / "partidos.ics").exists())  # nothing was written
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stdout"):
            self.assertEqual(matches_feed.main([d], cfg=CFG, grab=lambda: []), 0)  # off-season: an empty calendar is a real answer
            self.assertNotIn(b"BEGIN:VEVENT", (Path(d) / "partidos.ics").read_bytes())
        with mock.patch.object(matches_feed, "build", return_value=2) as build, mock.patch("sys.stdout"):
            self.assertEqual(matches_feed.main([], cfg=CFG, grab=lambda: [matches_feed.parse(EVENT)]), 0)  # no argument: the default folder
            self.assertEqual(build.call_args.args[0], Path("site"))

    def test_main_dry_run_prints_summary_without_writing_files(self):
        out = io.StringIO()
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stdout", out):
            code = matches_feed.main([d, "--dry-run"], cfg=CFG, grab=lambda: [matches_feed.parse(EVENT)])
            self.assertEqual(code, 0)
            self.assertFalse((Path(d) / "partidos.ics").exists())
            self.assertFalse((Path(d) / "index.html").exists())
        text = out.getvalue()
        self.assertIn("1 games", text)
        self.assertIn("River Plate vs Boca Juniors", text)

    def test_main_needs_a_team_with_an_id_and_a_readable_settings_file(self):
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stderr") as err:
            self.assertEqual(matches_feed.main([d], cfg=config.load(), grab=lambda: []), 2)  # defaults follow no team
            self.assertIn("no team", "".join(call.args[0] for call in err.write.call_args_list))
        with mock.patch("sys.stderr"):
            self.assertEqual(matches_feed.main(["--config", "missing.json"]), 2)
            self.assertEqual(matches_feed.main(["--config"]), 2)

    def test_config_flag_picks_the_settings_and_the_calendar_file_name(self):
        preset = str(Path(__file__).resolve().parent.parent / "presets" / "ricotera.json")
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stdout"):
            self.assertEqual(matches_feed.main([d, "--config", preset], grab=lambda: [matches_feed.parse(EVENT)]), 0)
            self.assertTrue((Path(d) / "partidos.ics").exists())


if __name__ == "__main__":
    unittest.main()
