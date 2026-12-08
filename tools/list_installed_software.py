"""Lists the programs installed on this computer, for Knight's Find my software page.

Writes one Name<TAB>version line per program to my_software.txt and prints how many it
found. It only reads: it sends nothing anywhere and needs no admin rights or password.
Open the file, check it, then import it on the Find my software page.

usage: python tools/list_installed_software.py [file]
"""
import argparse
import platform
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path

UNINSTALL = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"
UNINSTALL_32_BIT = r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
WINDOWS_VERSION = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion"
MAC_APPLICATIONS = (Path("/Applications"), Path.home() / "Applications")
HEADER = "# programs on this computer, from list_installed_software.py: Name<TAB>version"


def registry_value(registry, key, name):
    try:
        return registry.QueryValueEx(key, name)[0]
    except OSError:
        return None


def windows_programs(registry=None):
    """What Apps > Installed apps lists, from the registry, plus Windows itself."""
    if registry is None:
        import winreg as registry
    # the 64-bit view, so a 32-bit Python isn't sent to WOW6432Node for both
    view = registry.KEY_READ | registry.KEY_WOW64_64KEY
    places = [
        (registry.HKEY_LOCAL_MACHINE, UNINSTALL),
        (registry.HKEY_LOCAL_MACHINE, UNINSTALL_32_BIT),
        (registry.HKEY_CURRENT_USER, UNINSTALL),
    ]
    programs = []
    for hive, path in places:
        try:
            parent = registry.OpenKey(hive, path, 0, view)
        except OSError:
            continue
        with parent:
            for i in range(registry.QueryInfoKey(parent)[0]):
                with registry.OpenKey(parent, registry.EnumKey(parent, i), 0, view) as entry:
                    name = registry_value(registry, entry, "DisplayName")
                    # parts of Windows, and updates filed under the program they update
                    hidden = registry_value(registry, entry, "SystemComponent") == 1
                    update = registry_value(registry, entry, "ParentKeyName") is not None
                    if name and not hidden and not update:
                        version = registry_value(registry, entry, "DisplayVersion")
                        programs.append((name, version or ""))
    with registry.OpenKey(registry.HKEY_LOCAL_MACHINE, WINDOWS_VERSION, 0, view) as key:
        build = registry_value(registry, key, "CurrentBuild")
        patch = registry_value(registry, key, "UBR")
    # Windows 11 still numbers itself 10.0
    version = f"10.0.{build}" if patch is None else f"10.0.{build}.{patch}"
    programs.append(("Microsoft Windows", version))
    return programs


def mac_programs(folders=MAC_APPLICATIONS):
    """Every app in Applications, plus macOS itself."""
    programs = []
    for folder in folders:
        for app in sorted(folder.glob("*.app")):
            try:
                with open(app / "Contents" / "Info.plist", "rb") as file:
                    version = plistlib.load(file).get("CFBundleShortVersionString", "")
            except (OSError, plistlib.InvalidFileException, ValueError):
                version = ""
            # the name Finder shows, such as Google Chrome where the app calls itself Chrome
            programs.append((app.stem, str(version)))
    programs.append(("Apple macOS", platform.mac_ver()[0]))
    return programs


def linux_programs():
    """Installed packages from dpkg, or rpm where there is no dpkg, plus the kernel."""
    if shutil.which("dpkg-query"):
        # dpkg also remembers removed packages whose settings are left
        dpkg_format = "${db:Status-Status}\t${Package}\t${Version}\n"
        command = ["dpkg-query", "-W", f"--showformat={dpkg_format}"]
    elif shutil.which("rpm"):
        command = ["rpm", "-qa", "--qf", "installed\t%{NAME}\t%{VERSION}\n"]
    else:
        raise SystemExit("Found neither dpkg nor rpm, so can't list the packages.")
    output = subprocess.run(command, capture_output=True, text=True, check=True).stdout
    programs = []
    for line in output.splitlines():
        status, name, version = (line.split("\t") + ["", ""])[:3]
        if status == "installed":
            programs.append((name, version))
    programs.append(("Linux Kernel", platform.release()))
    return programs


def installed_programs(system=None):
    system = system or platform.system()
    if system == "Windows":
        return windows_programs()
    if system == "Darwin":
        return mac_programs()
    if system == "Linux":
        return linux_programs()
    raise SystemExit(f"Can't list the programs on {system}.")


def one_line(text):
    # a tab or a line break in a name would split it in two
    return " ".join(str(text).split())


def lines_for(programs):
    """The file's lines: sorted, each program once, a header the import skips."""
    unique = {(one_line(name), one_line(version)) for name, version in programs}
    rows = sorted((row for row in unique if row[0]), key=lambda row: (row[0].lower(), row))
    return [HEADER] + [f"{name}\t{version}" for name, version in rows]


def main(argv=None):
    parser = argparse.ArgumentParser(description="List the programs on this computer for Knight.")
    parser.add_argument("file", nargs="?", default="my_software.txt", help="where to write the list")
    args = parser.parse_args(argv)
    lines = lines_for(installed_programs())
    path = Path(args.file)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"Found {len(lines) - 1} programs and wrote them to {path}.")
    print("Read it, then import it on Knight's Find my software page.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
