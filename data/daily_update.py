"""
The job to run once a day: load CISA new catalogue if there is one,
otherwise just refresh the EPSS scores. Either way the import makes
alerts for new vulnerabilities, README Section 5.3 shows how to schedule it
"""
import fetch_epss
import update_kev
from common import run_script


def main():
    # a new catalogue fetches the EPSS scores as part of its import
    if not update_kev.update_kev():
        fetch_epss.fetch_and_import()


if __name__ == "__main__":
    run_script(main, "Cancelled, run again to finish the update")
