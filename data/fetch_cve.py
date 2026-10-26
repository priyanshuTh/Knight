"""Download the CVE record for every vulnerability in the KEV file"""
import os
import sys
import time
import requests
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # the knight folder, so config.py can be imported
from config import SettingsError, get_setting  # noqa: E402
from import_data import CVE_DIR, CVE_PATTERN, KEV_FILE, ImportFailed, get_cve_id, load_kev_file, warn  # noqa: E402

MAX_FAILURES_IN_A_ROW = 5  # stop early when the network is down, instead of failing on every record

session = requests.Session()  # reuses one connection for every download


def record_url(base_url, cve_id):
    """CVE-2021-44228 is saved at .../cves/2021/44xxx/CVE-2021-44228.json"""
    year, number = CVE_PATTERN.fullmatch(cve_id).groups()
    return f"{base_url}/{year}/{int(number) // 1000}xxx/{cve_id}.json"


def download_record(url, path):
    """
    Download one CVE record and save it to path
    Gives False if the CVE list has no record for it
    Raises requests.RequestException if the download failed
    """
    response = session.get(url, timeout=30)
    if response.status_code == 404:
        return False
    response.raise_for_status()  # other errors, such as 429 too many requests or 500
    response.json()  # check it is JSON before saving it
    part_path = path + ".part"
    try:
        with open(part_path, "w", encoding="utf-8") as f:
            f.write(response.text)
        os.replace(part_path, path)  # so a cut-off download never looks like a saved record
    except OSError as e:
        raise ImportFailed(f"Could not save {path}: {e}") from e
    return True


def main():
    base_url = get_setting("CVE_BASE_URL").rstrip("/")
    version, entries = load_kev_file(KEV_FILE)
    print(f"Downloading CVE records for KEV data version {version}")
    try:
        os.makedirs(CVE_DIR, exist_ok=True)
    except OSError as e:
        raise ImportFailed(f"Could not create {CVE_DIR}: {e}") from e

    downloaded, not_found, failed = 0, [], []
    failures_in_a_row = 0
    for position, entry in enumerate(entries, start=1):
        try:
            cve_id = get_cve_id(entry)
        except ValueError as e:
            warn(f"Skipping entry #{position}: {e}")
            continue
        path = os.path.join(CVE_DIR, f"{cve_id}.json")
        if os.path.exists(path):
            continue  # saved on an earlier run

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
                raise ImportFailed(f"{MAX_FAILURES_IN_A_ROW} downloads failed in a row, check your internet "
                                   "connection and CVE_BASE_URL. Records saved so far are kept") from e
        time.sleep(0.1)  # a short pause to be polite to the server

    print(f"Downloaded {downloaded} new records")
    saved = sum(1 for name in os.listdir(CVE_DIR) if name.endswith(".json"))
    print(f"The cve folder now holds {saved} records")
    if not_found:
        print("Not in the CVE list:", ", ".join(not_found))
    if failed:
        raise ImportFailed(f"{len(failed)} downloads failed, run again to retry them: {', '.join(failed)}")


if __name__ == "__main__":
    try:
        main()
    except (ImportFailed, SettingsError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("Cancelled, records saved so far are kept, run again to continue", file=sys.stderr)
        sys.exit(130)
