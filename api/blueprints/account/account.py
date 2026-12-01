"""
Changing my password or email address while logged in. Both ask for the
current password again, so a stolen token is not enough. A new email
address only counts once the code sent to it comes back
"""
import hmac
import math
import secrets
from datetime import datetime, timezone
import bcrypt
from flask import (Blueprint, abort, current_app, g, jsonify, make_response,
                   request)
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from werkzeug.exceptions import TooManyRequests
from blueprints.auth.auth import (MOST_CODE_TRIES, MOST_RESET_EMAILS,
                                  RESET_CODE, RESET_LIFETIMES,
                                  check_mail_set_up, code_hash, count_try,
                                  failed_logins, password_resets,
                                  refresh_tokens, send_in_background,
                                  start_session)
from decorators import jwt_required
from globals import db
from mail import can_receive_mail
from validation import (BCRYPT_LIMIT, check_names, hash_password, to_email,
                        to_password)

account_bp = Blueprint("account_bp", __name__)
users = db.users
email_changes = db.email_changes

CODE_LIFETIME = RESET_LIFETIMES["code"]  # 10 minutes, as a reset code
WRONG_CODE = "that code is wrong or has expired, so ask for a new one"
# the token only names the user, so the account is read again each time
ACCOUNT = {"name": 1, "username": 1, "email": 1, "admin": 1, "password": 1,
           "password_version": 1}


def required(name):
    """A form field that must be there, not stripped as it is a password"""
    text = request.form.get(name) or ""
    if not text:
        abort(400, f"{name} is missing or empty")
    return text


def check_password(user, password):
    """Go on only if password is the account. A wrong one counts towards
    the lockout, as it does at login
    """
    stored = user.get("password")
    if not stored:  # nothing to guess, so not counted
        abort(400, "this account signs in with Google or Microsoft and has "
                   "no password, so set one first with POST "
                   "/api/v1/auth/forgot-password")
    count_try(user["username"])
    encoded = password.encode("utf-8")
    if (len(encoded) > BCRYPT_LIMIT
            or not bcrypt.checkpw(encoded, stored.encode())):
        abort(403, "your current password is wrong")  # the try stays counted
    failed_logins.delete_many({"username": user["username"]})


def new_email_code(user_id, email):
    """A code for the new address, replacing any earlier one. 429 after 3
    codes or 5 tries, until the latest code expires
    """
    now = datetime.now(timezone.utc)
    code = f"{secrets.randbelow(10 ** 6):06d}"
    fields = {"new_email": email,
              "code_hash": code_hash(user_id, code, "email"),
              "expires_at": now + CODE_LIFETIME}
    # each step checks and writes at once, as for a reset code in auth.py
    working = {"user_id": user_id, "expires_at": {"$gt": now},
               "emails_sent": {"$lt": MOST_RESET_EMAILS},
               "tries": {"$lt": MOST_CODE_TRIES}}
    renew = {"$set": fields, "$inc": {"emails_sent": 1}}
    if email_changes.update_one(working, renew).matched_count:
        return code
    try:
        email_changes.replace_one(
            {"user_id": user_id, "expires_at": {"$lte": now}},
            {"user_id": user_id, **fields, "emails_sent": 1, "tries": 0},
            upsert=True)
        return code
    except DuplicateKeyError:  # used up, or another request made one just now
        if email_changes.update_one(working, renew).matched_count:
            return code
    # used up until the latest code expires
    change = email_changes.find_one({"user_id": user_id}) or {}
    expires_at = (change.get("expires_at") or now).replace(
        tzinfo=timezone.utc)
    wait = (expires_at - now).total_seconds()
    minutes = max(1, math.ceil(wait / 60))
    raise TooManyRequests(
        "too many codes, so ask again in "
        + ("1 minute" if minutes == 1 else f"{minutes} minutes"),
        retry_after=max(1, math.ceil(wait)))


def code_email(user, email, code):
    """(to, subject, text) of the email with the code, to the new address"""
    minutes = int(CODE_LIFETIME.total_seconds() // 60)
    return email, "Knight: confirm your new email address", "\n".join([
        f"Hello {user.get('name') or user['username']},", "",
        f"Your code to make this your Knight email address is {code}", "",
        f"It works once, for the next {minutes} minutes. Send it to POST "
        "/api/v1/auth/me/email/confirm while logged in to Knight.", "",
        "If you did not ask for this, you can ignore this email. Nothing "
        "has changed.", "",
        "Knight"])


def changed_email(user):
    """(to, subject, text) of the notice to the old address"""
    return user["email"], "Knight: your email address was changed", \
        "\n".join([
            f"Hello {user.get('name') or user['username']},", "",
            "The email address of your Knight account, "
            f"{user['username']}, was changed from this address to a new "
            "one.", "",
            "If you did not do this, someone may know your password, so "
            "ask a Knight administrator for help at once.", "",
            "Knight"])


@account_bp.route("/auth/me/password", methods=["PUT"])
@jwt_required
def change_password():
    """A new password. Every other session is logged out, and this one
    carries on with the new token in the reply
    """
    check_names(request.form, ["current_password", "new_password"], "field")
    current = required("current_password")
    new = to_password(request.form.get("new_password"), "new_password")
    user = users.find_one({"_id": g.user["_id"]}, ACCOUNT)
    check_password(user, current)
    # current is the right password, so no need for a second slow bcrypt
    if new == current:
        abort(400, "new_password is the same as the current one")
    user = users.find_one_and_update({"_id": user["_id"]}, {
        "$set": {"password": hash_password(new),
                 "password_changed_at": datetime.now(timezone.utc)},
        "$inc": {"password_version": 1},
    }, ACCOUNT, return_document=ReturnDocument.AFTER)
    # the new password_version ends every token, and this every refresh
    refresh_tokens.delete_many({"user_id": user["_id"]})
    reply = start_session(user)
    reply["message"] = ("your password is changed, and your other sessions "
                        "are logged out")
    return make_response(jsonify(reply), 200)


@account_bp.route("/auth/me/email", methods=["PUT"])
@jwt_required
def change_email():
    """a code goes to the new address"""
    check_names(request.form, ["email", "password"], "field")
    email = to_email(request.form.get("email"))
    password = required("password")
    user = users.find_one({"_id": g.user["_id"]}, ACCOUNT)
    if email == user["email"]:
        abort(400, "that is already your email address")
    if not can_receive_mail(email):
        abort(400, "Knight can not send email to that address, so it can "
                   "not be checked")
    check_mail_set_up("a new email address is checked with a code sent to it")
    check_password(user, password)
    # after the password, so only the account owner learns this
    if users.find_one({"email": email}, {"_id": 1}):
        abort(409, "that email is already registered")
    code = new_email_code(user["_id"], email)
    send_in_background(code_email(user, email, code), current_app.logger)
    return make_response(jsonify({
        "message": f"a code has been sent to {email}, and it works for "
                   f"{int(CODE_LIFETIME.total_seconds() // 60)} minutes. Send "
                   "it to POST /api/v1/auth/me/email/confirm"
    }), 202)


@account_bp.route("/auth/me/email/confirm", methods=["POST"])
@jwt_required
def confirm_email():
    """code from the email makes the new address account,
    and the old address is told
    """
    check_names(request.form, ["code"], "field")
    code = (request.form.get("code") or "").strip()
    if not RESET_CODE.fullmatch(code):
        abort(400, "code must be the 6 digits from the email")
    user_id = g.user["_id"]
    # a try is counted before the code is checked, as for a reset code
    change = email_changes.find_one_and_update(
        {"user_id": user_id,
         "expires_at": {"$gt": datetime.now(timezone.utc)},
         "tries": {"$lt": MOST_CODE_TRIES}},
        {"$inc": {"tries": 1}})
    if change is None or not hmac.compare_digest(
            change["code_hash"], code_hash(user_id, code, "email")):
        abort(400, WRONG_CODE)
    if email_changes.delete_one({"_id": change["_id"]}).deleted_count == 0:
        abort(400, WRONG_CODE)  # used by another request at that moment
    try:
        old = users.find_one_and_update(
            {"_id": user_id}, {"$set": {"email": change["new_email"]}},
            {"name": 1, "username": 1, "email": 1})
    except DuplicateKeyError:
        abort(409, "that email has been registered by someone else since "
                   "the code was sent")
    # a reset code or link sent to the old address stops working
    password_resets.delete_many({"user_id": user_id})
    if old and can_receive_mail(old["email"]):
        send_in_background(changed_email(old), current_app.logger)
    return make_response(jsonify({
        "message": f"your email address is now {change['new_email']}",
        "email": change["new_email"],
    }), 200)
