import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import matches_feed  # noqa: E402

EVENT = {"strHomeTeam": "River Plate", "strAwayTeam": "Boca Juniors", "strTimestamp": "2026-12-10 23:00:00",
         "strLeague": "Argentinian Primera Division", "strVenue": "Estadio Monumental"}


def reply(events):
    return mock.MagicMock(__enter__=lambda s: io.BytesIO(json.dumps({"events": events}).encode()), __exit__=lambda *a: None)


class FeedTest(unittest.TestCase):
    def test_an_event_becomes_a_game_with_the_competition_in_spanish(self):
        self.assertEqual(matches_feed.parse(EVENT), {"home": "River Plate", "away": "Boca Juniors", "start": "2026-12-10T23:00:00",
                                                     "league": "Liga Profesional", "venue": "Estadio Monumental"})
        self.assertEqual(matches_feed.league_name("Some Cup"), "Some Cup")  # an unknown name stays as it came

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

        self.assertEqual(len(matches_feed.fetch(opener)), 1)
        self.assertEqual(len(calls), len(matches_feed.TEAMS))
        self.assertTrue(all(url.startswith("https://www.thesportsdb.com/api/v1/json/123/eventsnext.php?id=") for url in calls))
        outcomes = iter([OSError("down"), reply([EVENT, {"strHomeTeam": "x"}])])

        def flaky(url, timeout):
            outcome = next(outcomes)
            if isinstance(outcome, Exception):
                raise outcome
            return outcome

        self.assertEqual(len(matches_feed.fetch(flaky)), 1)
        broken = mock.MagicMock(__enter__=lambda s: io.BytesIO(b"not json"), __exit__=lambda *a: None)
        self.assertIsNone(matches_feed.fetch(lambda url, timeout: broken))  # nobody answered properly: the API is down

    def test_a_missing_events_list_is_an_empty_one(self):
        empty = mock.MagicMock(__enter__=lambda s: io.BytesIO(b'{"events": null}'), __exit__=lambda *a: None)
        self.assertEqual(matches_feed.fetch(lambda url, timeout: empty), [])  # answered, nothing scheduled

    def test_build_writes_the_calendar_with_crlf_and_a_page_that_says_where_it_is(self):
        game = matches_feed.parse(EVENT)
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(matches_feed.build(Path(d) / "site", [game]), 1)
            data = (Path(d) / "site" / "partidos.ics").read_bytes()
            page = (Path(d) / "site" / "index.html").read_text(encoding="utf-8")
        self.assertTrue(data.startswith(b"BEGIN:VCALENDAR\r\n") and data.endswith(b"END:VCALENDAR\r\n"))
        self.assertIn(b"SUMMARY:River Plate vs Boca Juniors", data)
        self.assertIn(b"DTSTART:20261210T230000Z", data)
        self.assertIn("1 partidos por jugarse", page)
        self.assertIn("https://lantieridev.github.io/vigilia/partidos.ics", page)

    def test_main_publishes_what_it_found_and_refuses_to_replace_a_good_calendar_with_an_empty_one(self):
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stdout"):
            self.assertEqual(matches_feed.main([d], grab=lambda: [matches_feed.parse(EVENT)]), 0)
            self.assertTrue((Path(d) / "partidos.ics").exists())
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stderr"):
            self.assertEqual(matches_feed.main([d], grab=lambda: None), 1)
            self.assertFalse((Path(d) / "partidos.ics").exists())  # nothing was written
        with tempfile.TemporaryDirectory() as d, mock.patch("sys.stdout"):
            self.assertEqual(matches_feed.main([d], grab=lambda: []), 0)  # off-season: an empty calendar is a real answer
            self.assertNotIn(b"BEGIN:VEVENT", (Path(d) / "partidos.ics").read_bytes())
        with mock.patch.object(matches_feed, "build", return_value=2) as build, mock.patch("sys.stdout"):
            self.assertEqual(matches_feed.main([], grab=lambda: [matches_feed.parse(EVENT)]), 0)  # no argument: the default folder
            self.assertEqual(build.call_args.args[0], Path("site"))


if __name__ == "__main__":
    unittest.main()
