"""
Alerts for the users whose software a newly imported vulnerability
affects. Users read them with GET /users/me/alerts
"""
import re
from datetime import datetime


def exactly(text):
    """Case-insensitive exact match, the way the API matches software"""
    return {"$regex": f"^{re.escape(text)}$", "$options": "i"}


def create_alerts(db, documents):
    """One alert for each user who runs the software of a new
    vulnerability, returns how many were made
    """
    alerts = []
    for document in documents:
        if not document.get("vendor") or not document.get("product"):
            continue
        same = {"vendor": exactly(document["vendor"]),
                "product": exactly(document["product"])}
        # a user has each product once, so assets.$ is the matching one
        for user in db.users.find({"assets": {"$elemMatch": same}},
                                  {"assets.$": 1}):
            asset = user["assets"][0]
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
