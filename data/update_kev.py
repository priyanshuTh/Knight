"""Download the newest KEV catalogue, and load it into the database if it has changed"""
import os
import sys
import requests
from pymongo.errors import PyMongoError
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # the knight folder, so config.py can be imported
from config import SettingsError, get_setting  # noqa: E402
import fetch_cve  # noqa: E402
import import_data  # noqa: E402
from import_data import (COLLECTION, IMPORTS_COLLECTION, KEV_FILE, ImportFailed, get_cve_id,  # noqa: E402
                         get_database, kev_entries, kev_fingerprint, warn, write_file_safely)


def download_kev(url):
    """
    Download the KEV catalogue
    Gives (the file's bytes, catalogVersion, vulnerabilities)
    """
    try:
        response = requests.get(url, timeout=60)
        response.raise_for_status()
        kev = response.json()
    except requests.RequestException as e:  # also covers a reply that isn't JSON
        raise ImportFailed(f"Could not download the KEV catalogue from {url}: {e}") from e
    version, entries = kev_entries(kev, url)
    if not entries:
        raise ImportFailed(f"The KEV catalogue from {url} is empty, keeping the old data")
    return response.content, version, entries


def cve_ids(entries):
    """
    Give the set of valid CVE IDs in a list of KEV entries
    """
    ids = set()
    for entry in entries:
        try:
            ids.add(get_cve_id(entry))
        except ValueError:
            pass  # import_data.py warns about these
    return ids


def database_state():
    """
    Give (fingerprint, CVE IDs) of the KEV data the database holds
    The fingerprint is None if the database is empty or doesn't know what it holds
    """
    client, db = get_database()
    try:
        held_ids = set(db[COLLECTION].distinct("cve_id"))
        info = db[IMPORTS_COLLECTION].find_one({"_id": "kev"}) if held_ids else None
    except PyMongoError as e:
        raise ImportFailed(f"Database error: {e}") from e
    finally:
        client.close()
    return (info or {}).get("fingerprint"), held_ids


def update_kev():
    """
    Download the newest KEV catalogue. If the database doesn't hold it yet, save it,
    download the CVE records it needs and load it all into the database
    Gives True if there was new data
    """
    url = get_setting("KEV_URL")
    content, version, entries = download_kev(url)
    fingerprint, held_ids = database_state()
    if kev_fingerprint(entries) == fingerprint:
        print(f"The database already holds KEV version {version}, keeping it")
        return False

    new_ids = sorted(cve_ids(entries) - held_ids)
    print(f"New KEV data: version {version}, {len(entries)} vulnerabilities, {len(new_ids)} not in the database yet")
    if held_ids and new_ids:
        print("New:", ", ".join(new_ids))

    write_file_safely(KEV_FILE, content)  # the old file stays if this fails
    try:
        fetch_cve.main()  # only downloads the CVE records that aren't saved yet
    except ImportFailed as e:
        warn(f"{e}. Loading the database anyway, run fetch_cve.py and import_data.py later to add the missing details")
    import_data.main()
    return True


if __name__ == "__main__":
    try:
        update_kev()
    except (ImportFailed, SettingsError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("Cancelled, run again to finish the update", file=sys.stderr)
        sys.exit(130)
