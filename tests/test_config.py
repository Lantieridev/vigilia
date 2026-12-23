import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import config  # noqa: E402


def write(folder, data, name="vigilia.config.json"):
    path = Path(folder) / name
    path.write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")
    return path


class DefaultsTest(unittest.TestCase):
    def test_with_no_file_the_defaults_apply_and_hold_nothing_personal(self):
        with tempfile.TemporaryDirectory() as d:
            cfg = config.load(environ={}, cwd=d)
        self.assertEqual(cfg, config.DEFAULTS)
        self.assertEqual((cfg["lang"], cfg["place"], cfg["teams"], cfg["phrases"]), ("en", None, [], []))
        text = json.dumps(cfg).lower()
        for word in ("river", "indio", "solari", "redondo", "ricot", "cordoba", "argentin"):
            self.assertNotIn(word, text)

    def test_loading_never_hands_out_the_defaults_themselves(self):
        with tempfile.TemporaryDirectory() as d:
            config.load(environ={}, cwd=d)["night"]["from"] = 1
        self.assertEqual(config.DEFAULTS["night"]["from"], 23)


class MergeTest(unittest.TestCase):
    def test_objects_merge_key_by_key_and_lists_and_scalars_are_replaced(self):
        base = {"a": {"x": 1, "y": 2}, "list": [1, 2], "n": 1}
        out = config.merge(base, {"a": {"y": 3}, "list": [9], "n": None})
        self.assertEqual(out, {"a": {"x": 1, "y": 3}, "list": [9], "n": None})
        self.assertEqual(base, {"a": {"x": 1, "y": 2}, "list": [1, 2], "n": 1})  # the input did not change

    def test_a_file_only_changes_what_it_names(self):
        with tempfile.TemporaryDirectory() as d:
            cfg = config.load(write(d, {"lang": "es", "night": {"to": 7}, "calendar": {"title": "Partidos"}}))
        self.assertEqual((cfg["lang"], cfg["night"], cfg["calendar"]["title"]), ("es", {"from": 23, "to": 7}, "Partidos"))
        self.assertEqual(cfg["calendar"]["api"], config.DEFAULTS["calendar"]["api"])


class FindTest(unittest.TestCase):
    def test_the_path_beats_the_environment_which_beats_the_local_file(self):
        with tempfile.TemporaryDirectory() as d:
            local = write(d, {}, "vigilia.config.json")
            env = write(d, {}, "env.json")
            given = write(d, {}, "given.json")
            self.assertEqual(config.find(None, {}, d), local)
            self.assertEqual(config.find(None, {"VIGILIA_CONFIG": str(env)}, d), env)
            self.assertEqual(config.find(given, {"VIGILIA_CONFIG": str(env)}, d), given)

    def test_an_explicit_file_that_is_missing_is_an_error_but_a_missing_local_one_is_not(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertIsNone(config.find(None, {}, d))
            with self.assertRaisesRegex(config.ConfigError, "not found"):
                config.find(Path(d) / "nope.json", {}, d)
            with self.assertRaisesRegex(config.ConfigError, "not found"):
                config.find(None, {"VIGILIA_CONFIG": str(Path(d) / "nope.json")}, d)

    def test_broken_json_and_a_non_object_are_reported_with_the_file_name(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaisesRegex(config.ConfigError, "cannot read"):
                config.load(write(d, "{not json"))
            with self.assertRaisesRegex(config.ConfigError, "JSON object"):
                config.load(write(d, "[1]"))


class ValidateTest(unittest.TestCase):
    def check(self, **change):
        return config.validate(config.merge(config.DEFAULTS, change))

    def test_bad_values_are_refused_naming_the_setting(self):
        bad = [
            ({"lang": "fr"}, "lang"), ({"locale": 5}, "locale"), ({"timezone": None}, "timezone"),
            ({"place": {"lat": 91, "lon": 0}}, "place"), ({"place": {"lat": 1}}, "place"), ({"place": [1, 2]}, "place"),
            ({"place": {"lat": True, "lon": 0}}, "place"), ({"night": {"from": 24}}, "night.from"),
            ({"night": {"to": "8"}}, "night.to"), ({"teams": {}}, "teams"), ({"teams": [{"name": "x"}]}, "team"),
            ({"teams": [{"key": "a", "name": "A", "id": "7"}]}, "id"), ({"phrases": "hi"}, "phrases"),
            ({"calendar": {"leagues": []}}, "leagues"), ({"calendar": {"url": 1}}, "calendar.url"),
            ({"colour": "red"}, "unknown setting"),
            ({"night": None}, "night"), ({"night": {"start": 22}}, "night"),
            ({"place": {"lat": 1, "lon": 2, "extra": 3}}, "place"),
            ({"calendar": None}, "calendar"), ({"calendar": {"titel": "X"}}, "calendar"),
            ({"calendar": {"file": ""}}, "calendar.file"),
            ({"calendar": {"file": "../evil.ics"}}, "calendar.file"),
            ({"calendar": {"file": "sub/evil.ics"}}, "calendar.file"),
            ({"calendar": {"file": r"sub\evil.ics"}}, "calendar.file"),
            ({"calendar": {"leagues": {"epl": 123}}}, "calendar.leagues"),
            ({"teams": [{"key": "a", "name": "A", "id": True}]}, "id"),
            ({"teams": [{"key": "a", "name": "A", "match": 42}]}, "match"),
            ({"teams": [{"key": "a", "name": "A", "match": "[unclosed"}]}, "match"),
            ({"teams": [{"key": "a", "name": "A", "color": 123}]}, "color"),
        ]
        for change, word in bad:
            with self.subTest(change=change), self.assertRaisesRegex(config.ConfigError, word):
                self.check(**change)

    def test_good_values_pass(self):
        self.check(place={"lat": -31.4, "lon": -64.2}, teams=[{"key": "a", "name": "A", "id": 5}], night={"from": 0, "to": 23})
        self.check(place=None, lang="es")


class ShippedFilesTest(unittest.TestCase):
    def test_the_example_and_every_preset_are_valid(self):
        for path in [ROOT / "vigilia.config.example.json", *(ROOT / "presets").glob("*.json")]:
            with self.subTest(path=path.name):
                config.load(path)

    def test_the_ricotera_preset_keeps_the_original_setup(self):
        cfg = config.load(ROOT / "presets" / "ricotera.json")
        self.assertEqual((cfg["lang"], cfg["locale"], cfg["timezone"]), ("es", "es-AR", "America/Argentina/Cordoba"))
        self.assertEqual({t["key"]: t["id"] for t in cfg["teams"]}, {"river": 135171, "argentina": 134509})
        self.assertEqual(cfg["calendar"]["file"], "partidos.ics")


class WebTest(unittest.TestCase):
    def test_the_page_gets_its_part_and_never_ids_urls_or_phrases(self):
        cfg = config.load(ROOT / "presets" / "ricotera.json")
        page = config.web(cfg)
        self.assertEqual(set(page), {"lang", "locale", "timezone", "place", "night", "teams"})
        self.assertEqual(page["teams"][0], {"key": "river", "name": "River Plate", "match": "river", "color": "#e4202c"})
        self.assertNotIn("calendar", page)
        self.assertNotIn("135171", json.dumps(page))


@unittest.skipUnless(shutil.which("node"), "needs Node.js")
class PageDefaultsTest(unittest.TestCase):
    def test_the_page_defaults_match_the_ones_in_config_py(self):
        script = 'process.stdout.write(JSON.stringify(require("./web/js/lib.js").DEFAULTS))'
        out = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(out), config.web(config.DEFAULTS))


if __name__ == "__main__":
    unittest.main()
