"""
Recreate the indexes after a mongoimport
mongoexport does not keep indexes, so run this once after importing:
python data/create_indexes.py
import_data.py and seed_users.py create the same ones
"""
from import_data import create_indexes, get_database, run_script


def main():
    client, db = get_database()
    try:
        create_indexes(db)
    finally:
        client.close()
    print("Created the indexes for vulnerabilities, users and blacklist")


if __name__ == "__main__":
    run_script(main, "Cancelled")
