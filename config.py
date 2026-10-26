"""Reads the .env settings that the Knight app and the data scripts share"""
import os
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import ConfigurationError

# An exact path, so .env is found whichever folder a script is run from
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))


class SettingsError(Exception):
    """
    Raised when a setting is missing from .env or can't be used
    """


def get_setting(name):
    """
    Read one setting from .env
    """
    value = os.getenv(name, "").strip()
    if not value:
        raise SettingsError(f"{name} is missing from the .env file")
    return value


def connect_database():
    """
    Make a MongoDB client from DATABASE_URL and DATABASE_NAME
    MongoClient connects lazily, so this does not check that MongoDB is running
    """
    url = get_setting("DATABASE_URL")
    name = get_setting("DATABASE_NAME")
    try:
        client = MongoClient(url, serverSelectionTimeoutMS=5000)  # give up after 5s, not 30s, when MongoDB is down
    except ConfigurationError as e:
        raise SettingsError(f"DATABASE_URL is not a valid MongoDB URL: {e}") from e
    return client, client[name]
