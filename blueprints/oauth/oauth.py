"""
Sign in with Google or Microsoft through OpenID Connect, using Authlib
The browser goes to the provider sign-in page and comes back to the
callback, which replies with a Knight token, as logging in does
"""
import os
import re
import secrets
from datetime import datetime
import requests
from authlib.integrations.base_client import MismatchingStateError
from authlib.integrations.flask_client import OAuth, OAuthError
from flask import Blueprint, abort, jsonify, make_response, request, url_for
from joserfc.errors import JoseError
from pymongo.errors import DuplicateKeyError
from blueprints.auth.auth import start_session
from globals import db
from validation import CONTROL, DUMMY_USERNAME, EMAIL_PATTERN, check_names

oauth_bp = Blueprint("oauth_bp", __name__)
oauth = OAuth()  # register_providers() sets it up, from app.py
users = db.users

# Microsoft is personal accounts only (consumers), as their email is the
# one they sign in with. A work account email is set by its organisation
# and Microsoft does not check it
PROVIDERS = {
    "google": {
        "title": "Google",
        "metadata_url": "https://accounts.google.com/.well-known/"
                        "openid-configuration",
        # Google writes its issuer with or without https://
        "issuers": ["https://accounts.google.com", "accounts.google.com"],
        "says_verified": True,  # sends email_verified with the email
    },
    "microsoft": {
        "title": "Microsoft",
        "metadata_url": "https://login.microsoftonline.com/consumers/v2.0/"
                        ".well-known/openid-configuration",
        "issuers": None,  # the one in the metadata
        "says_verified": False,
    },
}
TIMEOUT = 10  # seconds to wait for the provider
TRIES = 5  # to find a free username when two sign-ins take it at once


def register_providers(app):
    """Set up Authlib with the providers .env has a client ID and secret for"""
    oauth.init_app(app)
    for name, provider in PROVIDERS.items():
        client_id = os.getenv(f"{name.upper()}_CLIENT_ID", "").strip()
        secret = os.getenv(f"{name.upper()}_CLIENT_SECRET", "").strip()
        if client_id and secret:
            oauth.register(
                name, client_id=client_id, client_secret=secret,
                server_metadata_url=provider["metadata_url"],
                client_kwargs={"scope": "openid email profile",
                               # PKCE, so a stolen code is no use alone
                               "code_challenge_method": "S256",
                               "default_timeout": TIMEOUT})


def find_client(provider):
    """The Authlib client for a provider, 404 if Knight does not know it,
    503 if .env has no settings for it
    """
    if provider not in PROVIDERS:
        abort(404, "unknown sign-in provider. Use: " + ", ".join(PROVIDERS))
    client = oauth.create_client(provider)
    if client is None:
        abort(503, f"sign-in with {PROVIDERS[provider]['title']} is not set "
                   "up on this server")
    return client


def free_username(email):
    """A username nobody has, made from the email: ana.lopez@gmail.com
    gives ana_lopez, or ana_lopez_01234 if that is taken
    """
    base = re.sub(r"[^a-z0-9_]+", "_", email.split("@")[0]).strip("_")[:24]
    if len(base) < 3 or DUMMY_USERNAME.fullmatch(base):
        base = f"user_{base}".strip("_")[:24]
    username = base
    while users.find_one({"username": username}, {"_id": 1}):
        username = f"{base}_{secrets.randbelow(10 ** 5):05d}"
    return username


def new_account(provider, subject, info):
    """Make an account for someone signing in for the first time"""
    title = PROVIDERS[provider]["title"]
    email = str(info.get("email") or "").strip().lower()
    if not EMAIL_PATTERN.fullmatch(email):
        abort(403, f"{title} did not share your email address, so no "
                   "account can be made")
    if (PROVIDERS[provider]["says_verified"]
            and info.get("email_verified") not in (True, "true")):
        abort(403, f"your {title} email address is not verified")
    # only accounts made with this provider are opened, see README 10.17
    if users.find_one({"email": email}, {"_id": 1}):
        abort(409, "an account with this email already exists, so log in "
                   f"with its password. Sign-in with {title} only opens "
                   f"accounts made with {title}")
    # on one line, as a typed name must be
    name = CONTROL.sub(" ", str(info.get("name") or "")).strip()[:100]
    for _ in range(TRIES):
        username = free_username(email)
        user = {
            "name": name or username,
            "username": username,
            "email": email,
            "password": None,  # forgot-password can add one later
            "admin": False,
            "email_alerts": True,
            "created_at": datetime.now(),
            "assets": [],
            "fixed": [],
            "oauth": {provider: subject},  # the provider ID for them
        }
        try:
            users.insert_one(user)
            return user
        except DuplicateKeyError as error:
            pattern = (error.details or {}).get("keyPattern") or {}
            if "email" in pattern:
                abort(409, "an account with this email already exists")
            if f"oauth.{provider}" in pattern:  # two sign ins at once
                return users.find_one({f"oauth.{provider}": subject})
            # else the username was taken at the same moment, try another
    abort(503, "could not find a free username, so try again")


@oauth_bp.route("/auth/oauth", methods=["GET"])
def show_providers():
    """The providers this server can sign in with, for a front end"""
    check_names(request.args, [], "parameter")
    return make_response(jsonify({"providers": [
        {"name": name, "title": provider["title"],
         "url": url_for("oauth_bp.start_sign_in", provider=name,
                        _external=True)}
        for name, provider in PROVIDERS.items() if oauth.create_client(name)
    ]}), 200)


@oauth_bp.route("/auth/oauth/<provider>", methods=["GET"])
def start_sign_in(provider):
    """Send the browser to the provider's sign-in page"""
    check_names(request.args, [], "parameter")
    client = find_client(provider)
    callback = url_for("oauth_bp.finish_sign_in", provider=provider,
                       _external=True)
    try:
        # Authlib keeps the state, nonce and PKCE code in the session cookie
        return client.authorize_redirect(callback)
    except requests.RequestException:
        abort(502, f"{PROVIDERS[provider]['title']} could not be reached, so "
                   "try again later")


@oauth_bp.route("/auth/oauth/<provider>/callback", methods=["GET"])
def finish_sign_in(provider):
    """Where the provider sends the browser back: logs in, or makes an
    account the first time, and replies with a token as logging in does
    """
    client = find_client(provider)
    title = PROVIDERS[provider]["title"]
    issuers = PROVIDERS[provider]["issuers"]
    try:
        token = client.authorize_access_token(
            claims_options={"iss": {"essential": True, "values": issuers}}
            if issuers else None)
    except MismatchingStateError:
        abort(400, "this sign-in has expired or was not started here, so "
                   f"start again at /api/v1/auth/oauth/{provider}")
    except OAuthError as error:
        # cancelled or refused at the provider, or the code was not taken
        abort(401, f"{title} did not sign you in ({error.error}), so try "
                   "again")
    except JoseError:
        abort(401, f"the sign-in from {title} could not be checked, so try "
                   "again")
    except requests.RequestException:
        abort(502, f"{title} could not be reached, so try again later")
    info = token.get("userinfo") or {}
    subject = str(info.get("sub") or "")
    if not subject:
        abort(401, f"{title} did not say who signed in, so try again")

    user = users.find_one({f"oauth.{provider}": subject})
    status = 200
    if user is None:
        user = new_account(provider, subject, info)
        status = 201
    reply = start_session(user)
    reply["username"] = user["username"]
    return make_response(jsonify(reply), status)
