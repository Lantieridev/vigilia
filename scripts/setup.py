"""One-command setup: checks the tools, writes your settings file and turns on the commit hook.

    python scripts/setup.py                      # a settings file from the example, then follow the next steps
    python scripts/setup.py --preset ricotera    # start from a preset of presets/ instead
    python scripts/setup.py --lang es --lat 40.4 --lon -3.7 --timezone Europe/Madrid

It never overwrites an existing vigilia.config.json (pass --force to replace it) and never needs the network.
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import config

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / config.FILENAME
EXAMPLE = ROOT / "vigilia.config.example.json"


def parser():
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--preset", help="name of a file in presets/ (without .json) to start from")
    p.add_argument("--lang", choices=config.LANGS)
    p.add_argument("--locale")
    p.add_argument("--timezone")
    p.add_argument("--lat", type=float)
    p.add_argument("--lon", type=float)
    p.add_argument("--force", action="store_true", help="replace an existing vigilia.config.json")
    return p


def check_tools(which=shutil.which, version=sys.version_info):
    """Problems that stop Vigilia from running, as text; Node.js is only needed to run the page tests."""
    problems = []
    if version < (3, 11):
        problems.append(f"Python 3.11 or newer is needed (this is {version[0]}.{version[1]})")
    if not which("node"):
        print("note: Node.js was not found; it is only needed to run the page tests (node --test tests/js/*.test.js)")
    return problems


def build(args, root=ROOT):
    """The settings to write: the preset or the example, with the command-line choices laid over them."""
    if args.preset:
        presets_dir = (root / "presets").resolve()
        source = (presets_dir / f"{args.preset}.json").resolve()
        if not source.is_relative_to(presets_dir) or not source.is_file():
            raise config.ConfigError(f"no such preset: {args.preset}")
    else:
        source = root / "vigilia.config.example.json"
        if not source.is_file():
            raise config.ConfigError(f"missing {source}")
    cfg = json.loads(source.read_text(encoding="utf-8"))
    for key in ("lang", "locale", "timezone"):
        if getattr(args, key) is not None:
            cfg[key] = getattr(args, key)
    if (args.lat is None) != (args.lon is None):
        raise config.ConfigError("--lat and --lon go together")
    if args.lat is not None:
        cfg["place"] = {"lat": args.lat, "lon": args.lon}
    config.validate(config.merge(config.DEFAULTS, cfg))
    return cfg


def main(argv, root=ROOT, run=subprocess.run, which=shutil.which):
    args = parser().parse_args(argv)
    problems = check_tools(which)
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    target = root / config.FILENAME
    if target.exists() and not args.force:
        print(f"{target.name} already exists: left as it is (use --force to replace it)")
    else:
        try:
            cfg = build(args, root)
        except config.ConfigError as error:
            print(error, file=sys.stderr)
            return 2
        target.write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"wrote {target.name}")
    if (root / ".git").exists() and which("git"):
        run(["git", "config", "core.hooksPath", ".githooks"], cwd=root, check=False)
        print("commit hook on (.githooks): syntax, tests and a secret scan run before each commit")
    print("\nNext:\n  python scripts/demo_server.py music --config vigilia.config.json\n  then open http://127.0.0.1:8799/")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
