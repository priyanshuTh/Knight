"""Settings from .env and the MongoDB connection"""
import os
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import ConfigurationError


class SettingsError(Exception):
    """A setting is missing or invalid"""


try:
    # full path, so it works from any folder
    load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                             ".env"))
except UnicodeDecodeError:
    # e.g. made with > in Windows PowerShell 5.1, which saves UTF-16
    raise SettingsError(".env is not saved as UTF-8, so open it in an editor "
                        "and save it again as UTF-8") from None


def get_setting(name, default=None):
    """Get a setting from .env, or the default"""
    value = os.getenv(name, "").strip() or default
    if not value:
        raise SettingsError(f"{name} is missing from the .env file")
    return value


def connect_database():
    """Return (client, db) Connects lazily, so MongoDB is not checked here"""
    url = get_setting("DATABASE_URL")
    name = get_setting("DATABASE_NAME")
    try:
        # 5s timeout instead of the default 30s
        client = MongoClient(url, serverSelectionTimeoutMS=5000)
    except (ConfigurationError, ValueError) as e:  # ValueError: a bad port
        raise SettingsError(
            f"DATABASE_URL is not a valid MongoDB URL: {e}") from e
    return client, client[name]
