"""Register, login, logout and the current user."""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from flask import Blueprint, abort, g, jsonify, make_response, request
from pymongo.errors import DuplicateKeyError

from decorators import jwt_required
from globals import SECRET_KEY, db
from validation import (check_names, to_email, to_password, to_text,
                        to_username)

auth_bp = Blueprint("auth_bp", __name__)
users = db.users
blacklist = db.blacklist

TOKEN_LIFETIME = timedelta(minutes=30)


def hash_password(password):
    """Hash a password with bcrypt"""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode()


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
        "created_at": datetime.now(),
        "assets": [],
        "fixed": [],
    }
    try:
        users.insert_one(user)
    except DuplicateKeyError as error:
        taken = list(error.details["keyPattern"])[0]  # username or email
        abort(409, f"that {taken} is already registered")
    return make_response(jsonify({
        "message": f"{user['username']} is registered, so you can log in"
    }), 201)


@auth_bp.route("/auth/login", methods=["POST"])
def login():
    auth = request.authorization  # Basic Auth header
    if auth is None or not auth.username or not auth.password:
        abort(401, "send your username and password using Basic Auth")
    user = users.find_one({"username": auth.username.strip().lower()})
    password = auth.password.encode("utf-8")
    if (user is None or len(password) > 72
            or not bcrypt.checkpw(password, user["password"].encode())):
        abort(401, "wrong username or password")

    token = jwt.encode({
        "username": user["username"],
        "admin": user["admin"],
        "exp": datetime.now(timezone.utc) + TOKEN_LIFETIME,
    }, SECRET_KEY, algorithm="HS256")
    return make_response(jsonify({"token": token}), 200)


@auth_bp.route("/auth/logout", methods=["POST"])
@jwt_required
def logout():
    blacklist.insert_one({"token": g.token, "expires_at": g.expires_at})
    return make_response(jsonify({"message": "you are logged out"}), 200)


@auth_bp.route("/auth/me", methods=["GET"])
@jwt_required
def show_me():
    user = users.find_one({"_id": g.user["_id"]}, {"password": 0})
    return make_response(jsonify(user), 200)
