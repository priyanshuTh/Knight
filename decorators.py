"""Route decorators for login and admin checks"""
from datetime import datetime, timezone
from functools import wraps
import jwt
from flask import abort, g, request
from globals import SECRET_KEY, db

users = db.users
blacklist = db.blacklist


def jwt_required(func):
    """Needs a valid token that has not been logged out"""
    @wraps(func)
    def check_token(*args, **kwargs):
        token = request.headers.get("x-access-token")
        if not token:
            abort(401, "log in first, then send your token in the "
                       "x-access-token header")
        try:
            # a token without these is refused as not valid, not a 500
            data = jwt.decode(token, SECRET_KEY, algorithms=["HS256"],
                              options={"require": ["exp", "username"]})
        except jwt.ExpiredSignatureError:
            abort(401, "your token has expired, so log in again")
        except jwt.InvalidTokenError:
            abort(401, "your token is not valid")
        if blacklist.find_one({"token": token}):
            abort(401, "you logged out with this token, so log in again")
        user = users.find_one({"username": data["username"]},
                              {"username": 1, "admin": 1,
                               "password_changed_at": 1})
        if user is None:
            abort(401, "this account no longer exists")
        # tokens made before a password reset stop working
        changed = user.get("password_changed_at")
        if changed and data.get("iat", 0) < int(
                changed.replace(tzinfo=timezone.utc).timestamp()):
            abort(401, "your password has been changed, so log in again")

        # used by the route and by logout
        g.user = user
        g.token = token
        g.expires_at = datetime.fromtimestamp(data["exp"], timezone.utc)
        g.session_id = data.get("sid")  # refresh token, for logout
        return func(*args, **kwargs)
    return check_token


def admin_required(func):
    """Admins only, goes under @jwt_required"""
    @wraps(func)
    def check_admin(*args, **kwargs):
        if not g.user["admin"]:
            abort(403, "only an admin can do this")
        return func(*args, **kwargs)
    return check_admin
