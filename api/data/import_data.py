"""
Import the KEV catalogue, CVE details and EPSS scores into MongoDB
The documents are built in documents.py, this merges them
"""
from datetime import datetime, timezone
from pymongo import DeleteMany, InsertOne, UpdateOne
from pymongo.errors import BulkWriteError, DuplicateKeyError, PyMongoError

# common first, it puts the knight folder on the path for validation.py
from common import (COLLECTION, IMPORTS_COLLECTION, KEV_FILE, ImportFailed,
                    create_indexes, kev_fingerprint, load_kev_file,
                    open_database, run_script, warn)
from alerts import create_alerts, email_alerts, remove_alerts
from cpe import COLON, simple
from cve_records import empty_detail
from documents import build_documents, load_epss
from mail import MailFailed
# accounts made by generate_users.py, their notes do not keep an old CVE
from validation import DUMMY_USERNAME

# added by users through the API, an import never touches them
USER_FIELDS = ("notes",)


def without_ids(items):
    """Items without their _id, for comparing lists of affected products or
    references
    """
    return [{key: value for key, value in item.items() if key != "_id"}
            for item in items]


def has_real_notes(document):
    """Notes from real users, dummy users from generate_users.py do not count"""
    return any(not DUMMY_USERNAME.fullmatch(str(note.get("username") or ""))
               for note in document.get("notes") or [])


def plan_writes(documents, existing, previous_ids):
    """
    Work out the bulk writes: insert new, update changed, delete removed
    Only CVEs from the last import (previous_ids) can be deleted, so ones
    an admin added through the API are kept, and so are ones with notes
    from real users
    Returns (writes, added, updated, removed, kept): added are the new
    documents, removed and kept are CVE IDs
    """
    writes, added, updated, kept, edits = [], [], 0, [], []
    for document in documents:
        old = existing.get(document["cve_id"])
        if old is None:
            # a new CVE with no saved record or score starts with empty details
            writes.append(InsertOne({**empty_detail(), "epss": None,
                                     **document}))
            added.append(document)
            continue
        for field in ("affected", "references"):
            if field in document and (without_ids(old.get(field, []))
                                      == without_ids(document[field])):
                # unchanged keep the same _ids
                document[field] = old.get(field, document[field])
        changes = {key: value for key, value in document.items()
                   if key not in USER_FIELDS
                   and (key not in old or old[key] != value)}
        # an admin changed these through the API, so their values stay
        for key in old.get("edited_fields") or []:
            if key in changes:
                del changes[key]
                edits.append(f"{document['cve_id']} {key}")
        if changes:
            writes.append(UpdateOne({"cve_id": document["cve_id"]},
                                    {"$set": changes}))
            updated += 1
    if edits:
        print("Kept what an admin edited instead of CISA's value: "
              + ", ".join(edits))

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
    return writes, added, updated, removed, kept


def save_documents(db, documents):
    """Merge the documents in without touching notes, Safe to re-run
    Returns (added, updated, removed, kept)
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


def learn_cpe_names(db):
    """Save each CPE name that is CISA's vendor and product written another
    way, such as fortinet:fortios for Fortinet FortiOS, to suggest names.
    A record can also list other products with the same flaw, so a name only
    counts when both agree. Links an admin added are kept
    Returns how many links there are
    """
    cpe_names = db.cpe_names
    try:
        cpe_names.delete_many({"source": "records"})  # learn them afresh
        named = db[COLLECTION].find({"cpes.0": {"$exists": True}},
                                    {"vendor": 1, "product": 1, "cpes": 1})
        for found in named:
            for name in found["cpes"]:
                vendor, product = COLON.split(name, maxsplit=1)
                if (simple(vendor) != simple(found["vendor"])
                        or simple(product) != simple(found["product"])):
                    continue
                try:
                    cpe_names.insert_one({"cpe": name,
                                          "vendor": found["vendor"],
                                          "product": found["product"],
                                          "source": "records"})
                except DuplicateKeyError:
                    pass  # saved already, by an admin or from another record
        return cpe_names.count_documents({})
    except PyMongoError as e:
        raise ImportFailed(f"Could not learn the CPE names: {e}") from e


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
        # the first import fills an empty database, so it alerts nobody
        first_import = db[IMPORTS_COLLECTION].find_one({"_id": "kev"}) is None
        added, updated, removed, kept = save_documents(db, documents)
        save_import_info(db, version, entries, documents, kept)
        linked = learn_cpe_names(db)
        alerted, unaffected = ((0, 0) if first_import
                               else create_alerts(db, added))
        remove_alerts(db, removed)
        try:
            emailed = email_alerts(db)  # also any a failed run left behind
        except MailFailed as e:
            warn(f"{e}. The alerts are in the API, and the next import "
                 "tries the emails that were not sent")
            emailed = len(e.sent)

    print(f"Saved {len(documents)} vulnerabilities ({len(added)} added, "
          f"{updated} updated, {len(removed)} removed"
          + (f", {skipped} skipped" if skipped else "") + ")")
    if alerted:
        print(f"Made {alerted} alert{'s' if alerted > 1 else ''} for users "
              "who run the software of a new vulnerability")
        if emailed is None:
            print("SMTP_HOST is not set, so the alerts were not emailed")
    if unaffected:
        print(f"Made no alert for {unaffected} asset"
              f"{'s' if unaffected > 1 else ''} whose version the CVE record "
              "shows is not affected")
    if emailed:
        print(f"Emailed {emailed} user{'s' if emailed > 1 else ''} "
              "their new alerts")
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
    print(f"Knight knows CISA's name for {linked} CPE names")


if __name__ == "__main__":
    run_script(main, "Cancelled")
