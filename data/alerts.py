"""
Alerts for the users whose software are newly imported vulnerability
affected. Users read them with GET /users/me/alerts, and get them by
email when an SMTP server is set up
"""
from collections import defaultdict
from datetime import datetime, timedelta
import common  # noqa: F401
from cpe import cpe_name
from mail import MailFailed, can_receive_mail, mail_settings, send_emails
from versions import version_status

# older alerts are not emailed, they are out of date by then
EMAIL_WITHIN = timedelta(days=7)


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
    """One alert for each asset a new vulnerability matches, unless the
    CVE record shows its version is not affected
    Returns how many were made, and how many were left out for that
    """
    if not documents:
        return 0, 0
    users = list(db.users.find({"assets.0": {"$exists": True}},
                               {"assets": 1}))
    alerts, unaffected = [], 0
    for document in documents:
        for user in users:
            for asset in user["assets"]:
                if not matches(asset, document):
                    continue
                # unknown still alerts, missing a real one is worse
                status = version_status(asset.get("version"),
                                        document.get("version_check"))
                if status == "unaffected":
                    unaffected += 1
                    continue
                alerts.append({
                    "cve_id": document["cve_id"],
                    "name": document.get("name"),
                    "vendor": asset["vendor"],
                    "product": asset["product"],
                    "version": asset.get("version"),
                    "version_status": status,  # affected or unknown
                    "asset_id": asset["_id"],
                    "created_at": datetime.now(),
                    "emailed_at": None,
                    "user_id": user["_id"],
                })
    if alerts:
        db.alerts.insert_many(alerts)
    return len(alerts), unaffected


def alert_email(user, alerts):
    """(to, subject, text) of one user summary of new alerts"""
    count = len(alerts)
    things = "vulnerability" if count == 1 else "vulnerabilities"
    lines = [f"Hello {user.get('name') or user['username']},", "",
             f"CISA has listed {count} new exploited {things} in software "
             "you told Knight you run:", ""]
    for alert in alerts:
        yours = f"your {alert['vendor']} {alert['product']}"
        if alert.get("version_status") == "affected":
            yours += f" {alert['version']} is affected"
        else:  # no version given, or the record does not say
            yours += ": check whether your version is affected"
        lines.append(f"- {alert['cve_id']}: {alert['name']} ({yours})")
    lines += ["",
              "GET /api/v1/users/me/exposure shows how urgent each one is, "
              "and whether your version is affected.",
              "",
              "To stop these emails, send PATCH /api/v1/auth/me with "
              "email_alerts=false.",
              "",
              "Knight"]
    return user["email"], f"Knight: {count} new exploited {things} in " \
                          "your software", "\n".join(lines)


def email_alerts(db):
    """Email each user one summary of their alerts not emailed yet
    Returns how many users were emailed, None if no SMTP server is set
    MailFailed if it can't be used, then the alerts wait for the next run
    """
    if mail_settings() is None:
        return None
    since = datetime.now() - EMAIL_WITHIN
    waiting = defaultdict(list)
    for alert in db.alerts.find({"emailed_at": None,
                                 "created_at": {"$gte": since}}):
        waiting[alert["user_id"]].append(alert)
    messages, alert_ids = [], {}
    for user in db.users.find({"_id": {"$in": list(waiting)}},
                              {"username": 1, "name": 1, "email": 1,
                               "email_alerts": 1}):
        # email_alerts is missing on accounts made before it existed
        if (user.get("email_alerts") is False
                or not can_receive_mail(user.get("email"))):
            continue
        messages.append(alert_email(user, waiting[user["_id"]]))
        alert_ids[user["email"]] = [a["_id"] for a in waiting[user["_id"]]]
    if not messages:
        return 0
    try:
        refused = send_emails(messages)
    except MailFailed as e:
        # the ones that went before the failure are not sent twice
        mark_emailed(db, alert_ids, e.sent)
        raise
    if refused:
        common.warn(f"The mail server refused {', '.join(refused)}, so "
                    "their alerts wait for the next import")
    mark_emailed(db, alert_ids,
                 [email for email in alert_ids if email not in refused])
    return len(messages) - len(refused)


def mark_emailed(db, alert_ids, emails):
    """Set emailed_at on the alerts sent to these addresses"""
    sent = [alert_id for email in emails for alert_id in alert_ids[email]]
    if sent:
        db.alerts.update_many({"_id": {"$in": sent}},
                              {"$set": {"emailed_at": datetime.now()}})


def remove_alerts(db, cve_ids):
    """Delete alerts for vulnerabilities no longer in the catalogue"""
    if cve_ids:
        db.alerts.delete_many({"cve_id": {"$in": cve_ids}})
