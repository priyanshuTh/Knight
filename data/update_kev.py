"""Download the latest KEV catalogue and import it if it has changed"""
import os
import sys
import requests
from pymongo.errors import PyMongoError
# To import config.py and import_data.py
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import get_setting  # noqa: E402
import fetch_cve  # noqa: E402
import import_data  # noqa: E402
from import_data import (COLLECTION, IMPORTS_COLLECTION,  # noqa: E402
                         KEV_FILE, ImportFailed, get_cve_id, get_database,
                         kev_entries, kev_fingerprint, run_script, warn,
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


def cve_ids(entries):
    """Valid CVE IDs in the entries"""
    ids = set()
    for entry in entries:
        try:
            ids.add(get_cve_id(entry))
        except ValueError:
            pass  # import_data.py warns about these
    return ids


def database_state():
    """(fingerprint, CVE IDs) of the data in the database
    fingerprint is None if the database is empty or has no import record
    """
    client, db = get_database()
    try:
        held_ids = set(db[COLLECTION].distinct("cve_id"))
        info = (db[IMPORTS_COLLECTION].find_one({"_id": "kev"})
                if held_ids else None)
    except PyMongoError as e:
        raise ImportFailed(f"Database error: {e}") from e
    finally:
        client.close()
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

    new_ids = sorted(cve_ids(entries) - held_ids)
    print(f"New KEV data: version {version}, {len(entries)} "
          f"vulnerabilities, {len(new_ids)} not in the database yet")
    if held_ids and new_ids:
        print("New:", ", ".join(new_ids))

    write_file_safely(KEV_FILE, content)  # the old file stays if this fails
    try:
        fetch_cve.main()  # only fetches records not saved yet
    except ImportFailed as e:
        warn(f"{e}. Loading the database anyway, run fetch_cve.py and "
             "import_data.py later to add the missing details")
    import_data.main()
    return True


if __name__ == "__main__":
    run_script(update_kev, "Cancelled, run again to finish the update")
