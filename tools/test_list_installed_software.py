"""Tests for list_installed_software.py: python -m unittest discover tools"""
import io
import plistlib
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import list_installed_software as listing

UNINSTALL = listing.UNINSTALL


class FakeKey:
    def __init__(self, values=None, children=None):
        self.values = values or {}
        self.children = children or {}

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class FakeRegistry:
    """Just enough of winreg: keys by path, each with values and subkeys."""

    HKEY_LOCAL_MACHINE = "HKLM"
    HKEY_CURRENT_USER = "HKCU"
    KEY_READ = 1
    KEY_WOW64_64KEY = 256

    def __init__(self, keys):
        self.keys = keys
        self.views = set()

    def OpenKey(self, parent, path, reserved, access):
        self.views.add(access)
        key = parent.children.get(path) if isinstance(parent, FakeKey) else self.keys.get((parent, path))
        if key is None:
            raise FileNotFoundError(path)
        return key

    def QueryInfoKey(self, key):
        return (len(key.children), len(key.values), 0)

    def EnumKey(self, key, i):
        return list(key.children)[i]

    def QueryValueEx(self, key, name):
        if name not in key.values:
            raise FileNotFoundError(name)
        return key.values[name], 1


def windows(build=None):
    machine = FakeKey(children={
        "Chrome": FakeKey({"DisplayName": "Google Chrome", "DisplayVersion": "131.0.6778.86"}),
        "Driver": FakeKey({"DisplayName": "Intel Driver", "SystemComponent": 1}),
        "KB501": FakeKey({"DisplayName": "Update for Office", "ParentKeyName": "Office"}),
        "Empty": FakeKey({"DisplayVersion": "1.0"}),
    })
    old = FakeKey(children={"7-Zip": FakeKey({"DisplayName": "7-Zip 23.01"})})
    user = FakeKey(children={"Code": FakeKey({"DisplayName": "Microsoft Visual Studio Code",
                                              "DisplayVersion": "1.95.3"})})
    version = {"CurrentBuild": "26100"}
    if build is not None:
        version["UBR"] = build
    return FakeRegistry({
        ("HKLM", UNINSTALL): machine,
        ("HKLM", listing.UNINSTALL_32_BIT): old,
        ("HKCU", UNINSTALL): user,
        ("HKLM", listing.WINDOWS_VERSION): FakeKey(version),
    })


class WindowsTests(unittest.TestCase):
    def test_reads_all_three_places_and_skips_parts_and_updates(self):
        programs = listing.windows_programs(windows(2605))

        self.assertEqual(programs, [
            ("Google Chrome", "131.0.6778.86"),
            ("7-Zip 23.01", ""),
            ("Microsoft Visual Studio Code", "1.95.3"),
            ("Microsoft Windows", "10.0.26100.2605"),
        ])

    def test_reads_the_64_bit_view(self):
        registry = windows(2605)
        listing.windows_programs(registry)

        self.assertEqual(registry.views, {registry.KEY_READ | registry.KEY_WOW64_64KEY})

    def test_windows_without_a_patch_number(self):
        programs = listing.windows_programs(windows())

        self.assertEqual(programs[-1], ("Microsoft Windows", "10.0.26100"))

    def test_a_missing_place_is_skipped(self):
        registry = windows(1)
        del registry.keys[("HKCU", UNINSTALL)]

        names = [name for name, _ in listing.windows_programs(registry)]

        self.assertNotIn("Microsoft Visual Studio Code", names)
        self.assertIn("Google Chrome", names)


class MacTests(unittest.TestCase):
    def test_reads_each_app_by_its_folder_name(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for app, info in [
                ("Google Chrome", {"CFBundleName": "Chrome", "CFBundleShortVersionString": "131.0"}),
                ("Notes", {"CFBundleName": "Notes"}),
            ]:
                (root / f"{app}.app" / "Contents").mkdir(parents=True)
                with open(root / f"{app}.app" / "Contents" / "Info.plist", "wb") as file:
                    plistlib.dump(info, file, fmt=plistlib.FMT_BINARY)
            (root / "Broken.app" / "Contents").mkdir(parents=True)
            (root / "Broken.app" / "Contents" / "Info.plist").write_bytes(b"not a plist")
            (root / "readme.txt").write_text("not an app")

            with mock.patch("platform.mac_ver", return_value=("15.1", ("", "", ""), "arm64")):
                programs = listing.mac_programs([root, root / "missing"])

        self.assertEqual(programs, [
            ("Broken", ""),
            ("Google Chrome", "131.0"),
            ("Notes", ""),
            ("Apple macOS", "15.1"),
        ])


class LinuxTests(unittest.TestCase):
    def run_with(self, found, output):
        done = subprocess.CompletedProcess([], 0, stdout=output)
        with mock.patch("shutil.which", side_effect=lambda tool: tool in found), \
                mock.patch("subprocess.run", return_value=done) as run, \
                mock.patch("platform.release", return_value="6.8.0-45-generic"):
            return listing.linux_programs(), run.call_args

    def test_dpkg_lists_only_installed_packages_with_no_shell(self):
        programs, call = self.run_with(
            {"dpkg-query", "rpm"},
            "installed\tfirefox\t132.0+build1\nconfig-files\topenssl\t3.0.2\ninstalled\tbash\t5.2\n",
        )

        self.assertEqual(programs, [
            ("firefox", "132.0+build1"), ("bash", "5.2"), ("Linux Kernel", "6.8.0-45-generic"),
        ])
        self.assertEqual(call.args[0][0], "dpkg-query")
        self.assertNotIn("shell", call.kwargs)

    def test_rpm_when_there_is_no_dpkg(self):
        programs, call = self.run_with({"rpm"}, "installed\tkernel-core\t6.11.4\n")

        self.assertEqual(call.args[0][:2], ["rpm", "-qa"])
        self.assertEqual(programs[0], ("kernel-core", "6.11.4"))

    def test_says_so_with_neither(self):
        with mock.patch("shutil.which", return_value=None):
            with self.assertRaises(SystemExit):
                listing.linux_programs()


class FileTests(unittest.TestCase):
    def test_lines_are_sorted_once_each_and_one_line_each(self):
        lines = listing.lines_for([
            ("Zoom", "6.2"), ("7-Zip", "23.01"), ("Adobe\tReader", "24.1"),
            ("7-Zip", "23.01"), ("", "1.0"), ("apache  Log4j", " 2.14.1\n"),
        ])

        self.assertEqual(lines, [
            listing.HEADER,
            "7-Zip\t23.01",
            "Adobe Reader\t24.1",
            "apache Log4j\t2.14.1",
            "Zoom\t6.2",
        ])

    def test_writes_the_file_and_prints_only_the_count(self):
        programs = [("Google Chrome", "131.0"), ("Mozilla Firefox", "132.0")]
        with tempfile.TemporaryDirectory() as folder, \
                mock.patch.object(listing, "installed_programs", return_value=programs):
            path = Path(folder) / "my_software.txt"
            out = io.StringIO()
            with redirect_stdout(out):
                listing.main([str(path)])
            text = path.read_bytes().decode("utf-8")

        self.assertEqual(text, f"{listing.HEADER}\nGoogle Chrome\t131.0\nMozilla Firefox\t132.0\n")
        self.assertIn("Found 2 programs", out.getvalue())
        self.assertNotIn("Chrome", out.getvalue())

    def test_another_system_is_refused(self):
        with self.assertRaises(SystemExit):
            listing.installed_programs("Plan9")


if __name__ == "__main__":
    unittest.main()
