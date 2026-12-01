"""Register, login, refresh, logout, password reset and current user"""
import hashlib
import hmac
import math
import os
import re
import secrets
import threading
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from bson import ObjectId
from flask import (Blueprint, abort, current_app, g, jsonify, make_response,
                   request)
from pymongo.errors import DuplicateKeyError
from werkzeug.exceptions import TooManyRequests
from decorators import jwt_required
from globals import SECRET_KEY, db
from mail import MailFailed, can_receive_mail, mail_settings, send_emails
from validation import (BCRYPT_LIMIT, check_names, hash_password, to_bool,
                        to_choice, to_email, to_line, to_password, to_text,
                        to_username)

auth_bp = Blueprint("auth_bp", __name__)
users = db.users
blacklist = db.blacklist
failed_logins = db.failed_logins
refresh_tokens = db.refresh_tokens
password_resets = db.password_resets

TOKEN_LIFETIME = timedelta(minutes=30)
REFRESH_LIFETIME = timedelta(days=7)
# 5 wrong passwords within 15 minutes locks the username
MOST_FAILED_LOGINS = 5
LOCKOUT = timedelta(minutes=15)
# the user chooses a reset code, which works for 10 minutes, or a reset
# link, which works for 15 minutes. Until the latest one expires, an account gets
# at most 3 reset emails and 5 code tries
RESET_LIFETIMES = {"code": timedelta(minutes=10),
                   "link": timedelta(minutes=15)}
MOST_RESET_EMAILS = 3
MOST_CODE_TRIES = 5
RESET_CODE = re.compile(r"[0-9]{6}")
WRONG_CODE = "that code is wrong or has expired, so ask for a new one"
WRONG_LINK = "that link is wrong, used or has expired, so ask for a new one"
# the page a reset link opens. From .env, never from the request, or a
# faked Host header could send someone link to another site
RESET_URL = (os.getenv("RESET_URL", "").strip()
             or "http://127.0.0.1:5001/reset-password")


def hashed(token):
    """Refresh tokens are stored hashed, like passwords. SHA-256 is enough
    for a long random token, bcrypt for passwords 
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def access_token(user, session_id):
    """30 minute JWT, sid ties it to the refresh token session"""
    return jwt.encode({
        "username": user["username"],
        # jwt_required finds the account by this, see there
        "user_id": str(user["_id"]),
        "admin": user["admin"],
        "sid": str(session_id),
        # a reset changes it, see jwt_required
        "password_version": user.get("password_version", 0),
        "exp": datetime.now(timezone.utc) + TOKEN_LIFETIME,
    }, SECRET_KEY, algorithm="HS256")


def start_session(user):
    """A token and a refresh token for a new login session, used by login
    and by sign in with Google or Microsoft
    """
    refresh_token = secrets.token_urlsafe(32)
    session = refresh_tokens.insert_one({
        "user_id": user["_id"],
        "token_hash": hashed(refresh_token),
        "expires_at": datetime.now(timezone.utc) + REFRESH_LIFETIME,
    })
    return {"token": access_token(user, session.inserted_id),
            "refresh_token": refresh_token}


def count_try(username):
    """Count a password try before the password is checked, so many tries
    sent at once still get only 5 guesses. A right password then clears
    them, a wrong one stays counted. 429 while the username is locked
    """
    now = datetime.now(timezone.utc)
    this_try = failed_logins.insert_one(
        {"username": username, "expires_at": now + LOCKOUT}).inserted_id
    recent = list(failed_logins.find(
        {"username": username, "expires_at": {"$gt": now},
         "_id": {"$ne": this_try}},
        {"expires_at": 1}).sort("expires_at", 1))
    if len(recent) < MOST_FAILED_LOGINS:
        return
    failed_logins.delete_one({"_id": this_try})  # refused, so not a guess
    # free again once oldest failures have expired
    free_at = recent[len(recent) - MOST_FAILED_LOGINS]["expires_at"]
    wait = (free_at.replace(tzinfo=timezone.utc) - now).total_seconds()
    minutes = max(1, math.ceil(wait / 60))
    raise TooManyRequests(
        "too many failed logins, try again in "
        + ("1 minute" if minutes == 1 else f"{minutes} minutes"),
        retry_after=max(1, math.ceil(wait)))


def code_hash(user_id, code, purpose="reset"):
    """A plain hash of a 6-digit code is quick to reverse, so HMAC it with
    the secret key. purpose keeps a reset code and an email code apart
    """
    message = f"{purpose}:{user_id}:{code}".encode()
    return hmac.new(SECRET_KEY.encode("utf-8"), message,
                    hashlib.sha256).hexdigest()


def check_mail_set_up(reason="password reset works by email"):
    """503 if Knight has no mail server to send codes through"""
    try:
        settings = mail_settings()
    except MailFailed as e:  # e.g. a bad SMTP_SECURITY
        current_app.logger.error("Email settings: %s", e)
        settings = None
    if settings is None:
        abort(503, f"{reason}, and no mail server is set up")


def lifetime_minutes(send):
    """How long a reset code or link works, in minutes"""
    return int(RESET_LIFETIMES[send].total_seconds() // 60)


def new_reset(user_id, send):
    """A new code or link token that replaces the old one, None if asked
    for too often
    """
    now = datetime.now(timezone.utc)
    if send == "code":
        secret = f"{secrets.randbelow(10 ** 6):06d}"
        change, other = {"code_hash": code_hash(user_id, secret)}, "token_hash"
    else:
        # long and random, so a SHA-256 hash is enough, as for refresh tokens
        secret = secrets.token_urlsafe(32)
        change, other = {"token_hash": hashed(secret)}, "code_hash"
    change.update(send=send, expires_at=now + RESET_LIFETIMES[send])
    # each step checks and writes at once, so many requests at the same
    # moment can not get past the limits
    working = {"user_id": user_id, "expires_at": {"$gt": now},
               "emails_sent": {"$lt": MOST_RESET_EMAILS},
               "tries": {"$lt": MOST_CODE_TRIES}}
    renew = {"$set": change, "$unset": {other: ""},
             "$inc": {"emails_sent": 1}}
    if password_resets.update_one(working, renew).matched_count:
        return secret
    try:
        # none still working, so start again where it has expired. One
        # still there is used up, and the unique user_id index refuses this
        password_resets.replace_one(
            {"user_id": user_id, "expires_at": {"$lte": now}},
            {"user_id": user_id, **change, "emails_sent": 1, "tries": 0},
            upsert=True)
    except DuplicateKeyError:
        # or another request made one just now, which may still have room
        if not password_resets.update_one(working, renew).matched_count:
            return None
    return secret


def reset_email(user, send, secret):
    """(to, subject, text) of the email with a reset code or link"""
    if send == "code":
        subject = "Knight: your password reset code"
        lines = [f"Your code to reset your Knight password is {secret}", "",
                 f"It works once, for the next {lifetime_minutes(send)} "
                 "minutes. Send it to POST /api/v1/auth/reset-password with "
                 "your email and a new password."]
    else:
        subject = "Knight: reset your password"
        # after the #, so the token never reaches a server or its logs
        lines = ["Open this link to reset your Knight password:", "",
                 f"{RESET_URL}#token={secret}", "",
                 f"It works once, for the next {lifetime_minutes(send)} "
                 "minutes."]
    text = "\n".join([
        f"Hello {user.get('name') or user['username']},", "", *lines, "",
        "If you did not ask for this, you can ignore this email. Your "
        "password has not changed.", "",
        "Knight"])
    return user["email"], subject, text


def send_in_background(message, logger):
    """Sent in its own thread, so the reply never waits for the mail server,
    which would show the email is registered. A failure can only be logged
    """
    def send():
        try:
            if send_emails([message]):
                logger.warning("The mail server refused the email to %s: "
                               "%s", message[0], message[1])
        except MailFailed as e:
            logger.error("Could not send \"%s\": %s", message[1], e)
    threading.Thread(target=send, daemon=True).start()


@auth_bp.route("/auth/register", methods=["POST"])
def register():
    check_names(request.form, ["name", "username", "email", "password"],
                "field")
    user = {
        "name": to_line("name", request.form.get("name"), 100),
        "username": to_username(request.form.get("username")),
        "email": to_email(request.form.get("email")),
        "password": hash_password(to_password(request.form.get("password"))),
        "admin": False,  # only an admin can promote someone
        "email_alerts": True,  # PATCH auth/me turns them off
        "created_at": datetime.now(),
        "assets": [],
        "fixed": [],
    }
    try:
        users.insert_one(user)
    except DuplicateKeyError as error:
        # keyPattern names the field, username or email
        pattern = (error.details or {}).get("keyPattern") or {}
        taken = next(iter(pattern), "username or email")
        abort(409, f"that {taken} is already registered")
    return make_response(jsonify({
        "message": f"{user['username']} is registered, so you can log in"
    }), 201)


@auth_bp.route("/auth/login", methods=["POST"])
def login():
    auth = request.authorization  # Basic Auth header
    if auth is None or not auth.username or not auth.password:
        abort(401, "send your username and password using Basic Auth")
    username = auth.username.strip().lower()
    count_try(username)  # before the password, so it can not be tried
    user = users.find_one({"username": username})
    password = auth.password.encode("utf-8")
    # an account made with Google or Microsoft has no password
    stored = (user or {}).get("password")
    if (not stored or len(password) > BCRYPT_LIMIT
            or not bcrypt.checkpw(password, stored.encode())):
        # the try stays counted. Unknown usernames count too, so a lockout
        # does not say who exists
        abort(401, "wrong username or password")
    failed_logins.delete_many({"username": username})
    return make_response(jsonify(start_session(user)), 200)


@auth_bp.route("/auth/refresh", methods=["POST"])
def refresh():
    """A new token and refresh token, the old refresh token stops working"""
    check_names(request.form, ["refresh_token"], "field")
    old_token = to_text("refresh_token", request.form.get("refresh_token"),
                        100)
    new_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    # swapped in one step, so two requests can not use the same one
    session = refresh_tokens.find_one_and_update(
        {"token_hash": hashed(old_token), "expires_at": {"$gt": now}},
        {"$set": {"token_hash": hashed(new_token),
                  "expires_at": now + REFRESH_LIFETIME}})
    if session is None:
        abort(401, "your refresh token is not valid or has expired, "
                   "so log in again")
    user = users.find_one({"_id": session["user_id"]},
                          {"username": 1, "admin": 1, "password_version": 1})
    if user is None:
        abort(401, "this account no longer exists")
    return make_response(jsonify({
        "token": access_token(user, session["_id"]),
        "refresh_token": new_token,
    }), 200)


@auth_bp.route("/auth/logout", methods=["POST"])
@jwt_required
def logout():
    blacklist.insert_one({"token": g.token, "expires_at": g.expires_at})
    # session refresh token stops working too
    if g.session_id and ObjectId.is_valid(g.session_id):
        refresh_tokens.delete_one({"_id": ObjectId(g.session_id)})
    return make_response(jsonify({"message": "you are logged out"}), 200)


@auth_bp.route("/auth/me", methods=["GET"])
@jwt_required
def show_me():
    user = users.find_one({"_id": g.user["_id"]}, {"password": 0})
    return make_response(jsonify(user), 200)


@auth_bp.route("/auth/me", methods=["PATCH"])
@jwt_required
def change_me():
    """set whether alerts are emailed too"""
    check_names(request.form, ["email_alerts"], "field")
    if "email_alerts" not in request.form:
        abort(400, "send at least one field to change")
    email_alerts = to_bool("email_alerts", request.form["email_alerts"])
    users.update_one({"_id": g.user["_id"]},
                     {"$set": {"email_alerts": email_alerts}})
    return make_response(jsonify({"email_alerts": email_alerts}), 200)


@auth_bp.route("/auth/forgot-password", methods=["POST"])
def forgot_password():
    """Email a reset code or link, as the user chooses. The reply is the
    same whether or not the email is registered, so it can not be used to
    find accounts
    """
    check_names(request.form, ["email", "send"], "field")
    email = to_email(request.form.get("email"))
    send = to_choice("send", request.form.get("send", "code").strip(),
                     list(RESET_LIFETIMES))
    check_mail_set_up()
    user = users.find_one({"email": email},
                          {"name": 1, "username": 1, "email": 1})
    if user is not None and can_receive_mail(email):
        secret = new_reset(user["_id"], send)
        if secret is not None:
            send_in_background(reset_email(user, send, secret),
                               current_app.logger)
    return make_response(jsonify({
        "message": f"if that email is registered, a reset {send} has been "
                   f"sent to it, and it works for {lifetime_minutes(send)} "
                   "minutes"
    }), 202)


def use_reset_code(email, code):
    """The user ID a reset code belongs to, 400 if it is wrong"""
    user = users.find_one({"email": email}, {"_id": 1})
    if user is None:
        abort(400, WRONG_CODE)
    # a try is counted before the code is checked, so many tries sent at
    # once can not get past the limit
    reset = password_resets.find_one_and_update(
        {"user_id": user["_id"], "send": "code",
         "expires_at": {"$gt": datetime.now(timezone.utc)},
         "tries": {"$lt": MOST_CODE_TRIES}},
        {"$inc": {"tries": 1}})
    if reset is None or not hmac.compare_digest(
            reset["code_hash"], code_hash(user["_id"], code)):
        abort(400, WRONG_CODE)
    # deleted before the password changes, so the code works only once
    if password_resets.delete_one({"_id": reset["_id"]}).deleted_count == 0:
        abort(400, WRONG_CODE)
    return user["_id"]


def use_reset_link(token):
    """The user ID a reset link's token belongs to, 400 if it is wrong"""
    # found and deleted in one step, so the link works only once
    reset = password_resets.find_one_and_delete(
        {"token_hash": hashed(token),
         "expires_at": {"$gt": datetime.now(timezone.utc)}})
    if reset is None:
        abort(400, WRONG_LINK)
    return reset["user_id"]


@auth_bp.route("/auth/reset-password", methods=["POST"])
def reset_password():
    """A new password using the code or link from the email, logs out
    everywhere
    """
    form = request.form
    check_names(form, ["email", "code", "token", "password"], "field")
    if "token" in form:
        if "email" in form or "code" in form:
            abort(400, "send either the token from the link, or your email "
                       "and the code")
        token = to_text("token", form.get("token"), 100)
        password = to_password(form.get("password"))
        user_id = use_reset_link(token)
    else:
        email = to_email(form.get("email"))
        code = (form.get("code") or "").strip()
        if not RESET_CODE.fullmatch(code):
            abort(400, "code must be the 6 digits from the email")
        password = to_password(form.get("password"))
        user_id = use_reset_code(email, code)
    user = users.find_one_and_update({"_id": user_id}, {
        "$set": {"password": hash_password(password),
                 "password_changed_at": datetime.now(timezone.utc)},
        "$inc": {"password_version": 1},
    }, {"username": 1})
    if user is None:  # deleted while the reset was being made
        abort(400, "this account no longer exists")
    # logged out everywhere: no session can refresh, and jwt_required
    # refuses the tokens made before now
    refresh_tokens.delete_many({"user_id": user_id})
    failed_logins.delete_many({"username": user["username"]})
    return make_response(jsonify({
        "message": "your password is changed, so log in with the new one"
    }), 200)
