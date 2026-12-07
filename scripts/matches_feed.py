"""Builds the public calendar feed of the games of River Plate and the Argentina men's national team.

Run by a scheduled workflow (see .github/workflows/calendar.yml): it asks TheSportsDB's free public API for the next
events of each team, writes site/partidos.ics and a tiny site/index.html, and the workflow publishes both with GitHub
Pages. A calendar app subscribes to the .ics URL and refreshes it on its own: no keys, no server, no alarms.
"""
import html
import json
import sys
import urllib.request
from pathlib import Path

import ics

TEAMS = {"River Plate": 135171, "Argentina": 134509}  # TheSportsDB team ids
API = "https://www.thesportsdb.com/api/v1/json/123"  # the documented free test key
PAGE = "https://lantieridev.github.io/vigilia/partidos.ics"
LEAGUES = {
    "argentinian primera division": "Liga Profesional", "argentine primera division": "Liga Profesional",
    "argentine liga profesional": "Liga Profesional", "copa libertadores": "Copa Libertadores", "conmebol libertadores": "Copa Libertadores",
    "copa sudamericana": "Copa Sudamericana", "conmebol sudamericana": "Copa Sudamericana", "copa argentina": "Copa Argentina",
    "fifa world cup": "Mundial", "fifa world cup qualifying - conmebol": "Eliminatorias Sudamericanas", "copa america": "Copa América",
    "international friendlies": "Amistoso", "friendlies": "Amistoso", "club friendlies": "Amistoso de clubes",
}


def league_name(name):
    """The competition as an Argentine reader says it; an unknown name stays as the feed gave it."""
    return LEAGUES.get(name.strip().lower(), name)


def parse(event):
    """One API event as {home, away, start, league, venue}; None when it has no teams or no start."""
    start = event.get("strTimestamp") or " ".join(x for x in (event.get("dateEvent"), event.get("strTime")) if x)
    if not (event.get("strHomeTeam") and event.get("strAwayTeam") and start):
        return None
    return {"home": event["strHomeTeam"], "away": event["strAwayTeam"], "start": start.replace(" ", "T"),
            "league": league_name(event.get("strLeague") or ""), "venue": event.get("strVenue") or ""}


def fetch(opener=urllib.request.urlopen):
    """The next games of every team; a team that fails is skipped, so one outage never blanks the other.
    None when no team answered at all (the API is down), which is not the same as [] (nothing scheduled)."""
    found, answered = {}, 0
    for team in TEAMS.values():
        try:
            with opener(f"{API}/eventsnext.php?id={team}", timeout=15) as reply:
                events = json.load(reply).get("events") or []
        except (OSError, ValueError):
            continue
        answered += 1
        for event in events:
            if row := parse(event):
                found[(row["home"], row["away"], row["start"])] = row
    return list(found.values()) if answered else None


def index(count):
    """A page that says what the feed is and where it lives, so the link can be pasted into a calendar app."""
    return (f"<!doctype html><meta charset=utf-8><title>Partidos</title><h1>Partidos de River y la Selección</h1>"
            f"<p>{count} partidos por jugarse. Suscribite con este link: <a href=\"partidos.ics\">{html.escape(PAGE)}</a></p>")


def build(out, games):
    """Write the calendar and its page into `out`; returns how many games went in."""
    out.mkdir(parents=True, exist_ok=True)
    text = ics.calendar(games)
    (out / "partidos.ics").write_bytes(text.encode("utf-8"))  # keep the CRLF line ends the format asks for
    count = text.count("BEGIN:VEVENT")
    (out / "index.html").write_text(index(count), encoding="utf-8")
    return count


def main(argv, grab=fetch):
    games = grab()
    if games is None:  # the API was down: do not publish an empty calendar over a good one
        print("the games API did not answer; nothing published", file=sys.stderr)
        return 1
    print(f"{build(Path(argv[0] if argv else 'site'), games)} games")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
