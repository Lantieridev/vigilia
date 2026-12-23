"""Loads Vigilia's settings: built-in defaults, overridden by an optional JSON file.

The file is looked for, in order, at the path you pass, at $VIGILIA_CONFIG, and at ./vigilia.config.json.
With none of them the defaults apply, so a fresh clone runs without any setup. Only the keys you write
change; a nested object (``night``, ``calendar``) is merged key by key, a list or a scalar is replaced.
"""
import copy
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILENAME = "vigilia.config.json"

DEFAULTS = {
    "lang": "en",  # language of the screen: "en" or "es"
    "locale": "en-US",  # how dates and times are written (any BCP 47 tag)
    "timezone": "",  # an IANA name such as "Europe/Madrid"; "" uses the device's own
    "place": None,  # {"lat": 40.4, "lon": -3.7} turns the weather on; None leaves it off
    "night": {"from": 23, "to": 8},  # the screen dims between these hours (24 h clock)
    "teams": [],  # [{"key": "city", "name": "City FC", "match": "city", "id": 133604, "color": "#6cabdd"}]
    "phrases": [],  # lines the demo server hands the screen for its "message" window
    "calendar": {  # the fixtures feed built by scripts/matches_feed.py
        "title": "Fixtures",
        "file": "fixtures.ics",  # name of the published calendar file
        "url": "",  # where the feed is published; shown on its page
        "api": "https://www.thesportsdb.com/api/v1/json/123",  # TheSportsDB's documented free test key
        "leagues": {},  # {"api league name, lower case": "name you want shown"}
    },
}
LANGS = ("en", "es")
WEB_KEYS = ("lang", "locale", "timezone", "place", "night")  # what the page may know; never ids or URLs


class ConfigError(ValueError):
    """The settings file is unreadable or holds a value Vigilia cannot use."""


def merge(base, override):
    """`override` laid over `base`: objects merge key by key, anything else is replaced. Neither input changes."""
    out = copy.deepcopy(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def validate(cfg):
    """Raises ConfigError naming the first bad setting; returns the config when all is well."""
    unknown = sorted(set(cfg) - set(DEFAULTS))
    if unknown:
        raise ConfigError(f"unknown setting: {', '.join(unknown)}")
    if cfg["lang"] not in LANGS:
        raise ConfigError(f"lang must be one of {', '.join(LANGS)}, not {cfg['lang']!r}")
    for key in ("locale", "timezone"):
        if not isinstance(cfg[key], str):
            raise ConfigError(f"{key} must be text")
    place = cfg["place"]
    if place is not None:
        ok = (isinstance(place, dict) and set(place) <= {"lat", "lon"}
              and _is_number(place.get("lat")) and _is_number(place.get("lon")))
        if not ok or not (-90 <= place["lat"] <= 90 and -180 <= place["lon"] <= 180):
            raise ConfigError('place must be {"lat": -90..90, "lon": -180..180} or null')
    night = cfg["night"]
    if not isinstance(night, dict):
        raise ConfigError("night must be an object with from and to")
    unknown_night = sorted(set(night) - set(DEFAULTS["night"]))
    if unknown_night:
        raise ConfigError(f"unknown night setting: {', '.join(unknown_night)}")
    for edge in ("from", "to"):
        if not isinstance(night.get(edge), int) or isinstance(night.get(edge), bool) or not 0 <= night[edge] <= 23:
            raise ConfigError(f"night.{edge} must be a whole hour from 0 to 23")
    if not isinstance(cfg["teams"], list):
        raise ConfigError("teams must be a list")
    for team in cfg["teams"]:
        if not isinstance(team, dict) or not all(isinstance(team.get(k), str) and team[k] for k in ("key", "name")):
            raise ConfigError("every team needs a text key and name")
        if "id" in team and (not isinstance(team["id"], int) or isinstance(team["id"], bool)):
            raise ConfigError(f"team {team['key']}: id must be a whole number")
        if "match" in team:
            if not isinstance(team["match"], str):
                raise ConfigError(f"team {team['key']}: match must be text")
            try:
                re.compile(team["match"])
            except re.error as error:
                raise ConfigError(f"team {team['key']}: invalid match regex: {error}") from error
        if "color" in team and not isinstance(team["color"], str):
            raise ConfigError(f"team {team['key']}: color must be text")
    if not isinstance(cfg["phrases"], list) or not all(isinstance(p, str) for p in cfg["phrases"]):
        raise ConfigError("phrases must be a list of text")
    calendar = cfg["calendar"]
    if not isinstance(calendar, dict):
        raise ConfigError("calendar must be an object")
    unknown_cal = sorted(set(calendar) - set(DEFAULTS["calendar"]))
    if unknown_cal:
        raise ConfigError(f"unknown calendar setting: {', '.join(unknown_cal)}")
    for key in ("title", "file", "url", "api"):
        if not isinstance(calendar[key], str):
            raise ConfigError(f"calendar.{key} must be text")
    cal_file = calendar["file"]
    if not cal_file or cal_file in (".", "..") or "/" in cal_file or "\\" in cal_file or Path(cal_file).name != cal_file:
        raise ConfigError("calendar.file must be a plain file name without path separators")
    leagues = calendar["leagues"]
    if not isinstance(leagues, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in leagues.items()):
        raise ConfigError("calendar.leagues must be an object mapping text to text")
    return cfg


def find(path=None, environ=None, cwd=None):
    """The settings file to read, or None when there is none: an explicit path must exist, the rest may not."""
    environ = os.environ if environ is None else environ
    if path or environ.get("VIGILIA_CONFIG"):
        chosen = Path(path or environ["VIGILIA_CONFIG"])
        if not chosen.is_file():
            raise ConfigError(f"settings file not found: {chosen}")
        return chosen
    local = Path(cwd or Path.cwd()) / FILENAME
    return local if local.is_file() else None


def load(path=None, environ=None, cwd=None):
    """The full, validated settings: the defaults with the file (if any) laid over them."""
    found = find(path, environ, cwd)
    if found is None:
        return validate(copy.deepcopy(DEFAULTS))
    try:
        data = json.loads(found.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise ConfigError(f"cannot read {found}: {error}") from error
    if not isinstance(data, dict):
        raise ConfigError(f"{found} must hold a JSON object")
    return validate(merge(DEFAULTS, data))


def web(cfg):
    """The part of the settings the page needs, with the teams cut down to what it draws."""
    out = {key: cfg[key] for key in WEB_KEYS}
    out["teams"] = [{key: team[key] for key in ("key", "name", "match", "color") if key in team} for team in cfg["teams"]]
    return out
