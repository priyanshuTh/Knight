"""The database connection that every part of app shares"""
from config import connect_database

client, db = connect_database()
