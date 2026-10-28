"""Settings from .env and the MongoDB connection"""
import os
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import ConfigurationError

# full path, so it works from any folder
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))


class SettingsError(Exception):
    """A setting is missing or invalid."""


def get_setting(name, default=None):
    """Get a setting from .env, or the default."""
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
