from datetime import datetime, timezone
import hashlib
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from ics import calendar  # noqa: E402


FIXED_NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


class TestCalendar(unittest.TestCase):
    def test_offset_conversion_to_utc_and_dtend(self):
        games = [
            {
                "home": "River",
                "away": "Boca",
                "start": "2026-12-10T20:00:00-03:00",
            }
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertIn("DTSTART:20261210T230000Z\r\n", result)
        self.assertIn("DTEND:20261211T010000Z\r\n", result)

    def test_naive_start_treated_as_utc(self):
        games = [
            {
                "home": "River",
                "away": "Boca",
                "start": "2026-12-10T20:00:00",
            }
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertIn("DTSTART:20261210T200000Z\r\n", result)

    def test_calendar_advertises_six_hour_refresh_interval(self):
        result = calendar([], now=FIXED_NOW)
        self.assertIn("REFRESH-INTERVAL;VALUE=DURATION:PT6H\r\n", result)
        self.assertIn("X-PUBLISHED-TTL:PT6H\r\n", result)

    def test_full_output_exact_match(self):
        games = [
            {
                "home": "River",
                "away": "Racing",
                "start": "2026-12-10T20:00:00-03:00",
                "league": "Liga Profesional",
                "venue": "Estadio Monumental",
            }
        ]
        expected_uid = (
            hashlib.sha256(b"River|Racing|2026-12-10T20:00:00-03:00").hexdigest()[:40]
            + "@vigilia"
        )
        expected = "\r\n".join(
            [
                "BEGIN:VCALENDAR",
                "VERSION:2.0",
                "PRODID:-//Vigilia//Fixtures//EN",
                "CALSCALE:GREGORIAN",
                "METHOD:PUBLISH",
                "X-WR-CALNAME:Fixtures",
                "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
                "X-PUBLISHED-TTL:PT6H",
                "BEGIN:VEVENT",
                f"UID:{expected_uid}",
                "DTSTAMP:20261201T120000Z",
                "DTSTART:20261210T230000Z",
                "DTEND:20261211T010000Z",
                "SUMMARY:River vs Racing",
                "DESCRIPTION:Liga Profesional",
                "LOCATION:Estadio Monumental",
                "END:VEVENT",
                "END:VCALENDAR",
                "",
            ]
        )
        self.assertEqual(calendar(games, now=FIXED_NOW), expected)

    def test_without_league_and_venue_omits_description_and_location(self):
        games = [
            {
                "home": "River",
                "away": "Boca",
                "start": "2026-12-10T20:00:00Z",
            }
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertNotIn("DESCRIPTION:", result)
        self.assertNotIn("LOCATION:", result)

    def test_escaping_special_characters(self):
        games = [
            {
                "home": "River",
                "away": "Boca",
                "start": "2026-12-10T20:00:00Z",
                "league": r"A, B; C\D",
            }
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertIn(r"DESCRIPTION:A\, B\; C\\D" + "\r\n", result)

    def test_line_folding_with_multibyte_characters(self):
        long_name = "Ñandú " * 20
        games = [
            {
                "home": long_name.strip(),
                "away": "Boca",
                "start": "2026-12-10T20:00:00Z",
            }
        ]
        result = calendar(games, now=FIXED_NOW)
        physical_lines = result.split("\r\n")[:-1]
        for line in physical_lines:
            self.assertLessEqual(len(line.encode("utf-8")), 75)

        summary_idx = next(
            i for i, line in enumerate(physical_lines) if line.startswith("SUMMARY:")
        )
        continuation_lines = []
        for line in physical_lines[summary_idx + 1 :]:
            if line.startswith(" "):
                continuation_lines.append(line)
            else:
                break
        self.assertGreater(len(continuation_lines), 0)

        unfolded = result.replace("\r\n ", "")
        expected_summary = f"SUMMARY:{long_name.strip()} vs Boca\r\n"
        self.assertIn(expected_summary, unfolded)

    def test_crlf_line_endings_only(self):
        games = [
            {
                "home": "River",
                "away": "Boca",
                "start": "2026-12-10T20:00:00Z",
            }
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertTrue(result.endswith("END:VCALENDAR\r\n"))
        self.assertEqual(result.replace("\r\n", "").find("\n"), -1)

    def test_sorting_earliest_first(self):
        games = [
            {
                "home": "Later",
                "away": "TeamB",
                "start": "2026-12-12T20:00:00Z",
            },
            {
                "home": "Earlier",
                "away": "TeamA",
                "start": "2026-12-10T20:00:00Z",
            },
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertLess(
            result.index("SUMMARY:Earlier vs TeamA"),
            result.index("SUMMARY:Later vs TeamB"),
        )

    def test_duplicate_games_deduplicated(self):
        game = {
            "home": "River",
            "away": "Boca",
            "start": "2026-12-10T20:00:00Z",
        }
        result = calendar([game, dict(game)], now=FIXED_NOW)
        self.assertEqual(result.count("BEGIN:VEVENT"), 1)

    def test_entries_that_are_not_games_are_skipped(self):
        good = {"home": "River", "away": "Boca", "start": "2026-12-10T20:00:00-03:00"}
        self.assertEqual(calendar([None, "River vs Boca", 7, good], now=FIXED_NOW).count("BEGIN:VEVENT"), 1)

    def test_bad_games_skipped_without_raising(self):
        games = [
            {"home": "River", "start": "2026-12-10T20:00:00Z"},
            {"home": "River", "away": "Boca", "start": "not a date"},
            {"home": "River", "away": "Boca", "start": 123},
            {"home": "   ", "away": "Boca", "start": "2026-12-10T20:00:00Z"},
            {"home": "River", "away": "Boca", "start": "2026-12-10T20:00:00Z"},
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertEqual(result.count("BEGIN:VEVENT"), 1)
        self.assertIn("SUMMARY:River vs Boca\r\n", result)

    def test_empty_list_returns_header_and_footer_only(self):
        expected = "\r\n".join(
            [
                "BEGIN:VCALENDAR",
                "VERSION:2.0",
                "PRODID:-//Vigilia//Fixtures//EN",
                "CALSCALE:GREGORIAN",
                "METHOD:PUBLISH",
                "X-WR-CALNAME:Fixtures",
                "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
                "X-PUBLISHED-TTL:PT6H",
                "END:VCALENDAR",
                "",
            ]
        )
        self.assertEqual(calendar([], now=FIXED_NOW), expected)

    def test_now_none_uses_current_utc_dtstamp(self):
        games = [
            {
                "home": "River",
                "away": "Boca",
                "start": "2026-12-10T20:00:00Z",
            }
        ]
        result = calendar(games)
        self.assertRegex(result, r"DTSTAMP:\d{8}T\d{6}Z\r\n")

    def test_long_calendar_name_is_folded_to_75_octets(self):
        long_title = "Calendario oficial de partidos de River Plate y Selección Argentina"
        result = calendar([], now=FIXED_NOW, name=long_title)
        physical_lines = result.split("\r\n")[:-1]
        for line in physical_lines:
            self.assertLessEqual(len(line.encode("utf-8")), 75)
        self.assertIn(f"X-WR-CALNAME:{long_title}\r\n", result.replace("\r\n ", ""))

    def test_bare_carriage_return_is_escaped_and_padded_start_is_parsed(self):
        games = [
            {
                "home": "River\rPlate",
                "away": "Boca",
                "start": " 2026-12-10T20:00:00Z ",
            }
        ]
        result = calendar(games, now=FIXED_NOW)
        self.assertEqual(result.count("BEGIN:VEVENT"), 1)
        self.assertIn(r"SUMMARY:River\nPlate vs Boca" + "\r\n", result)
        self.assertNotIn("\r", result.replace("\r\n", ""))


if __name__ == "__main__":
    unittest.main()
