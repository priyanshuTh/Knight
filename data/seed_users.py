"""
Seed test users
Drops and recreates the users collection, and empties the blacklist,
refresh tokens, failed logins, alerts, password resets and email changes
"""
from datetime import datetime, timedelta
from bson import ObjectId

# common first, it puts the knight folder on the path for validation
from common import create_indexes, open_database, run_script
from validation import hash_password


def days_ago(days):
    """Midnight, n days ago."""
    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    return today - timedelta(days=days)


def asset(vendor, product, version, importance, internet_facing, added):
    """One asset sub-document"""
    return {
        "_id": ObjectId(),
        "vendor": vendor,
        "product": product,
        "version": version,
        "importance": importance,  # 1 low, 2 medium, 3 high
        "internet_facing": internet_facing,
        "added_on": days_ago(added),
    }


def user(name, username, password, admin=False, assets=None, fixed=None):
    return {
        "name": name,
        "username": username,
        "email": f"{username}@example.com",
        "password": hash_password(password),
        "admin": admin,
        # example.com can not receive mail, so these get no emails anyway
        "email_alerts": True,
        "created_at": days_ago(100),
        "assets": assets or [],
        "fixed": fixed or [],
    }


def test_users():
    """The five test accounts, test passwords only"""
    return [
        user("Knight Admin", "admin", "admin-pass-2026", admin=True),
        user("Aoife Murphy", "aoife", "aoife-pass-2026", assets=[
            asset("Microsoft", "Windows", "11 24H2", 3, False, 40),
            asset("Apache", "Log4j2", "2.14.1", 3, True, 40),
            asset("Microsoft", "Exchange Server", "2019", 3, True, 40),
        ], fixed=[{"cve_id": "CVE-2021-44228", "fixed_on": days_ago(30)}]),
        user("James Patel", "james", "james-pass-2026", assets=[
            asset("Apache", "Tomcat", "9.0.80", 2, True, 20),
            asset("Linux", "Kernel", "6.1", 2, False, 20),
            asset("Roundcube", "Webmail", "1.6.5", 1, True, 3),
        ]),
        user("Mei Chen", "mei", "mei-pass-2026", assets=[
            asset("Apple", "macOS", "14", 2, False, 60),
            asset("Google", "Chromium V8", None, 2, False, 60),
            asset("Adobe", "Acrobat and Reader", None, 1, False, 10),
        ]),
        user("Seun Adeyemi", "seun", "seun-pass-2026", assets=[
            asset("Fortinet", "FortiOS", "7.2.4", 3, True, 90),
            asset("Cisco", "IOS and IOS XE Software", None, 3, True, 90),
            asset("Palo Alto Networks", "PAN-OS", "10.2", 3, True, 5),
        ]),
    ]


def main():
    users = test_users()
    with open_database() as db:
        db.users.drop()
        db.users.insert_many(users)
        # tokens, lockouts, alerts and reset codes belonged to the old accounts
        for name in ["blacklist", "refresh_tokens", "failed_logins",
                     "alerts", "password_resets", "email_changes"]:
            db[name].drop()
        create_indexes(db)
        count = db.users.count_documents({})
    print(f"Added {count} users")


if __name__ == "__main__":
    run_script(main, "Cancelled")
