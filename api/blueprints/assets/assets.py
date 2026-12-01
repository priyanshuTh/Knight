"""Endpoints for the software each user runs"""
import re
from datetime import datetime
from bson import ObjectId
from flask import Blueprint, abort, g, jsonify, make_response, request, url_for
from cpe import cpe_name, parse_cpe
from decorators import jwt_required
from globals import db
from validation import (check_names, check_object_id, to_bool, to_cpe, to_importance, to_line)

assets_bp = Blueprint("assets_bp", __name__)
users = db.users
vulnerabilities = db.vulnerabilities

ALL_ASSETS = "/users/me/assets"
ONE_ASSET = "/users/me/assets/<asset_id>"
CHANGEABLE = ["version", "importance", "internet_facing", "cpe"]


def link_to(asset_id):
    """Full URL of an asset."""
    return url_for("assets_bp.show_one_asset", asset_id=asset_id,
                   _external=True)


def exactly(text):
    """Case-insensitive exact match."""
    return {"$regex": f"^{re.escape(text)}$", "$options": "i"}


def catalogue_spelling(vendor, product):
    """Use the catalogue spelling, e.g. log4j2 -> Log4j2"""
    match = vulnerabilities.find_one(
        {"vendor": exactly(vendor), "product": exactly(product)},
        {"vendor": 1, "product": 1})
    if match is None:
        # if not in the catalogue it will keep it as typed
        return vendor, product
    return match["vendor"], match["product"]


def same_software(vendor, product):
    """Matches an asset with this vendor and product, ignoring capitals"""
    return {"$elemMatch": {"vendor": exactly(vendor),
                           "product": exactly(product)}}


def known_query(vendor, product, cpe):
    """The vulnerabilities of some software, by vendor and product
    ignoring capitals, or by CPE name, the way the exposure report matches
    """
    by_name = {"vendor": exactly(vendor), "product": exactly(product)}
    name = cpe_name(cpe)
    return {"$or": [by_name, {"cpes": name}]} if name else by_name


def runs_software(vulnerability):
    """True if one of assets matches vulnerability, by name or CPE
    Used by fixed
    """
    user = users.find_one({"_id": g.user["_id"]}, {"assets": 1}) or {}
    name = (str(vulnerability.get("vendor")).lower(),
            str(vulnerability.get("product")).lower())
    cpes = vulnerability.get("cpes") or []
    return any((asset["vendor"].lower(), asset["product"].lower()) == name
               or cpe_name(asset.get("cpe")) in cpes
               for asset in user.get("assets", []))


def find_asset(asset_id):
    """Get one of assets or 404"""
    user = users.find_one({"_id": g.user["_id"], "assets._id": asset_id},
                          {"_id": 0, "assets.$": 1})
    if user is None:
        abort(404, f"you have no asset {asset_id}")
    return user["assets"][0]


@assets_bp.route(ALL_ASSETS, methods=["GET"])
@jwt_required
def show_all_assets():
    user = users.find_one({"_id": g.user["_id"]}, {"assets": 1}) or {}
    return make_response(jsonify(user.get("assets", [])), 200)


@assets_bp.route(ALL_ASSETS, methods=["POST"])
@jwt_required
def add_asset():
    form = request.form
    check_names(form, ["vendor", "product"] + CHANGEABLE, "field")
    vendor, product = catalogue_spelling(
        to_line("vendor", form.get("vendor"), 200),
        to_line("product", form.get("product"), 200))
    cpe = to_cpe("cpe", form["cpe"]) if "cpe" in form else None
    version = (to_line("version", form["version"], 50)
               if "version" in form else None)
    if version is None and cpe:
        version = parse_cpe(cpe)[1]  # e.g. 2.14.1, None if it has none
    asset = {
        "_id": ObjectId(),
        "vendor": vendor,
        "product": product,
        "version": version,
        "cpe": cpe,
        "importance": to_importance(form.get("importance", "2")),
        "internet_facing": to_bool("internet_facing",
                                   form.get("internet_facing", "false")),
        "added_on": datetime.now(),
    }
    # check and add in one step, so two requests at the same moment
    # cannot both add it: the push only happens if no asset matches
    result = users.update_one(
        {"_id": g.user["_id"],
         "assets": {"$not": same_software(vendor, product)}},
        {"$push": {"assets": asset}})
    if result.matched_count == 0:
        abort(409, f"you already have {vendor} {product}")
    known = vulnerabilities.count_documents(known_query(vendor, product, cpe))
    return make_response(jsonify({
        "url": link_to(asset["_id"]),
        "vendor": vendor,
        "product": product,
        "known_vulnerabilities": known,
    }), 201)


@assets_bp.route(ONE_ASSET, methods=["GET"])
@jwt_required
def show_one_asset(asset_id):
    asset = find_asset(check_object_id("an asset ID", asset_id))
    return make_response(jsonify(asset), 200)


@assets_bp.route(ONE_ASSET, methods=["PUT"])
@jwt_required
def edit_asset(asset_id):
    asset_id = check_object_id("an asset ID", asset_id)
    find_asset(asset_id)
    form = request.form
    check_names(form, CHANGEABLE, "field")
    changes = {}
    if "version" in form:
        changes["assets.$.version"] = to_line("version", form["version"], 50)
    if "importance" in form:
        changes["assets.$.importance"] = to_importance(form["importance"])
    if "internet_facing" in form:
        changes["assets.$.internet_facing"] = to_bool(
            "internet_facing", form["internet_facing"])
    if "cpe" in form:
        cpe = to_cpe("cpe", form["cpe"])
        changes["assets.$.cpe"] = cpe
        # as when adding: the CPE's version is used if no version is sent,
        # and the stored one stays if the CPE has none
        cpe_version = parse_cpe(cpe)[1]
        if "version" not in form and cpe_version:
            changes["assets.$.version"] = cpe_version
    if not changes:
        abort(400, "send at least one field to change")
    result = users.update_one({"_id": g.user["_id"], "assets._id": asset_id},
                              {"$set": changes})
    if result.matched_count == 0:  # deleted by another request
        abort(404, f"you have no asset {asset_id}")
    return make_response(jsonify({"url": link_to(asset_id)}), 200)


@assets_bp.route(ONE_ASSET, methods=["DELETE"])
@jwt_required
def delete_asset(asset_id):
    asset_id = check_object_id("an asset ID", asset_id)
    result = users.update_one({"_id": g.user["_id"], "assets._id": asset_id},
                              {"$pull": {"assets": {"_id": asset_id}}})
    if result.matched_count == 0:
        abort(404, f"you have no asset {asset_id}")
    # it alerts are about software it no longer run
    db.alerts.delete_many({"user_id": g.user["_id"], "asset_id": asset_id})
    return make_response("", 204)
