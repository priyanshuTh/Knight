"""user list of fixed vulnerabilities"""
from datetime import datetime

from flask import Blueprint, abort, g, jsonify, make_response

from decorators import jwt_required
from globals import db
from validation import check_cve_id

fixed_bp = Blueprint("fixed_bp", __name__)
users = db.users
vulnerabilities = db.vulnerabilities

ONE_FIX = "/users/me/fixed/<cve_id>"


def check_affects_me(cve_id):
    """404 if unknown, 400 if it does not affect any of my assets"""
    vulnerability = vulnerabilities.find_one({"cve_id": cve_id},
                                             {"vendor": 1, "product": 1})
    if vulnerability is None:
        abort(404, f"{cve_id} is not in the catalogue")
    mine = {"_id": g.user["_id"],
            "assets": {"$elemMatch": {"vendor": vulnerability["vendor"],
                                      "product": vulnerability["product"]}}}
    if users.find_one(mine) is None:
        abort(400, f"{cve_id} does not affect any of your software")


@fixed_bp.route("/users/me/fixed", methods=["GET"])
@jwt_required
def show_fixed():
    user = users.find_one({"_id": g.user["_id"]}, {"fixed": 1})
    return make_response(jsonify(user["fixed"]), 200)


@fixed_bp.route(ONE_FIX, methods=["PUT"])
@jwt_required
def mark_fixed(cve_id):
    cve_id = check_cve_id(cve_id)
    check_affects_me(cve_id)
    # $ne stops the same CVE being added twice,
    # a second call just returns 200
    result = users.update_one(
        {"_id": g.user["_id"], "fixed.cve_id": {"$ne": cve_id}},
        {"$push": {"fixed": {"cve_id": cve_id, "fixed_on": datetime.now()}}})
    if result.modified_count == 0:
        return make_response(jsonify(
            {"message": f"{cve_id} was already marked as fixed"}), 200)
    return make_response(jsonify(
        {"message": f"{cve_id} is marked as fixed"}), 201)


@fixed_bp.route(ONE_FIX, methods=["DELETE"])
@jwt_required
def unmark_fixed(cve_id):
    cve_id = check_cve_id(cve_id)
    result = users.update_one({"_id": g.user["_id"], "fixed.cve_id": cve_id},
                              {"$pull": {"fixed": {"cve_id": cve_id}}})
    if result.matched_count == 0:
        abort(404, f"{cve_id} is not on your fixed list")
    return make_response("", 204)
