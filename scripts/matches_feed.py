"""Builds a public calendar feed of the games of the teams listed in your settings (see config.py).

Run by a scheduled workflow (see .github/workflows/calendar.yml): it asks TheSportsDB's free public API for the next
events of each team, writes site/<calendar.file> and a tiny site/index.html, and the workflow publishes both with GitHub
Pages. A calendar app subscribes to the .ics URL and refreshes it on its own: no keys, no server, no alarms.
"""
import html
import json
import sys
import urllib.request
from pathlib import Path

import config
import ics



def teams(cfg):
    """The teams to follow: those of the settings that carry a TheSportsDB id."""
    return [team for team in cfg["teams"] if "id" in team]


def league_name(name, leagues):
    """The competition as the settings word it; an unknown name stays as the feed gave it."""
    return leagues.get(name.strip().lower(), name)


def parse(event, leagues=None):
    """One API event as {home, away, start, league, venue}; None when it has no teams or no start."""
    start = event.get("strTimestamp") or " ".join(x for x in (event.get("dateEvent"), event.get("strTime")) if x)
    if not (event.get("strHomeTeam") and event.get("strAwayTeam") and start):
        return None
    return {"home": event["strHomeTeam"], "away": event["strAwayTeam"], "start": start.replace(" ", "T"),
            "league": league_name(event.get("strLeague") or "", leagues or {}), "venue": event.get("strVenue") or ""}


def fetch(opener=urllib.request.urlopen, cfg=None):
    """The next games of every team; a team that fails is skipped, so one outage never blanks the other.
    None when no team answered at all (the API is down), which is not the same as [] (nothing scheduled)."""
    cfg = cfg or config.load()
    found, answered = {}, 0
    for team in teams(cfg):
        try:
            with opener(f"{cfg['calendar']['api']}/eventsnext.php?id={team['id']}", timeout=15) as reply:
                events = json.load(reply).get("events") or []
        except (OSError, ValueError):
            continue
        answered += 1
        for event in events:
            if row := parse(event, cfg["calendar"]["leagues"]):
                found[(row["home"], row["away"], row["start"])] = row
    return list(found.values()) if answered else None


def index(count, cfg):
    """A page that says what the feed is and where it lives, so the link can be pasted into a calendar app."""
    calendar = cfg["calendar"]
    title, link = html.escape(calendar["title"]), html.escape(calendar["url"] or calendar["file"])
    return (f"<!doctype html><meta charset=utf-8><title>{title}</title><h1>{title}</h1>"
            f"<p>{count} upcoming games. Subscribe with this link: <a href=\"{html.escape(calendar['file'])}\">{link}</a></p>")


def build(out, games, cfg):
    """Write the calendar and its page into `out`; returns how many games went in."""
    calendar = cfg["calendar"]
    out.mkdir(parents=True, exist_ok=True)
    text = ics.calendar(games, name=calendar["title"])
    (out / calendar["file"]).write_bytes(text.encode("utf-8"))  # keep the CRLF line ends the format asks for
    count = text.count("BEGIN:VEVENT")
    (out / "index.html").write_text(index(count, cfg), encoding="utf-8")
    return count


def main(argv, grab=None, cfg=None):
    """`matches_feed.py [folder] [--config file] [--dry-run]`: builds the feed into the folder (default `site`)."""
    args = list(argv)
    dry_run = "--dry-run" in args
    if dry_run:
        args.remove("--dry-run")
    path = None
    if "--config" in args:
        at = args.index("--config")
        path = args[at + 1] if at + 1 < len(args) else None
        del args[at:at + 2]
        if path is None:
            print("--config needs a file", file=sys.stderr)
            return 2
    try:
        cfg = cfg or config.load(path)
    except config.ConfigError as error:
        print(error, file=sys.stderr)
        return 2
    if not teams(cfg):
        print("no team with an id in the settings: add one under \"teams\" (see vigilia.config.example.json)", file=sys.stderr)
        return 2
    games = (grab or (lambda: fetch(cfg=cfg)))()
    if games is None:  # the API was down: do not publish an empty calendar over a good one
        print("the games API did not answer; nothing published", file=sys.stderr)
        return 1
    if dry_run:
        print(f"{len(games)} games (dry run)")
        for game in games:
            print(f"  {game['start']}  {game['home']} vs {game['away']} ({game['league']})")
        return 0
    print(f"{build(Path(args[0] if args else 'site'), games, cfg)} games")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
