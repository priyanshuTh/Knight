"""Download the latest KEV catalogue and import it if it has changed"""
import os
import sys
import requests
# To import config.py and import_data.py
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import get_setting  # noqa: E402
import fetch_cve  # noqa: E402
from import_data import (COLLECTION, IMPORTS_COLLECTION,  # noqa: E402
                         KEV_FILE, ImportFailed, cve_ids, kev_entries,
                         kev_fingerprint, open_database, run_script,
                         write_file_safely)

# default, KEV_URL in .env overrides it (config.py loads .env)
KEV_URL = ("https://raw.githubusercontent.com/cisagov/kev-data/develop/"
           "known_exploited_vulnerabilities.json")


def download_kev(url):
    """Download the catalogue, return (bytes, version, entries)"""
    try:
        response = requests.get(url, timeout=60)
        response.raise_for_status()
        kev = response.json()
    except requests.RequestException as e:  # also catches invalid JSON
        raise ImportFailed(f"Could not download the KEV catalogue from "
                           f"{url}: {e}") from e
    version, entries = kev_entries(kev, url)
    if not entries:
        raise ImportFailed(f"The KEV catalogue from {url} is empty, "
                           "keeping the old data")
    return response.content, version, entries


def database_state():
    """(fingerprint, CVE IDs) of the data in the database
    fingerprint is None if the database is empty or has no import record
    """
    with open_database() as db:
        held_ids = set(db[COLLECTION].distinct("cve_id"))
        info = (db[IMPORTS_COLLECTION].find_one({"_id": "kev"})
                if held_ids else None)
    return (info or {}).get("fingerprint"), held_ids


def update_kev():
    """Get the latest KEV and, if there is new, fetch the CVEs and import it
    Returns True if there was new data
    """
    url = get_setting("KEV_URL", KEV_URL)
    content, version, entries = download_kev(url)
    fingerprint, held_ids = database_state()
    if kev_fingerprint(entries) == fingerprint:
        print(f"The database already holds KEV version {version}, "
              "keeping it")
        return False

    new_ids = sorted(set(cve_ids(entries)) - held_ids)
    print(f"New KEV data: version {version}, {len(entries)} "
          f"vulnerabilities, {len(new_ids)} not in the database yet")
    if held_ids and new_ids:
        print("New:", ", ".join(new_ids))

    write_file_safely(KEV_FILE, content)  # the old file stays if this fails
    fetch_cve.fetch_and_import()  # only fetches records not saved yet
    return True


if __name__ == "__main__":
    run_script(update_kev, "Cancelled, run again to finish the update")
