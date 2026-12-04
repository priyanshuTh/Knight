"""
Tools shared by every data script: settings, database, data
files and short error messages
"""
import hashlib
import json
import os
import re
import sys
from contextlib import contextmanager
from datetime import datetime
from pymongo.errors import PyMongoError

# data file paths
DATA_DIR = os.path.dirname(os.path.abspath(__file__))
KEV_FILE = os.path.join(DATA_DIR, "known_exploited_vulnerabilities.json")
CVE_DIR = os.path.join(DATA_DIR, "cve")  # filled by fetch_cve.py
EPSS_FILE = os.path.join(DATA_DIR, "epss.json")  # filled by fetch_epss.py
COLLECTION = "vulnerabilities"
IMPORTS_COLLECTION = "imports"  # where KEV data is loaded
# year and number, e.g. CVE-2021-44228
CVE_PATTERN = re.compile(r"CVE-(\d{4})-(\d{4,})")

# config.py, validation.py and versions.py can be imported
sys.path.insert(0, os.path.dirname(DATA_DIR))
from config import SettingsError, connect_database  # noqa: E402


class ImportFailed(Exception):
    """A data script can't continue"""


def warn(message):
    print(f"WARNING: {message}", file=sys.stderr)


def run_script(main, cancelled):
    """Run main(), showing a short error and exit code, not a traceback"""
    try:
        main()
    except (ImportFailed, SettingsError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print(cancelled, file=sys.stderr)
        sys.exit(130)


def get_database():
    """Connect to MongoDB and check it is running or not"""
    client, db = connect_database()
    try:
        # MongoClient is lazy, so ping it
        client.admin.command("ping")
    except PyMongoError as e:
        client.close()
        # cut pymongo long server details
        reason = str(e).split(" (configured timeouts")[0]
        raise ImportFailed("Could not connect to MongoDB, is it running and "
                           f"is DATABASE_URL right? {reason}") from e
    return client, db


@contextmanager
def open_database():
    """get_database() for a with block, used by every data script
    Database errors become ImportFailed, and the connection always closes
    """
    client, db = get_database()
    try:
        yield db
    except PyMongoError as e:
        raise ImportFailed(f"Database error: {e}") from e
    finally:
        client.close()


def create_indexes(db):
    """All of Knight indexes, MongoDB skips the ones that already exist"""
    try:
        vulnerabilities = db[COLLECTION]
        # unique index first, so a CVE cannot be added twice
        vulnerabilities.create_index("cve_id", unique=True)
        vulnerabilities.create_index([("name", "text"),
                                      ("description", "text")])
        vulnerabilities.create_index([("vendor", 1), ("product", 1)])
        vulnerabilities.create_index([("date_added", -1)])
        vulnerabilities.create_index([("cvss.base_score", -1)])
        vulnerabilities.create_index("cpes")
        # one CISA name for each CPE name
        db.cpe_names.create_index("cpe", unique=True)
        db.users.create_index("username", unique=True)
        db.users.create_index("email", unique=True)
        # the providers in blueprints/oauth/oauth.py; sparse, as only an
        # account made with one has its ID
        for provider in ["google", "microsoft"]:
            db.users.create_index(f"oauth.{provider}", unique=True,
                                  sparse=True)
        # TTL indexes delete these once expires_at has passed
        db.blacklist.create_index("expires_at", expireAfterSeconds=0)
        db.blacklist.create_index("token")
        db.failed_logins.create_index("expires_at", expireAfterSeconds=0)
        db.failed_logins.create_index("username")
        db.refresh_tokens.create_index("expires_at", expireAfterSeconds=0)
        db.refresh_tokens.create_index("token_hash", unique=True)
        db.password_resets.create_index("expires_at", expireAfterSeconds=0)
        db.password_resets.create_index("user_id", unique=True)
        db.email_changes.create_index("expires_at", expireAfterSeconds=0)
        db.email_changes.create_index("user_id", unique=True)
        # sparse, as only a reset by link has one
        db.password_resets.create_index("token_hash", unique=True,
                                        sparse=True)
        # a user alerts, newest first
        db.alerts.create_index([("user_id", 1), ("created_at", -1)])
    except PyMongoError as e:
        raise ImportFailed(f"Could not create the indexes: {e}") from e


def load_kev_file(path):
    """Read the KEV file, return (version, entries)"""
    try:
        with open(path, encoding="utf-8") as f:
            kev = json.load(f)
    except FileNotFoundError:
        raise ImportFailed(f"Data file not found: {path}") from None
    except json.JSONDecodeError as e:
        raise ImportFailed(f"{path} is not valid JSON (line {e.lineno}, "
                           f"column {e.colno}): {e.msg}") from e
    except (OSError, UnicodeDecodeError) as e:
        raise ImportFailed(f"Could not read {path}: {e}") from e
    return kev_entries(kev, path)


def kev_entries(kev, source):
    """(version, entries) from KEV JSON, CISA format or a plain list"""
    if isinstance(kev, list):
        return "unknown", kev
    if isinstance(kev, dict) and isinstance(kev.get("vulnerabilities"), list):
        return kev.get("catalogVersion", "unknown"), kev["vulnerabilities"]
    raise ImportFailed(f"{source} has no list of vulnerabilities, "
                       "is it the KEV catalogue?")


def kev_fingerprint(entries):
    """SHA-256 of the entries, changes if any entry changes"""
    text = json.dumps(entries, sort_keys=True)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def write_file_safely(path, content):
    """Write to a .part file then rename, so no half written files are left behind"""
    part_path = path + ".part"
    try:
        with open(part_path, "wb") as f:
            f.write(content)
        os.replace(part_path, path)
    except OSError as e:
        raise ImportFailed(f"Could not save {path}: {e}") from e


def get_cve_id(entry):
    """The entry CVE ID, ValueError if it has no valid one"""
    if not isinstance(entry, dict):
        raise ValueError("entry is not a JSON object")
    cve_id = entry.get("cveID")
    if not isinstance(cve_id, str) or not CVE_PATTERN.fullmatch(cve_id):
        raise ValueError(f"entry has no valid cveID ({cve_id!r})")
    return cve_id


def cve_ids(entries):
    """Valid CVE IDs in the entries, in order and without repeats
    Bad entries are skipped quietly, build_documents warns about them
    """
    ids = {}
    for entry in entries:
        try:
            ids[get_cve_id(entry)] = None
        except ValueError:
            pass
    return list(ids)


def date_parser(text):
    """'2023-01-01', or a full timestamp such as '2023-01-01T10:00:00Z',
    gives that date at midnight. The whole value must be a real ISO date,
    so extra text after it is refused. None if empty or invalid
    """
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(str(text))
    except ValueError:
        warn(f"Unreadable date {text!r}, storing it as empty")
        return None
    return datetime(parsed.year, parsed.month, parsed.day)
