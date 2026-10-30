"""Download the EPSS score of each KEV entry from FIRST
EPSS changes every day, so run this again to refresh the priorities
"""
import json
import os
import sys
import time
import requests
# To import config.py and import_data.py
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import get_setting  # noqa: E402
import import_data  # noqa: E402
from import_data import (EPSS_FILE, KEV_FILE, ImportFailed,  # noqa: E402
                         cve_ids, load_kev_file, run_script,
                         write_file_safely)

# EPSS_URL in .env is used when it is set,
# otherwise this one
EPSS_URL = "https://api.first.org/data/v1/epss"
BATCH = 100  # CVE IDs per request, the API sends up to 100 rows

session = requests.Session()  # reuse one connection


def download_batch(url, batch):
    """{cve_id: {score, percentile, date}} for one batch of CVE IDs"""
    try:
        response = session.get(url, params={"cve": ",".join(batch)},
                               timeout=60)
        response.raise_for_status()
        rows = response.json()["data"]
        return {row["cve"]: {"score": float(row["epss"]),
                             "percentile": float(row["percentile"]),
                             "date": row["date"]}
                for row in rows}
    except (requests.RequestException, KeyError, TypeError, ValueError) as e:
        raise ImportFailed(f"Could not download EPSS scores from {url}: {e}. "
                           "The scores saved before are kept") from e


def main():
    url = get_setting("EPSS_URL", EPSS_URL)
    version, entries = load_kev_file(KEV_FILE)
    ids = cve_ids(entries)
    print(f"Downloading EPSS scores for KEV data version {version}")
    scores = {}
    for start in range(0, len(ids), BATCH):
        scores.update(download_batch(url, ids[start:start + BATCH]))
        time.sleep(0.1)  # do not hammer the server
    # saved only once every batch has arrived
    text = json.dumps(scores, indent=1, sort_keys=True) + "\n"
    write_file_safely(EPSS_FILE, text.encode("utf-8"))
    dates = sorted({score["date"] for score in scores.values()})
    print(f"Saved {len(scores)} EPSS scores"
          + (f", dated {dates[-1]}" if dates else ""))
    if len(scores) < len(ids):
        print(f"{len(ids) - len(scores)} have no EPSS score yet")


def fetch_and_import():
    """Download the scores, then load everything into MongoDB"""
    main()
    import_data.main()


if __name__ == "__main__":
    run_script(fetch_and_import, "Cancelled, the scores saved before are kept")
