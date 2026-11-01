"""
Read the details Knight uses from a saved CVE record: the CVSS score,
the affected products and version ranges, the CPE names and the
reference links
"""
import json
import os
from bson import ObjectId
from common import CVE_DIR, date_parser, warn
from cpe import cpe_name
from versions import major_version, up_to, version_key

# CVSS v3 first, so the scores already used stay the same, then v4.0,
# which has the same severity bands
CVSS_VERSIONS = [{"cvssV3_1": "3.1", "cvssV3_0": "3.0"}, {"cvssV4_0": "4.0"}]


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
    """
    CISA-ADP score if there is one, otherwise the CNA's, and v3 from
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
    """Version range as text, e.g. '2.0 to before 2.15'"""
    if "lessThan" in version:
        return f"{version['version']} to before {version['lessThan']}"
    if "lessThanOrEqual" in version:
        return f"{version['version']} to {version['lessThanOrEqual']}"
    return version["version"]


def find_affected(record):
    """Affected products, each with an _id"""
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
    None if the entry can not be read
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
    """The CNA affected products named like the KEV product, e.g.
    Apache Log4j2 for Log4j2, or all of them if none are
    """
    items = record["containers"]["cna"].get("affected", [])
    name = str(product or "").lower()
    named = [item for item in items
             if name and name in str(item.get("product") or "").lower()]
    return named or items


def find_version_check(record, product):
    """Affected version ranges for the exposure report, None if there are
    none. complete is False when some entries can not be read, so a version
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


def find_cpes(record):
    """The vendor:product of every CPE name in the record, from the CNA
    and the ADPs such as CISA, sorted and without repeats
    """
    names = set()
    containers = [record["containers"]["cna"]]
    containers += record["containers"].get("adp", [])
    for container in containers:
        for item in container.get("affected", []):
            for cpe in item.get("cpes") or []:
                names.add(cpe_name(cpe))
    return sorted(names - {None})


def find_references(record):
    """Reference links, each with an _id"""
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
            "date_published": None, "version_check": None, "cpes": []}


def add_cve_detail(document):
    """Add CVSS, affected, references, date_published, version_check and
    cpes from the saved CVE record. With no saved record the keys are left out,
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
            "cpes": find_cpes(record),
        }
    except (KeyError, TypeError, AttributeError) as e:
        warn(f"Unexpected layout in {document['cve_id']}.json ({e!r}), "
             "leaving its details empty")
        detail = empty_detail()
    document.update(detail)
