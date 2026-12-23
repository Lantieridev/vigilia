"""iCalendar text for a list of games."""
from datetime import datetime, timedelta, timezone
import hashlib


def _header_lines(name):
    return (
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Vigilia//Fixtures//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_escape_text(name)}",
        "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
        "X-PUBLISHED-TTL:PT6H",
    )


_MAX_OCTETS = 75


def _escape_text(value):
    # Escape in order: backslash, semicolon, comma, then newlines.
    value = value.replace("\\", "\\\\")
    value = value.replace(";", "\\;")
    value = value.replace(",", "\\,")
    value = value.replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n")
    return value


def _fold_line(line):
    if len(line.encode("utf-8")) <= _MAX_OCTETS:
        return [line]

    chunks = []
    current = ""
    current_bytes = 0
    limit = _MAX_OCTETS

    for ch in line:
        ch_bytes = len(ch.encode("utf-8"))
        if current_bytes + ch_bytes > limit:
            chunks.append(current)
            # Continuation lines start with a single space that counts toward 75 octets.
            current = " " + ch
            current_bytes = 1 + ch_bytes
            limit = _MAX_OCTETS
        else:
            current += ch
            current_bytes += ch_bytes

    if current:
        chunks.append(current)
    return chunks


def _format_utc(dt):
    return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _parse_start(raw_start):
    dt = datetime.fromisoformat(raw_start)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _clean_optional(value):
    if isinstance(value, str):
        return value.strip()
    return ""


def calendar(games, now=None, name="Fixtures"):
    """Return the iCalendar text for `games`, titled `name`."""
    if now is None:
        now = datetime.now(timezone.utc)
    dtstamp = _format_utc(now)

    parsed_games = []
    seen_uids = set()

    for game in games:
        if not isinstance(game, dict):
            continue

        raw_home = game.get("home")
        raw_away = game.get("away")
        raw_start = game.get("start")

        if not (
            isinstance(raw_home, str)
            and isinstance(raw_away, str)
            and isinstance(raw_start, str)
        ):
            continue

        home = raw_home.strip()
        away = raw_away.strip()
        if not home or not away or not raw_start.strip():
            continue

        try:
            start_utc = _parse_start(raw_start.strip())
        except ValueError:
            continue

        # UID uses raw values as given (before stripping).
        uid_source = f"{raw_home}|{raw_away}|{raw_start}".encode("utf-8")
        uid = f"{hashlib.sha256(uid_source).hexdigest()[:40]}@vigilia"
        if uid in seen_uids:
            continue
        seen_uids.add(uid)

        league = _clean_optional(game.get("league"))
        venue = _clean_optional(game.get("venue"))
        parsed_games.append((start_utc, uid, home, away, league, venue))

    parsed_games.sort(key=lambda item: item[0])

    lines = []
    for line in _header_lines(name):
        lines.extend(_fold_line(line))
    for start_utc, uid, home, away, league, venue in parsed_games:
        end_utc = start_utc + timedelta(hours=2)
        event_lines = [
            "BEGIN:VEVENT",
            f"UID:{uid}",
            f"DTSTAMP:{dtstamp}",
            f"DTSTART:{_format_utc(start_utc)}",
            f"DTEND:{_format_utc(end_utc)}",
            f"SUMMARY:{_escape_text(f'{home} vs {away}')}",
        ]
        if league:
            event_lines.append(f"DESCRIPTION:{_escape_text(league)}")
        if venue:
            event_lines.append(f"LOCATION:{_escape_text(venue)}")
        event_lines.append("END:VEVENT")

        for line in event_lines:
            lines.extend(_fold_line(line))

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"
