"""The database connection that every part of the Knight app shares"""
from config import connect_database

client, db = connect_database()
