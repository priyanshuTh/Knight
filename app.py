"""Knight API"""
from datetime import datetime
from bson import ObjectId
from flask import Flask, jsonify, make_response
from flask.json.provider import DefaultJSONProvider
from pymongo.errors import ConnectionFailure
from werkzeug.exceptions import HTTPException
from blueprints.vulnerabilities.vulnerabilities import vulnerabilities_bp

class KnightJSONProvider(DefaultJSONProvider):
    """to turn MongoDB's ObjectIds and dates into JSON"""
    sort_keys = False  # keep each document fields in their saved order
    ensure_ascii = False  # send accented letters and dashes as they are

    def default(self, value):
        if isinstance(value, ObjectId):
            return str(value)
        if isinstance(value, datetime):
            return value.strftime("%Y-%m-%d")
        return super().default(value)

app = Flask(__name__)
app.json = KnightJSONProvider(app)
app.register_blueprint(vulnerabilities_bp, url_prefix="/api/v1")

@app.errorhandler(HTTPException)
def http_error(error):
    """
    Send errors such as 404 and 405 as JSON, the same shape the endpoints use
    Also used for 500 when debug is off, with a message that hides the details
    """
    response = error.get_response()  # keeps headers, such as Allow on a 405
    response.data = app.json.dumps({"error": error.description})
    response.content_type = "application/json"
    return response

@app.errorhandler(ConnectionFailure)
def database_unavailable(error):
    """
    MongoDB is not running or can't be reached
    """
    app.logger.error("MongoDB connection failed: %s", error)
    return make_response(jsonify(
        {"error": "the database is not available, try again later"}), 503)

@app.route("/")
def index():
    return "Knight is running"

if __name__ == "__main__":
    app.run(debug=True)
