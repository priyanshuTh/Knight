"""Knight API"""
from datetime import datetime
from bson import ObjectId
from flask import Flask, jsonify, make_response
from flask.json.provider import DefaultJSONProvider
from pymongo.errors import ConnectionFailure
from werkzeug.exceptions import HTTPException
from blueprints.alerts.alerts import alerts_bp
from blueprints.assets.assets import assets_bp
from blueprints.auth.auth import auth_bp
from blueprints.exposure.exposure import exposure_bp
from blueprints.fixed.fixed import fixed_bp
from blueprints.notes.notes import notes_bp
from blueprints.stats.stats import stats_bp
from blueprints.users.users import users_bp
from blueprints.vulnerabilities.vulnerabilities import vulnerabilities_bp


class KnightJSONProvider(DefaultJSONProvider):
    """JSON for ObjectIds and dates"""
    sort_keys = False  # keep fields in the order they were saved
    ensure_ascii = False  # allow accents and dashes

    def default(self, value):
        if isinstance(value, ObjectId):
            return str(value)
        if isinstance(value, datetime):
            return value.strftime("%Y-%m-%d")
        return super().default(value)


app = Flask(__name__)
app.json = KnightJSONProvider(app)
app.register_blueprint(vulnerabilities_bp, url_prefix="/api/v1")
app.register_blueprint(notes_bp, url_prefix="/api/v1")
app.register_blueprint(auth_bp, url_prefix="/api/v1")
app.register_blueprint(assets_bp, url_prefix="/api/v1")
app.register_blueprint(exposure_bp, url_prefix="/api/v1")
app.register_blueprint(fixed_bp, url_prefix="/api/v1")
app.register_blueprint(stats_bp, url_prefix="/api/v1")
app.register_blueprint(users_bp, url_prefix="/api/v1")
app.register_blueprint(alerts_bp, url_prefix="/api/v1")


@app.errorhandler(HTTPException)
def http_error(error):
    """Return every HTTP error (500 too) as {"error": ...}."""
    response = error.get_response()  # keeps headers like Allow on a 405
    response.data = app.json.dumps({"error": error.description})
    response.content_type = "application/json"
    return response


@app.errorhandler(ConnectionFailure)
def database_unavailable(error):
    """MongoDB is down or can not be reached"""
    app.logger.error("MongoDB connection failed: %s", error)
    return make_response(jsonify(
        {"error": "the database is not available, try again later"}), 503)


@app.route("/")
def index():
    return "Knight is running"


if __name__ == "__main__":
    app.run(debug=False, port=5001)
