"""Load CISA KEV Catalogue data into knight database"""
import json
import os
import re
import sys
from datetime import datetime
from bson import ObjectId
from pymongo.errors import BulkWriteError, PyMongoError

# Find the data files
DATA_DIR = os.path.dirname(os.path.abspath(__file__))
KEV_FILE = os.path.join(DATA_DIR, "known_exploited_vulnerabilities.json")
CVE_DIR = os.path.join(DATA_DIR, "cve")  # filled by fetch_cve.py
COLLECTION = "vulnerabilities"
TEMP_COLLECTION = "vulnerabilities_import"  # filled first then swapped in
CVE_PATTERN = re.compile(r"CVE-(\d{4})-(\d{4,})")  # year and number, as in CVE-2021-44228

sys.path.insert(0, os.path.dirname(DATA_DIR))  # the knight folder, so config.py can be imported
from config import SettingsError, connect_database  # noqa: E402

class ImportFailed(Exception):
    """
    Raised when a data script cannot continue
    """

def warn(message):
    print(f"WARNING: {message}", file=sys.stderr)

def get_database():
    """
    Connect to MongoDB with the .env settings and check that it is running
    """
    client, db = connect_database()
    try:
        client.admin.command("ping")  # MongoClient connects lazily so check it now
    except PyMongoError as e:
        client.close()
        reason = str(e).split(" (configured timeouts")[0]  # drop pymongo's long list of server details
        raise ImportFailed(f"Could not connect to MongoDB, is it running and is DATABASE_URL right? {reason}") from e
    return client, db

def load_kev_file(path):
    """
    Read the KEV JSON file and return (catalogVersion, vulnerabilities)
    """
    try:
        with open(path, encoding="utf-8") as f:
            kev = json.load(f)
    except FileNotFoundError:
        raise ImportFailed(f"Data file not found: {path}") from None
    except json.JSONDecodeError as e:
        raise ImportFailed(f"{path} is not valid JSON (line {e.lineno}, column {e.colno}): {e.msg}") from e
    except (OSError, UnicodeDecodeError) as e:
        raise ImportFailed(f"Could not read {path}: {e}") from e

    if isinstance(kev, list):
        return "unknown", kev
    if isinstance(kev, dict) and isinstance(kev.get("vulnerabilities"), list):
        return kev.get("catalogVersion", "unknown"), kev["vulnerabilities"]
    raise ImportFailed(f"{path} has no list of vulnerabilities, is it the KEV catalogue?")

def date_parser(text):
    """
    Convert '2023-01-01' to real date
    Empty or unreadable text gives None
    """
    if not text:
        return None
    try:
        return datetime.strptime(str(text)[:10], "%Y-%m-%d")
    except ValueError:
        warn(f"Unreadable date {text!r}, storing it as empty")
        return None

def split_text(text, separator):
    """
    Split text into a list of non-empty parts
    'link ; ; link' with ";" gives ['link', 'link']
    Empty text gives an empty list
    """
    if not text or not isinstance(text, str):
        return []
    parts = [part.strip(' ",') for part in text.split(separator)]
    return [part for part in parts if part]

def load_cve(cve_id):
    """
    Read the saved CVE record for one CVE ID
    Gives None if fetch_cve.py did not save one, or it can't be read
    """
    path = os.path.join(CVE_DIR, f"{cve_id}.json")
    if not os.path.exists(path):
        return None
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError) as e:  # ValueError covers bad JSON and bad encoding
        warn(f"Could not read {path}: {e}")
        return None

def cvss_from(metrics):
    """
    Find a CVSS version 3 score in a list of metrics
    Gives None if there isn't one
    """
    for metric in metrics:
        score = metric.get("cvssV3_1") or metric.get("cvssV3_0")
        if score:
            return {
                "base_score": score["baseScore"],
                "severity": score["baseSeverity"],
                "vector": score["vectorString"],
            }
    return None

def find_cvss(record):
    """
    Use CISA's own score if it has one, otherwise the CNA's score
    """
    for adp in record["containers"].get("adp", []):
        if adp["providerMetadata"].get("shortName") == "CISA-ADP":
            cvss = cvss_from(adp.get("metrics", []))
            if cvss:
                return cvss
    return cvss_from(record["containers"]["cna"].get("metrics", []))

def version_text(version):
    """
    Turn one version range into readable text
    {"version": "2.0", "lessThan": "2.15"} gives "2.0 to before 2.15"
    """
    if "lessThan" in version:
        return f"{version['version']} to before {version['lessThan']}"
    if "lessThanOrEqual" in version:
        return f"{version['version']} to {version['lessThanOrEqual']}"
    return version["version"]

def find_affected(record):
    """
    List the affected products, each with its own _id
    """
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

def find_references(record):
    """
    List the reference links, each with its own _id
    """
    references = []
    for ref in record["containers"]["cna"].get("references", []):
        references.append({
            "_id": ObjectId(),
            "url": ref["url"],
            "tags": ref.get("tags", []),
        })
    return references

def add_cve_detail(document):
    """
    Add the score, affected products, references and publish date
    A missing or unexpected CVE record leaves them empty
    """
    detail = {"cvss": None, "affected": [], "references": [], "date_published": None}
    record = load_cve(document["cve_id"])
    if record is not None:
        try:
            detail = {
                "cvss": find_cvss(record),
                "affected": find_affected(record),
                "references": find_references(record),
                "date_published": date_parser(record["cveMetadata"].get("datePublished")),
            }
        except (KeyError, TypeError, AttributeError) as e:
            warn(f"Unexpected layout in {document['cve_id']}.json ({e!r}), leaving its details empty")
    document.update(detail)

def get_cve_id(entry):
    """
    Give the entry's CVE ID, such as CVE-2021-44228
    Raises ValueError if the entry has no usable one
    """
    if not isinstance(entry, dict):
        raise ValueError("entry is not a JSON object")
    cve_id = entry.get("cveID")
    if not isinstance(cve_id, str) or not CVE_PATTERN.fullmatch(cve_id):
        raise ValueError(f"entry has no valid cveID ({cve_id!r})")
    return cve_id

def build_document(entry):
    """
    Build a document to insert into the database
    Raises ValueError if the entry can't be used
    """
    cve_id = get_cve_id(entry)
    cwes = entry.get("cwes")  # a list in the CISA feed, a "CWE-1, CWE-2" string in some copies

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
        "sources": split_text(entry.get("notes"), ";"),  # KEV separates links with " ; "
        "notes": [], # User comments
    }
    add_cve_detail(document)
    return document


def build_documents(entries):
    """
    Build documents for every usable entry
    Bad entries and duplicate CVE IDs are skipped with a warning
    """
    documents = []
    seen = set()
    skipped = 0

    for position, entry in enumerate(entries, start=1):
        try:
            document = build_document(entry)
        except ValueError as e:
            warn(f"Skipping entry #{position}: {e}")
            skipped += 1
            continue

        if document["cve_id"] in seen:
            warn(f"Skipping duplicate {document['cve_id']} (entry #{position})")
            skipped += 1
            continue

        seen.add(document["cve_id"])
        documents.append(document)

    return documents, skipped

def drop_quietly(collection):
    try:
        collection.drop()
    except PyMongoError as e:
        warn(f"Could not clean up {collection.name}: {e}")

def save_documents(db, documents):
    """
    Load into a temporary collection, then swap it in place of the real one,
    so a failed run never leaves the database empty or half filled
    """
    temp = db[TEMP_COLLECTION]
    try:
        temp.drop()  # leftovers from an earlier failed run
        result = temp.insert_many(documents)

        temp.create_index("cve_id", unique=True)
        temp.create_index([("name", "text"), ("description", "text")])
        temp.create_index([("vendor", 1), ("product", 1)])
        temp.create_index([("date_added", -1)])
        temp.create_index([("cvss.base_score", -1)])

        temp.rename(COLLECTION, dropTarget=True)  # replaces old data, so re-running gives no duplicates
    except BulkWriteError as e:
        drop_quietly(temp)
        errors = e.details.get("writeErrors") or [{}]
        raise ImportFailed(f"Insert failed: {errors[0].get('errmsg', e)}") from e
    except PyMongoError as e:
        drop_quietly(temp)
        raise ImportFailed(f"Database error: {e}") from e

    return len(result.inserted_ids)

def main():
    # Read and check the file before touching the database
    version, entries = load_kev_file(KEV_FILE)
    print(f"Loading KEV data version {version} into database")

    documents, skipped = build_documents(entries)
    if not documents:
        raise ImportFailed("No usable vulnerabilities in the file, database left unchanged")

    client, db = get_database()
    try:
        saved = save_documents(db, documents)
    finally:
        client.close()

    print(f"Saved {saved} vulnerabilities" + (f" ({skipped} skipped)" if skipped else ""))
    scored = sum(1 for document in documents if document["cvss"])
    print(f"{scored} of them have a CVSS score")
    if not scored:
        warn("No CVSS scores found, run fetch_cve.py first to download the CVE records")

if __name__ == "__main__":
    try:
        main()
    except (ImportFailed, SettingsError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("Cancelled", file=sys.stderr)
        sys.exit(130)
