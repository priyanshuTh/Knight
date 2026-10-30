"""Download the CVE record for each KEV entry"""
import os
import sys
import time
import requests
# To import config.py and import_data.py
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import get_setting  # noqa: E402
import fetch_epss  # noqa: E402
import import_data  # noqa: E402
from import_data import (CVE_DIR, CVE_PATTERN, KEV_FILE,  # noqa: E402
                         ImportFailed, cve_ids, load_kev_file, run_script,
                         warn, write_file_safely)

MAX_FAILURES_IN_A_ROW = 5  # stop early when the network is down
# CVE_URL in .env is used when it is set,
# otherwise this one
CVE_URL = ("https://raw.githubusercontent.com/CVEProject/cvelistV5/"
           "main/cves")

session = requests.Session()  # reuse one connection


class DownloadsFailed(ImportFailed):
    """Some records could not be downloaded, the others are saved"""


def record_url(base_url, cve_id):
    """CVE-2021-44228 is saved at .../cves/2021/44xxx/CVE-2021-44228.json"""
    year, number = CVE_PATTERN.fullmatch(cve_id).groups()
    return f"{base_url}/{year}/{int(number) // 1000}xxx/{cve_id}.json"


def download_record(url, path):
    """Download and save one record. False on 404, raises on other errors"""
    response = session.get(url, timeout=30)
    if response.status_code == 404:
        return False
    # Other errors such as 429 too many requests or 500
    response.raise_for_status()
    response.json()  # checks is it JSON or not before saving it
    # .part file first, so a cut-off download is not kept
    write_file_safely(path, response.content)
    return True


def saved_records():
    """File names of the saved CVE records"""
    try:
        return [name for name in os.listdir(CVE_DIR) if name.endswith(".json")]
    except OSError as e:
        raise ImportFailed(f"Could not read {CVE_DIR}: {e}") from e


def remove_old_records(current_ids):
    """Delete saved records for CVEs no longer in the catalogue"""
    removed = 0
    for name in saved_records():
        if name[:-len(".json")] in current_ids:
            continue
        try:
            os.remove(os.path.join(CVE_DIR, name))
            removed += 1
        except OSError as e:
            warn(f"Could not delete {name}: {e}")
    return removed


def main():
    base_url = get_setting("CVE_URL", CVE_URL).rstrip("/")
    version, entries = load_kev_file(KEV_FILE)
    print(f"Downloading CVE records for KEV data version {version}")
    try:
        os.makedirs(CVE_DIR, exist_ok=True)
    except OSError as e:
        raise ImportFailed(f"Could not create {CVE_DIR}: {e}") from e

    downloaded, not_found, failed = 0, [], []
    current = cve_ids(entries)  # import_data.py warns about bad entries
    failures_in_a_row = 0
    for cve_id in current:
        path = os.path.join(CVE_DIR, f"{cve_id}.json")
        if os.path.exists(path):
            continue  # already downloaded

        try:
            if download_record(record_url(base_url, cve_id), path):
                downloaded += 1
                if downloaded % 100 == 0:
                    print(f"{downloaded} downloaded so far...")
            else:
                not_found.append(cve_id)
            failures_in_a_row = 0
        except requests.RequestException as e:
            warn(f"Could not download {cve_id}: {e}")
            failed.append(cve_id)
            failures_in_a_row += 1
            if failures_in_a_row == MAX_FAILURES_IN_A_ROW:
                raise DownloadsFailed(
                    f"{MAX_FAILURES_IN_A_ROW} downloads failed in a row, "
                    "check your internet connection and CVE_URL. "
                    "Records saved so far are kept") from e
        time.sleep(0.1)  # do not hammer the server

    print(f"Downloaded {downloaded} new records")
    # only after the whole catalogue was read, so nothing current is deleted
    removed = remove_old_records(set(current)) if current else 0
    if removed:
        print(f"Deleted {removed} records no longer in the catalogue")
    print(f"The cve folder now holds {len(saved_records())} records")
    if not_found:
        print("Not in the CVE list:", ", ".join(not_found))
    if failed:
        raise DownloadsFailed(f"{len(failed)} downloads failed, run again to "
                              f"retry them: {', '.join(failed)}")


def fetch_and_import():
    """Download the records and EPSS scores, then load everything into
    MongoDB. Failed downloads still import what was saved, other errors
    stop here
    """
    try:
        main()
    except DownloadsFailed as e:
        warn(f"{e}. Loading the database anyway, run fetch_cve.py again "
             "later to add the missing details")
    try:
        fetch_epss.main()
    except ImportFailed as e:
        warn(f"{e}. Loading the database anyway, run fetch_epss.py again "
             "later to refresh them")
    import_data.main()


if __name__ == "__main__":
    run_script(fetch_and_import, "Cancelled, records saved so far are kept, "
                                 "run again to continue")
