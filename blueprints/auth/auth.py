"""Register, login, refresh, logout and the current user."""
import hashlib
import math
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from bson import ObjectId
from flask import Blueprint, abort, g, jsonify, make_response, request
from pymongo.errors import DuplicateKeyError
from werkzeug.exceptions import TooManyRequests

from decorators import jwt_required
from globals import SECRET_KEY, db
from validation import (BCRYPT_LIMIT, check_names, hash_password, to_bool,
                        to_email, to_password, to_text, to_username)

auth_bp = Blueprint("auth_bp", __name__)
users = db.users
blacklist = db.blacklist
failed_logins = db.failed_logins
refresh_tokens = db.refresh_tokens

TOKEN_LIFETIME = timedelta(minutes=30)
REFRESH_LIFETIME = timedelta(days=7)
# 5 wrong passwords within 15 minutes locks the username
MOST_FAILED_LOGINS = 5
LOCKOUT = timedelta(minutes=15)


def hashed(token):
    """Refresh tokens are stored hashed, like passwords. SHA-256 is enough
    for a long random token, bcrypt is for passwords people can guess
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def access_token(user, session_id):
    """30-minute JWT, sid ties it to the refresh token's session"""
    return jwt.encode({
        "username": user["username"],
        "admin": user["admin"],
        "sid": str(session_id),
        "exp": datetime.now(timezone.utc) + TOKEN_LIFETIME,
    }, SECRET_KEY, algorithm="HS256")


def check_not_locked(username):
    """429 while the username has too many recent failed logins"""
    now = datetime.now(timezone.utc)
    recent = list(failed_logins.find(
        {"username": username, "expires_at": {"$gt": now}},
        {"expires_at": 1}).sort("expires_at", 1))
    if len(recent) < MOST_FAILED_LOGINS:
        return
    # free again once enough of the oldest failures have expired
    free_at = recent[len(recent) - MOST_FAILED_LOGINS]["expires_at"]
    wait = (free_at.replace(tzinfo=timezone.utc) - now).total_seconds()
    minutes = max(1, math.ceil(wait / 60))
    raise TooManyRequests(
        "too many failed logins, try again in "
        + ("1 minute" if minutes == 1 else f"{minutes} minutes"),
        retry_after=max(1, math.ceil(wait)))


@auth_bp.route("/auth/register", methods=["POST"])
def register():
    check_names(request.form, ["name", "username", "email", "password"],
                "field")
    user = {
        "name": to_text("name", request.form.get("name"), 100),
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
    check_not_locked(username)  # before the password, so it can't be tried
    user = users.find_one({"username": username})
    password = auth.password.encode("utf-8")
    if (user is None or len(password) > BCRYPT_LIMIT
            or not bcrypt.checkpw(password, user["password"].encode())):
        # unknown usernames count too, so a lockout doesn't say who exists
        failed_logins.insert_one({
            "username": username,
            "expires_at": datetime.now(timezone.utc) + LOCKOUT,
        })
        abort(401, "wrong username or password")
    failed_logins.delete_many({"username": username})

    refresh_token = secrets.token_urlsafe(32)
    session = refresh_tokens.insert_one({
        "user_id": user["_id"],
        "token_hash": hashed(refresh_token),
        "expires_at": datetime.now(timezone.utc) + REFRESH_LIFETIME,
    })
    return make_response(jsonify({
        "token": access_token(user, session.inserted_id),
        "refresh_token": refresh_token,
    }), 200)


@auth_bp.route("/auth/refresh", methods=["POST"])
def refresh():
    """A new token and refresh token, the old refresh token stops working"""
    check_names(request.form, ["refresh_token"], "field")
    old_token = to_text("refresh_token", request.form.get("refresh_token"),
                        100)
    new_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    # swapped in one step, so two requests can't both use the same one
    session = refresh_tokens.find_one_and_update(
        {"token_hash": hashed(old_token), "expires_at": {"$gt": now}},
        {"$set": {"token_hash": hashed(new_token),
                  "expires_at": now + REFRESH_LIFETIME}})
    if session is None:
        abort(401, "your refresh token is not valid or has expired, "
                   "so log in again")
    user = users.find_one({"_id": session["user_id"]},
                          {"username": 1, "admin": 1})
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
    # this session's refresh token stops working too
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
    """My settings: for now, whether my alerts are emailed too"""
    check_names(request.form, ["email_alerts"], "field")
    if "email_alerts" not in request.form:
        abort(400, "send at least one field to change")
    email_alerts = to_bool("email_alerts", request.form["email_alerts"])
    users.update_one({"_id": g.user["_id"]},
                     {"$set": {"email_alerts": email_alerts}})
    return make_response(jsonify({"email_alerts": email_alerts}), 200)
