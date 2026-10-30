"""Turn each KEV entry into a MongoDB document, with the details from its
CVE record and its EPSS score
"""
import json
import os

from common import EPSS_FILE, date_parser, get_cve_id, warn
from cve_records import add_cve_detail


def split_text(text, separator):
    """Split and drop empty parts: 'a ; ; b' -> ['a', 'b']."""
    if not text or not isinstance(text, str):
        return []
    parts = [part.strip(' ",') for part in text.split(separator)]
    return [part for part in parts if part]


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
