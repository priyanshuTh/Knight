"""Import the KEV catalogue and CVE details into MongoDB"""
import hashlib
import json
import os
import re
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from bson import ObjectId
from pymongo import DeleteMany, InsertOne, UpdateOne
from pymongo.errors import BulkWriteError, PyMongoError

# data file paths
DATA_DIR = os.path.dirname(os.path.abspath(__file__))
KEV_FILE = os.path.join(DATA_DIR, "known_exploited_vulnerabilities.json")
CVE_DIR = os.path.join(DATA_DIR, "cve")  # filled by fetch_cve.py
EPSS_FILE = os.path.join(DATA_DIR, "epss.json")  # filled by fetch_epss.py
COLLECTION = "vulnerabilities"
# CVSS v3 first, so the scores already used stay the same, then v4.0,
# which has the same severity bands
CVSS_VERSIONS = [{"cvssV3_1": "3.1", "cvssV3_0": "3.0"}, {"cvssV4_0": "4.0"}]
# added by users through the API, an import never touches them
USER_FIELDS = ("notes",)
IMPORTS_COLLECTION = "imports"  # where KEV data is loaded
# year and number, e.g. CVE-2021-44228
CVE_PATTERN = re.compile(r"CVE-(\d{4})-(\d{4,})")

# so config.py and validation.py can be imported
sys.path.insert(0, os.path.dirname(DATA_DIR))
from config import SettingsError, connect_database  # noqa: E402
# accounts made by generate_users.py, their notes don't keep an old CVE
from validation import DUMMY_USERNAME  # noqa: E402
from versions import major_version, up_to, version_key  # noqa: E402


class ImportFailed(Exception):
    """A data script can't continue."""


def warn(message):
    print(f"WARNING: {message}", file=sys.stderr)


def run_script(main, cancelled):
    """Run main(), showing a short error and exit code, not a traceback."""
    try:
        main()
    except (ImportFailed, SettingsError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print(cancelled, file=sys.stderr)
        sys.exit(130)


def get_database():
    """Connect to MongoDB and check it's running."""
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
    """All of Knight's indexes, MongoDB skips the ones that already exist"""
    try:
        vulnerabilities = db[COLLECTION]
        # unique index first, so a CVE cannot be added twice
        vulnerabilities.create_index("cve_id", unique=True)
        vulnerabilities.create_index([("name", "text"),
                                      ("description", "text")])
        vulnerabilities.create_index([("vendor", 1), ("product", 1)])
        vulnerabilities.create_index([("date_added", -1)])
        vulnerabilities.create_index([("cvss.base_score", -1)])
        db.users.create_index("username", unique=True)
        db.users.create_index("email", unique=True)
        # TTL index deletes tokens once expires_at has passed
        db.blacklist.create_index("expires_at", expireAfterSeconds=0)
        db.blacklist.create_index("token")
    except PyMongoError as e:
        raise ImportFailed(f"Could not create the indexes: {e}") from e


def load_kev_file(path):
    """Read the KEV file, return (version, entries)."""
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
    """(version, entries) from KEV JSON, CISA's format or a plain list."""
    if isinstance(kev, list):
        return "unknown", kev
    if isinstance(kev, dict) and isinstance(kev.get("vulnerabilities"), list):
        return kev.get("catalogVersion", "unknown"), kev["vulnerabilities"]
    raise ImportFailed(f"{source} has no list of vulnerabilities, "
                       "is it the KEV catalogue?")


def kev_fingerprint(entries):
    """SHA-256 of the entries, changes if any entry changes."""
    text = json.dumps(entries, sort_keys=True)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def write_file_safely(path, content):
    """Write to a .part file then rename, so no half-written files."""
    part_path = path + ".part"
    try:
        with open(part_path, "wb") as f:
            f.write(content)
        os.replace(part_path, path)
    except OSError as e:
        raise ImportFailed(f"Could not save {path}: {e}") from e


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


def split_text(text, separator):
    """Split and drop empty parts: 'a ; ; b' -> ['a', 'b']."""
    if not text or not isinstance(text, str):
        return []
    parts = [part.strip(' ",') for part in text.split(separator)]
    return [part for part in parts if part]


def load_cve(cve_id):
    """Saved CVE record, or None if missing or unreadable."""
    path = os.path.join(CVE_DIR, f"{cve_id}.json")
    if not os.path.exists(path):
        return None
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError) as e:  # bad JSON or encoding
        warn(f"Could not read {path}: {e}")
        return None


def cvss_from(metrics, versions):
    """First score of these CVSS versions in the metrics, or None"""
    for metric in metrics:
        for name, version in versions.items():
            score = metric.get(name)
            if score:
                return {
                    "base_score": score["baseScore"],
                    "severity": score["baseSeverity"],
                    "vector": score["vectorString"],
                    "version": version,
                }
    return None


def find_cvss(record):
    """CISA-ADP score if there is one, otherwise the CNA's, and v3 from
    either before v4.0
    """
    containers = [adp for adp in record["containers"].get("adp", [])
                  if adp["providerMetadata"].get("shortName") == "CISA-ADP"]
    containers.append(record["containers"]["cna"])
    for versions in CVSS_VERSIONS:
        for container in containers:
            cvss = cvss_from(container.get("metrics", []), versions)
            if cvss:
                return cvss
    return None


def version_text(version):
    """Version range as text, e.g. '2.0 to before 2.15'."""
    if "lessThan" in version:
        return f"{version['version']} to before {version['lessThan']}"
    if "lessThanOrEqual" in version:
        return f"{version['version']} to {version['lessThanOrEqual']}"
    return version["version"]


def find_affected(record):
    """Affected products, each with an _id."""
    affected = []
    for item in record["containers"]["cna"].get("affected", []):
        affected.append({
            "_id": ObjectId(),
            "vendor": item.get("vendor"),
            "product": item.get("product"),
            "versions": [version_text(v) for v in item.get("versions", [])
                         if v.get("status") == "affected"],
        })
    return affected


def range_start(text):
    """Key a range starts at, None for from the first version
    0, unspecified and product names all mean from the first version
    """
    key = version_key(text)
    return key if major_version(key) is not None else None


def entry_ranges(entry):
    """Affected ranges in one versions entry of a CVE record, as
    {"from", "before"} version keys, where None is an open end
    None if the entry can't be read
    """
    if entry.get("versionType") == "git":  # commit hashes
        return None
    if "lessThan" in entry:
        end = entry["lessThan"]
    elif "lessThanOrEqual" in entry:
        end = entry["lessThanOrEqual"]
    else:
        # one version on its own
        key = version_key(entry.get("version"))
        return [{"from": key, "before": up_to(key)}] if key else None

    start = range_start(entry.get("version"))
    if "*" in str(end):  # no upper end, e.g. log4j-core*
        before = None
    else:
        before = version_key(end)
        if before is None:
            return None
        if "lessThan" not in entry:
            before = up_to(before)
    if start and before and before <= start:  # e.g. Citrix 14.1 before 8.50
        return None

    # changes turn it off and on inside the range, as in Log4j
    changes = []
    for change in entry.get("changes", []):
        at = version_key(change.get("at"))
        if at is None:
            return None
        changes.append((at, change.get("status") == "affected"))
    ranges, affected = [], True
    for at, now_affected in sorted(changes):
        if affected and not now_affected:
            ranges.append({"from": start, "before": at})
        elif now_affected and not affected:
            start = at
        affected = now_affected
    if affected:
        ranges.append({"from": start, "before": before})
    return ranges


def named_products(record, product):
    """The CNA's affected products named like the KEV product, e.g.
    Apache Log4j2 for Log4j2, or all of them if none are
    """
    items = record["containers"]["cna"].get("affected", [])
    name = str(product or "").lower()
    named = [item for item in items
             if name and name in str(item.get("product") or "").lower()]
    return named or items


def find_version_check(record, product):
    """Affected version ranges for the exposure report, None if there are
    none. complete is False when some entries can't be read, so a version
    outside the ranges may still be affected
    """
    ranges, complete = [], True
    for item in named_products(record, product):
        entries = [entry for entry in item.get("versions", [])
                   if entry.get("status") == "affected"]
        if not entries:
            complete = False
        for entry in entries:
            found = entry_ranges(entry)
            if found is None:
                complete = False
            else:
                ranges.extend(found)
    if not ranges:
        return None
    # the first numbers the record uses, e.g. [2] for Log4j
    majors = {major_version(key) for found in ranges
              for key in (found["from"], found["before"])}
    return {"ranges": ranges, "complete": complete,
            "majors": sorted(majors - {None})}


def find_references(record):
    """Reference links, each with an _id."""
    references = []
    for ref in record["containers"]["cna"].get("references", []):
        references.append({
            "_id": ObjectId(),
            "url": ref["url"],
            "tags": ref.get("tags", []),
        })
    return references


def empty_detail():
    """CVE details for a vulnerability with no usable record"""
    return {"cvss": None, "affected": [], "references": [],
            "date_published": None, "version_check": None}


def add_cve_detail(document):
    """Add CVSS, affected, references, date_published and version_check
    from the saved CVE record. With no saved record the keys are left out,
    so an import keeps the details the database already has instead of
    emptying them
    """
    record = load_cve(document["cve_id"])
    if record is None:
        return
    try:
        published = record["cveMetadata"].get("datePublished")
        detail = {
            "cvss": find_cvss(record),
            "affected": find_affected(record),
            "references": find_references(record),
            "date_published": date_parser(published),
            "version_check": find_version_check(record, document["product"]),
        }
    except (KeyError, TypeError, AttributeError) as e:
        warn(f"Unexpected layout in {document['cve_id']}.json ({e!r}), "
             "leaving its details empty")
        detail = empty_detail()
    document.update(detail)


def load_epss():
    """EPSS scores saved by fetch_epss.py, by CVE ID
    None if there is no file, so the scores in the database are kept
    """
    if not os.path.exists(EPSS_FILE):
        return None
    try:
        with open(EPSS_FILE, encoding="utf-8") as f:
            scores = json.load(f)
    except (OSError, ValueError) as e:
        warn(f"Could not read {EPSS_FILE}: {e}")
        return None
    if not isinstance(scores, dict):
        warn(f"{EPSS_FILE} does not hold scores by CVE ID, ignoring it")
        return None
    return scores


def find_epss(cve_id, scores):
    """score (0 to 1), percentile and date for one CVE, None if FIRST has
    no score for it
    """
    found = scores.get(cve_id)
    try:
        epss = {"score": float(found["score"]),
                "percentile": float(found["percentile"]),
                "date": date_parser(found.get("date"))}
    except (TypeError, KeyError, ValueError):
        return None
    return epss if 0 <= epss["score"] <= 1 else None


def get_cve_id(entry):
    """The entry's CVE ID, ValueError if it has no valid one."""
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


def build_document(entry, epss=None):
    """KEV entry -> MongoDB document. ValueError if it can't be used.
    epss is from load_epss(), with None the epss key is left out
    """
    cve_id = get_cve_id(entry)
    # a list in CISAs feed a "CWE-1, CWE-2" string in some copies
    cwes = entry.get("cwes")

    document = {
        "cve_id": cve_id,
        "vendor": entry.get("vendorProject"),
        "product": entry.get("product"),
        "name": entry.get("vulnerabilityName"),
        "description": entry.get("shortDescription"),
        "required_action": entry.get("requiredAction"),
        "date_added": date_parser(entry.get("dateAdded")),
        "due_date": date_parser(entry.get("dueDate")),
        "ransomware_use": entry.get("knownRansomwareCampaignUse") == "Known",
        "forensic_triage": entry.get("forensicTriage") == "Yes",
        "cwes": cwes if isinstance(cwes, list) else split_text(cwes, ","),
        # KEV separates links with " ; "
        "sources": split_text(entry.get("notes"), ";"),
        "notes": [],  # only used when the CVE is first inserted
    }
    add_cve_detail(document)
    if epss is not None:
        document["epss"] = find_epss(cve_id, epss)
    return document


def build_documents(entries, epss=None):
    """Build all documents, skipping bad entries and duplicates."""
    documents = []
    seen = set()
    skipped = 0

    for position, entry in enumerate(entries, start=1):
        try:
            document = build_document(entry, epss)
        except ValueError as e:
            warn(f"Skipping entry #{position}: {e}")
            skipped += 1
            continue

        if document["cve_id"] in seen:
            warn(f"Skipping duplicate {document['cve_id']} "
                 f"(entry #{position})")
            skipped += 1
            continue

        seen.add(document["cve_id"])
        documents.append(document)

    return documents, skipped


def without_ids(items):
    """Items without their _id, for comparing lists of affected products or
    references
    """
    return [{key: value for key, value in item.items() if key != "_id"}
            for item in items]


def has_real_notes(document):
    """Notes from real users, dummy users from generate_users.py don't count"""
    return any(not DUMMY_USERNAME.fullmatch(str(note.get("username") or ""))
               for note in document.get("notes") or [])


def plan_writes(documents, existing, previous_ids):
    """
    Work out the bulk writes: insert new, update changed, delete removed
    Only CVEs from the last import (previous_ids) can be deleted, so ones
    an admin added through the API are kept, and so are ones with notes
    from real users
    Returns (writes, added, updated, removed, kept)
    """
    writes, added, updated, kept = [], 0, 0, []
    for document in documents:
        old = existing.get(document["cve_id"])
        if old is None:
            # a new CVE with no saved record or score starts with empty details
            writes.append(InsertOne({**empty_detail(), "epss": None,
                                     **document}))
            added += 1
            continue
        for field in ("affected", "references"):
            if field in document and (without_ids(old.get(field, []))
                                      == without_ids(document[field])):
                # unchanged keep the same _ids
                document[field] = old.get(field, document[field])
        changes = {key: value for key, value in document.items()
                   if key not in USER_FIELDS
                   and (key not in old or old[key] != value)}
        if changes:
            writes.append(UpdateOne({"cve_id": document["cve_id"]},
                                    {"$set": changes}))
            updated += 1

    current = {document["cve_id"] for document in documents}
    removed = []
    for cve_id, old in existing.items():
        if cve_id in current or cve_id not in previous_ids:
            continue
        if has_real_notes(old):
            warn(f"{cve_id} left the KEV catalogue but has notes, keeping it")
            kept.append(cve_id)
        else:
            removed.append(cve_id)
    if removed:
        writes.append(DeleteMany({"cve_id": {"$in": removed}}))
    return writes, added, updated, len(removed), kept


def save_documents(db, documents):
    """Merge the documents in without touching notes. Safe to re-run.

    Returns (added, updated, removed, kept).
    """
    collection = db[COLLECTION]
    create_indexes(db)  # before any writes
    try:
        existing = {old["cve_id"]: old
                    for old in collection.find({}, {"_id": 0})}
        info = db[IMPORTS_COLLECTION].find_one({"_id": "kev"}) or {}
        # empty before the first import
        previous_ids = set(info.get("cve_ids", []))
        writes, added, updated, removed, kept = plan_writes(
            documents, existing, previous_ids)
        if writes:
            collection.bulk_write(writes, ordered=False)
    except BulkWriteError as e:
        errors = e.details.get("writeErrors") or [{}]
        raise ImportFailed("Some changes failed, run the import again to "
                           f"finish: {errors[0].get('errmsg', e)}") from e
    except PyMongoError as e:
        raise ImportFailed(f"Database error: {e}") from e
    return added, updated, removed, kept


def save_import_info(db, version, entries, documents, kept):
    """Save the version, fingerprint and CVE IDs of the KEV data in the
    database
    update_kev.py uses the fingerprint, the next import uses the IDs.
    Kept CVEs stay on the list, so a later import can still remove them
    once their notes are gone
    """
    try:
        db[IMPORTS_COLLECTION].replace_one({"_id": "kev"}, {
            "version": version,
            "fingerprint": kev_fingerprint(entries),
            "count": len(documents),
            "cve_ids": [document["cve_id"] for document in documents] + kept,
            "imported_at": datetime.now(timezone.utc),
        }, upsert=True)
    except PyMongoError as e:
        warn(f"Could not record which KEV version was loaded ({e}), "
             "update_kev.py will load it again")


def main():
    # check the file before touching the database
    version, entries = load_kev_file(KEV_FILE)
    print(f"Loading KEV data version {version} into database")

    epss = load_epss()
    documents, skipped = build_documents(entries, epss)
    if not documents:
        raise ImportFailed("No usable vulnerabilities in the file, "
                           "database left unchanged")

    with open_database() as db:
        added, updated, removed, kept = save_documents(db, documents)
        save_import_info(db, version, entries, documents, kept)

    print(f"Saved {len(documents)} vulnerabilities ({added} added, "
          f"{updated} updated, {removed} removed"
          + (f", {skipped} skipped" if skipped else "") + ")")
    scored = sum(1 for document in documents if document.get("cvss"))
    print(f"{scored} of them have a CVSS score")
    no_record = sum(1 for document in documents if "cvss" not in document)
    if no_record:
        warn(f"{no_record} have no saved CVE record in data/cve, so the "
             "details already in the database were kept")
    if not scored:
        warn("No CVSS scores found, run fetch_cve.py first to download "
             "the CVE records")
    if epss is None:
        warn("No EPSS scores in data/epss.json, so the ones already in the "
             "database were kept. Run fetch_epss.py to download them")
    else:
        rated = sum(1 for document in documents if document["epss"])
        print(f"{rated} of them have an EPSS score")


if __name__ == "__main__":
    run_script(main, "Cancelled")
