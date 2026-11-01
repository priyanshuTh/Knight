"""
Alerts for the users whose software a newly imported vulnerability
affects. Users read them with GET /users/me/alerts
"""
from datetime import datetime
import common  # noqa: F401
from cpe import cpe_name


def same_text(first, second):
    """Equal, ignoring capitals"""
    return str(first).lower() == str(second).lower()


def matches(asset, document):
    """True if a vulnerability is about this asset, by vendor and product
    ignoring capitals, or by CPE name, the way the exposure report matches
    """
    if (same_text(asset.get("vendor"), document.get("vendor"))
            and same_text(asset.get("product"), document.get("product"))):
        return True
    return cpe_name(asset.get("cpe")) in (document.get("cpes") or [])


def create_alerts(db, documents):
    """One alert for each asset a new vulnerability matches, returns how
    many were made
    """
    if not documents:
        return 0
    users = list(db.users.find({"assets.0": {"$exists": True}},
                               {"assets": 1}))
    alerts = []
    for document in documents:
        for user in users:
            for asset in user["assets"]:
                if not matches(asset, document):
                    continue
                alerts.append({
                    "cve_id": document["cve_id"],
                    "name": document.get("name"),
                    "vendor": asset["vendor"],
                    "product": asset["product"],
                    "asset_id": asset["_id"],
                    "created_at": datetime.now(),
                    "user_id": user["_id"],
                })
    if alerts:
        db.alerts.insert_many(alerts)
    return len(alerts)


def remove_alerts(db, cve_ids):
    """Delete alerts for vulnerabilities no longer in the catalogue"""
    if cve_ids:
        db.alerts.delete_many({"cve_id": {"$in": cve_ids}})
