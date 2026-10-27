"""Shared database connection and secret key."""
import os

from config import connect_database  # also loads .env

client, db = connect_database()

SECRET_KEY = os.getenv("SECRET_KEY")  # signs the JWTs
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY is missing from your .env file")
