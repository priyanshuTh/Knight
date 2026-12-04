"""
CPE names (Common Platform Enumeration), the standard way to name
software, such as cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:*
Knight matches on the vendor and product, written as vendor:product
Used by the import, the assets, the exposure report, the alerts and the
CPE name suggestions
"""
import re

COLON = re.compile(r"(?<!\\):")  # a colon not escaped with a backslash
# one vendor or product, where \ escapes a character such as :
NAME = re.compile(r"(?:\\.|[^\s:*?\\]){1,100}")
NO_VALUE = {"", "*", "-"}  # any, or not applicable


def parse_cpe(text):
    """(vendor:product, version) from a CPE 2.3 name, the older cpe:/ form
    or just vendor:product. version is None when no single one is given,
    None if the text is none of these
    """
    if not isinstance(text, str):
        return None
    parts = COLON.split(text.strip().lower())
    if parts[:2] == ["cpe", "2.3"]:
        parts = parts[3:]  # after cpe:2.3:part
    elif parts[0] == "cpe" and len(parts) > 1 and parts[1].startswith("/"):
        parts = parts[2:]  # after cpe:/part
    elif len(parts) != 2:
        return None
    if len(parts) < 2 or not all(NAME.fullmatch(part) for part in parts[:2]):
        return None
    version = parts[2] if len(parts) > 2 else ""
    return f"{parts[0]}:{parts[1]}", None if version in NO_VALUE else version


def simple(name):
    """Only the letters and digits, in lower case, so pan-os and PAN-OS
    agree when a CPE name is compared with CISA's name
    """
    return re.sub(r"[^a-z0-9]", "", name.lower())


def cpe_name(text):
    """Just the vendor:product of a CPE name, None if it is not one"""
    parsed = parse_cpe(text)
    return parsed[0] if parsed else None
