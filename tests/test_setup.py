import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import config  # noqa: E402
import setup  # noqa: E402


def sandbox():
    """A scratch copy of the files setup reads, so nothing real is written."""
    folder = Path(tempfile.mkdtemp())
    shutil.copy(ROOT / "vigilia.config.example.json", folder)
    shutil.copytree(ROOT / "presets", folder / "presets")
    return folder


def run(folder, *argv, which=lambda name: name):
    calls = []
    with mock.patch("sys.stdout"), mock.patch("sys.stderr"):
        code = setup.main(list(argv), root=folder, run=lambda *a, **k: calls.append(a[0]), which=which)
    return code, calls


class SetupTest(unittest.TestCase):
    def setUp(self):
        self.folder = sandbox()
        self.addCleanup(shutil.rmtree, self.folder, True)
        self.target = self.folder / "vigilia.config.json"

    def written(self):
        return json.loads(self.target.read_text(encoding="utf-8"))

    def test_it_writes_a_valid_settings_file_from_the_example(self):
        self.assertEqual(run(self.folder)[0], 0)
        self.assertEqual(config.load(self.target)["teams"][0]["key"], "city")

    def test_it_starts_from_a_preset_and_the_flags_win_over_it(self):
        self.assertEqual(run(self.folder, "--preset", "ricotera", "--lang", "en", "--lat", "1", "--lon", "2")[0], 0)
        cfg = self.written()
        self.assertEqual((cfg["lang"], cfg["locale"], cfg["place"]), ("en", "es-AR", {"lat": 1.0, "lon": 2.0}))

    def test_it_never_overwrites_without_force(self):
        self.target.write_text('{"lang": "es"}', encoding="utf-8")
        run(self.folder)
        self.assertEqual(self.written(), {"lang": "es"})
        run(self.folder, "--force")
        self.assertEqual(self.written()["lang"], "en")

    def test_bad_input_is_refused_without_writing_anything(self):
        for argv in (["--preset", "nope"], ["--preset", "../vigilia.config.example"], ["--lat", "10"], ["--lat", "99", "--lon", "0"]):
            with self.subTest(argv=argv):
                self.assertEqual(run(self.folder, *argv)[0], 2)
                self.assertFalse(self.target.exists())

    def test_it_turns_on_the_hook_only_inside_a_git_clone(self):
        self.assertEqual(run(self.folder)[1], [])
        (self.folder / ".git").mkdir()
        self.assertEqual(run(self.folder, "--force")[1], [["git", "config", "core.hooksPath", ".githooks"]])
        self.assertEqual(run(self.folder, "--force", which=lambda name: None if name == "git" else name)[1], [])

    def test_an_old_python_stops_it_and_a_missing_node_only_warns(self):
        self.assertEqual(setup.check_tools(lambda n: n, (3, 10, 0)), ["Python 3.11 or newer is needed (this is 3.10)"])
        with mock.patch("builtins.print") as shown:
            self.assertEqual(setup.check_tools(lambda n: None, (3, 12, 0)), [])
        self.assertIn("Node.js was not found", shown.call_args.args[0])


if __name__ == "__main__":
    unittest.main()
