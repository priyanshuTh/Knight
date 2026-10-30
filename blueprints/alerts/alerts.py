"""Alerts: new vulnerabilities in my software, made by the import"""
from flask import Blueprint, abort, g, jsonify, make_response, request

from decorators import jwt_required
from globals import db
from validation import check_names, check_object_id, page_reply, read_page

alerts_bp = Blueprint("alerts_bp", __name__)
alerts = db.alerts

ALL_ALERTS = "/users/me/alerts"
ONE_ALERT = "/users/me/alerts/<alert_id>"


@alerts_bp.route(ALL_ALERTS, methods=["GET"])
@jwt_required
def show_alerts():
    check_names(request.args, ["page", "page_size"], "parameter")
    page, page_size = read_page(request.args)
    mine = {"user_id": g.user["_id"]}
    total = alerts.count_documents(mine)
    found = (alerts.find(mine, {"user_id": 0})
             .sort([("created_at", -1), ("_id", -1)])  # newest first
             .skip((page - 1) * page_size).limit(page_size))
    return make_response(jsonify(
        page_reply(page, page_size, total, list(found))), 200)


@alerts_bp.route(ONE_ALERT, methods=["DELETE"])
@jwt_required
def dismiss_alert(alert_id):
    alert_id = check_object_id("an alert ID", alert_id)
    result = alerts.delete_one({"_id": alert_id, "user_id": g.user["_id"]})
    if result.deleted_count == 0:
        abort(404, f"you have no alert {alert_id}")
    return make_response("", 204)


@alerts_bp.route(ALL_ALERTS, methods=["DELETE"])
@jwt_required
def clear_alerts():
    alerts.delete_many({"user_id": g.user["_id"]})
    return make_response("", 204)
