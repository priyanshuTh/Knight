"""
Generate dummy users with random software, fixes and notes
Usage: python data/generate_users.py [how many, default 100]
       python data/generate_users.py remove
Running it again replaces the dummy users from the last run
"""
import random
import sys
from bson import ObjectId
from pymongo import UpdateOne

# common first, it puts the knight folder on the path for validation
from common import ImportFailed, open_database, run_script
from seed_users import asset, days_ago, user
from validation import DUMMY_USERNAME

DEFAULT_COUNT = 100
MOST = 100  # each password hash takes a moment
PASSWORD = "dummy-pass-2026"  # test password for every dummy user
# dummy_user01, dummy_user02, ... (the pattern lives in validation.py)
DUMMY = {"$regex": f"^{DUMMY_USERNAME.pattern}$"}
POPULAR = 50  # picked from the 50 most common products

FIRST_NAMES = ["Aisha", "Ben", "Chloe", "Daniel", "Emeka", "Fatima",
               "George", "Hannah", "Ibrahim", "Jack", "Kiran", "Laura",
               "Mohammed", "Niamh", "Oliver", "Priya", "Rory", "Sophie",
               "Tom", "Zara"]
LAST_NAMES = ["Ahmed", "Brown", "Campbell", "Davies", "Evans", "Gallagher",
              "Hughes", "Kaur", "Kelly", "Khan", "Nowak", "O'Neill",
              "Okafor", "Patel", "Roberts", "Singh", "Smith", "Taylor",
              "Walsh", "Wilson"]
NOTES = ["Patched on all our servers",
         "Waiting for the vendor's fix",
         "Mitigation applied, upgrade booked for next week",
         "Only affects our test environment",
         "Raised a change request to patch this",
         "Blocked at the firewall until we can update",
         "Checked our version, it is affected",
         "Upgraded to the fixed version",
         "Not exposed to the internet, lower priority for us",
         "Read the vendor advisory, rollout starts Monday"]


def read_count(args):
    """How many users to make, 0 means only remove the old ones"""
    if not args:
        return DEFAULT_COUNT
    if args == ["remove"]:
        return 0
    if (len(args) > 1 or not args[0].isdecimal()
            or not 1 <= int(args[0]) <= MOST):
        raise ImportFailed(f"give one number from 1 to {MOST}, or remove")
    return int(args[0])


def remove_dummy_data(db):
    """Delete the dummy users, their notes and alerts, return how many users"""
    db.vulnerabilities.update_many({"notes.username": DUMMY},
                                   {"$pull": {"notes": {"username": DUMMY}}})
    ids = db.users.distinct("_id", {"username": DUMMY})
    # deleting a user through the API 
    for name in ["alerts", "refresh_tokens", "password_resets",
                 "email_changes"]:
        db[name].delete_many({"user_id": {"$in": ids}})
    return db.users.delete_many({"username": DUMMY}).deleted_count


def popular_products(db):
    """Most common (vendor, product) pairs, so users have matches"""
    rows = db.vulnerabilities.aggregate([
        {"$group": {"_id": {"vendor": "$vendor", "product": "$product"},
                    "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": POPULAR},
    ])
    return [(row["_id"]["vendor"], row["_id"]["product"]) for row in rows]


def some_of(items, most):
    """Up to `most` random items from a list"""
    return random.sample(items, min(len(items), random.randint(0, most)))


def random_version():
    """A made-up version number, or None for unknown"""
    if random.random() < 0.25:
        return None
    return f"{random.randint(1, 15)}.{random.randint(0, 9)}"


def dummy_user(db, number, products):
    """One dummy user, and the note writes for the notes they add"""
    username = f"dummy_user{number:02d}"
    # 1 to 4 products, fewer if the catalogue is small
    most = min(4, len(products))
    software = random.sample(products, random.randint(1, most))
    ages = [random.randint(1, 120) for _ in software]  # days since added
    assets = [asset(vendor, product, random_version(), random.randint(1, 3),
                    random.random() < 0.4, age)
              for (vendor, product), age in zip(software, ages)]
    newest = min(ages)  # fixes and notes come after all the software

    # vulnerabilities in their software, for fixes and notes
    affected = db.vulnerabilities.distinct("cve_id", {"$or": [
        {"vendor": vendor, "product": product}
        for vendor, product in software]})
    fixed = [{"cve_id": cve_id,
              "fixed_on": days_ago(random.randint(0, newest))}
             for cve_id in some_of(affected, 3)]
    notes = [UpdateOne({"cve_id": cve_id}, {"$push": {"notes": {
        "_id": ObjectId(),
        "username": username,
        "text": random.choice(NOTES),
        "created_at": days_ago(random.randint(0, newest)),
    }}}) for cve_id in some_of(affected, 2)]

    name = f"{random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}"
    return user(name, username, PASSWORD, assets=assets, fixed=fixed), notes


def main():
    count = read_count(sys.argv[1:])
    with open_database() as db:
        removed = remove_dummy_data(db)
        if not count:
            print(f"Removed {removed} dummy users and their notes")
            return
        if removed:
            print(f"Removed {removed} dummy users from the last run")

        products = popular_products(db)
        if not products:
            raise ImportFailed("the catalogue is empty, load it first with "
                               "update_kev.py or import_data.py")
        print(f"Making {count} dummy users...")
        users, notes = [], []
        for number in range(1, count + 1):
            new_user, new_notes = dummy_user(db, number, products)
            users.append(new_user)
            notes.extend(new_notes)
        db.users.insert_many(users)
        if notes:
            db.vulnerabilities.bulk_write(notes, ordered=False)

    assets = sum(len(new_user["assets"]) for new_user in users)
    fixes = sum(len(new_user["fixed"]) for new_user in users)
    print(f"Added {count} dummy users with {assets} assets, {fixes} fixes "
          f"and {len(notes)} notes. They all log in with {PASSWORD}")


if __name__ == "__main__":
    run_script(main, "Cancelled, run again to finish")
