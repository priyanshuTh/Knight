"""
Validation for query string and form values
Everything in a request arrives as text. Each helper converts it to
the right type, or aborts with a 400 that says what is wrong
Used by all the blueprints
"""
import math
import re
from datetime import datetime
import bcrypt
from bson import ObjectId
from flask import abort
from cpe import parse_cpe

BCRYPT_LIMIT = 72  # bcrypt only uses the first 72 bytes of a password
SHORTEST_PASSWORD = 16
CVE_PATTERN = re.compile(r"CVE-\d{4}-\d{4,}")
CWE_PATTERN = re.compile(r"CWE-\d+")
SEVERITIES = ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"]  # NONE: score 0
USERNAME_PATTERN = re.compile(r"[a-z0-9_]{3,30}")
# kept for generate_users.py, so nobody can register one
DUMMY_USERNAME = re.compile(r"dummy_user\d+")
EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
CPE_EXAMPLE = "cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:*"
# control characters such as a line break, which would let a name or a
# piece of software start new lines of its own in an email
CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]")


def check_names(names, allowed, kind):
    """Reject unknown parameter or field names, e.g. "vendr"."""
    unknown = sorted(set(names) - set(allowed))
    if unknown:
        abort(400, f"unknown {kind}: {', '.join(unknown)}. "
                   f"Use: {', '.join(allowed) or 'none'}")


def check_cve_id(text):
    cve_id = text.strip().upper()
    if not CVE_PATTERN.fullmatch(cve_id):
        abort(400, "a CVE ID looks like CVE-2021-44228")
    return cve_id


def check_note_id(text):
    return check_object_id("a note ID", text)


def read_page(args):
    # capped, a huge skip overflows MongoDB 8-byte int
    page = to_whole_number("page", args.get("page", "1"), 1, 10000)
    page_size = to_whole_number("page_size", args.get("page_size", "10"),
                                1, 100)
    return page, page_size


def page_reply(page, page_size, total, results):
    """The JSON body for one page of a list, goes with read_page"""
    return {
        "page": page,
        "page_size": page_size,
        "pages": math.ceil(total / page_size),
        "total": total,
        "results": results,
    }


def to_whole_number(name, text, lowest, highest):
    # more digits than highest is too big anyway, and int() refuses over
    # 4,300 of them, which was a 500
    if (not text.isdecimal() or len(text.lstrip("0")) > len(str(highest))
            or not lowest <= int(text) <= highest):
        abort(400, f"{name} must be a whole number from {lowest} to "
                   f"{highest}")
    return int(text)


def to_choice(name, text, choices):
    if text not in choices:
        abort(400, f"{name} must be one of: {', '.join(choices)}")
    return text


def to_text(name, text, longest):
    if text is None or not text.strip():
        abort(400, f"{name} is missing or empty")
    text = text.strip()
    if len(text) > longest:
        abort(400, f"{name} can be at most {longest} characters")
    if "\x00" in text:  # null byte breaks $regex
        abort(400, f"{name} cannot contain a null character")
    return text


def to_line(name, text, longest):
    """to_text on one line, for names and software, which go into emails"""
    text = to_text(name, text, longest)
    if CONTROL.search(text):
        abort(400, f"{name} cannot contain a line break or other control "
                   "character")
    return text


def to_cpe(name, text):
    """A CPE name in lower case, a full one or just vendor:product"""
    cpe = to_line(name, text, 300).lower()
    if parse_cpe(cpe) is None:
        abort(400, f"{name} must look like {CPE_EXAMPLE} or apache:log4j")
    return cpe


def to_list(name, text):
    """Split "Microsoft, Apple" into ["Microsoft", "Apple"]"""
    items = [item.strip() for item in text.split(",") if item.strip()]
    if not items:
        abort(400, f"{name} needs at least one value")
    return items


def to_severities(text):
    return [to_choice("severity", item.upper(), SEVERITIES)
            for item in to_list("severity", text)]


def to_cwes(name, text):
    cwes = [item.upper() for item in to_list(name, text)]
    for cwe in cwes:
        if not CWE_PATTERN.fullmatch(cwe):
            abort(400, f"{name} must look like CWE-79")
    return cwes


def to_bool(name, text):
    word = text.strip().lower()
    if word not in ("true", "false"):
        abort(400, f"{name} must be true or false")
    return word == "true"


def to_score(name, text):
    """A CVSS score, 0 to 10"""
    return to_number(name, text, 0, 10)


def to_date(name, text):
    try:
        return datetime.strptime(text.strip(), "%Y-%m-%d")
    except ValueError:
        abort(400, f"{name} must be a real date, such as 2021-12-10")


def to_username(text):
    """Usernames are stored in lower case"""
    username = to_text("username", text, 30).lower()
    if not USERNAME_PATTERN.fullmatch(username):
        abort(400, "username must be 3 to 30 letters, digits or underscores")
    if DUMMY_USERNAME.fullmatch(username):
        abort(400, "usernames like dummy_user01 are kept for test data")
    return username


def to_email(text):
    email = to_text("email", text, 254).lower()
    if not EMAIL_PATTERN.fullmatch(email):
        abort(400, "email must look like name@example.com")
    return email


def to_password(text, name="password"):
    """Not stripped, spaces are part of the password"""
    if text is None or len(text) < SHORTEST_PASSWORD:
        abort(400, f"{name} must be at least {SHORTEST_PASSWORD} characters")
    if len(text.encode("utf-8")) > BCRYPT_LIMIT:
        abort(400, f"{name} is too long: {BCRYPT_LIMIT} bytes at most")
    return text


def hash_password(password):
    """Hash a password with bcrypt, used by auth.py and seed_users.py"""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode()


def check_object_id(name, text):
    """ObjectId from the URL, e.g. an asset or user ID"""
    if not ObjectId.is_valid(text):
        abort(400, f"{name} is 24 characters long, using 0-9 and a-f")
    return ObjectId(text)


def to_importance(text):
    """1 = low, 2 = medium, 3 = high"""
    return int(to_choice("importance", text.strip(), ["1", "2", "3"]))


def to_number(name, text, lowest, highest):
    problem = f"{name} must be a number from {lowest} to {highest}"
    try:
        number = float(text)
    except ValueError:
        abort(400, problem)
    if not lowest <= number <= highest:  # also catches nan
        abort(400, problem)
    return number
