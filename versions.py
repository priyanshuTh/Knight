"""
Version numbers as text that sorts in version order
MongoDB compares text one character at a time, so 2.9 would come after
2.15. Here each number is padded to ten digits, so the exposure report
can compare versions with $gte and $lt
Used by import_data.py and the exposure report
"""
import re

# a number first, then parts joined by . - _ or +, e.g. 2.0-beta9, 10.2.9-h1
VERSION = re.compile(r"v?(\d+(?:[._+-]?[a-z0-9]+)*)")
PART = re.compile(r"\d+|[a-z]+")
# words for a test release, which comes before the real one: 2.0-beta9 < 2.0
PRE_RELEASE = {"alpha", "beta", "rc", "pre", "preview", "dev", "snapshot",
               "m", "milestone", "ea"}
DIGITS = 10  # longer numbers are hashes or dates, not versions

# the characters sort as: test release word < end < other word < number
# other words are fixes, as in 10.2.9-h1 or 1.0.1a
PRE_WORD = ","
END = "-"
WORD = "-"
NUMBER = "."
UP_TO = "~"  # sorts after all of them, so key + UP_TO is just above key


def without_zeros(parts):
    """2.0 is 2.0.0 and 2.0-beta is 2-beta, so drop zeros before a word or
    the end
    """
    kept = []
    for part in parts + [""]:
        if not part.isdigit():
            while kept and kept[-1].isdigit() and int(kept[-1]) == 0:
                kept.pop()
        kept.append(part)
    return kept[:-1]


def version_key(text):
    """Sort key for a version such as 2.14.1, None if it is not one"""
    if not isinstance(text, str):
        return None
    match = VERSION.fullmatch(text.strip().lower())
    if match is None:
        return None
    key = ""
    for part in without_zeros(PART.findall(match.group(1))):
        if part.isdigit():
            number = part.lstrip("0") or "0"
            if len(number) > DIGITS:
                return None
            key += NUMBER + number.zfill(DIGITS)
        elif part in PRE_RELEASE:
            key += PRE_WORD + part
        else:
            key += WORD + part
    return key + END


def up_to(key):
    """End of a range that includes key, and its fixes such as key-h1"""
    return key + UP_TO


def major_version(key):
    """First number of a version key, 2 for 2.14.1, None for 0 or no key"""
    if not key or not key.startswith(NUMBER):
        return None
    return int(key[1:1 + DIGITS])
