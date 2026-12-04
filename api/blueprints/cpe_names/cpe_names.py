"""CISA's name for software that a CPE name writes another way, such as
fortinet:fortios for Fortinet FortiOS. Only used to suggest names: matching
still goes by vendor and product, or by the CPE names in a record
"""
import re
from datetime import datetime
from flask import Blueprint, abort, g, jsonify, make_response, request, url_for
from pymongo.errors import DuplicateKeyError
from blueprints.assets.assets import exactly
from cpe import cpe_name
from decorators import admin_required, jwt_required
from globals import db
from validation import check_names, page_reply, read_page, to_cpe, to_line

cpe_names_bp = Blueprint("cpe_names_bp", __name__)
cpe_names = db.cpe_names
vulnerabilities = db.vulnerabilities

ALL_NAMES = "/cpe-names"
ONE_NAME = "/cpe-names/<path:cpe>"  # path, as the older cpe:/ form has a /
HIDDEN = {"_id": 0}  # the CPE name is the ID


def link_to(cpe):
    """Full URL of a CPE name"""
    return url_for("cpe_names_bp.show_one_cpe_name", cpe=cpe, _external=True)


def to_key(text):
    """vendor:product from any form of CPE name, or 400"""
    return cpe_name(to_cpe("cpe", text))


@cpe_names_bp.route(ALL_NAMES, methods=["GET"])
def show_all_cpe_names():
    check_names(request.args, ["page", "page_size", "search"], "parameter")
    page, page_size = read_page(request.args)
    query = {}
    if "search" in request.args:
        # anywhere in the CPE name or in CISA's vendor or product
        text = re.escape(to_line("search", request.args["search"], 100))
        contains = {"$regex": text, "$options": "i"}
        query["$or"] = [{"cpe": contains}, {"vendor": contains},
                        {"product": contains}]
    total = cpe_names.count_documents(query)
    found = (cpe_names.find(query, HIDDEN).sort("cpe", 1)
             .skip((page - 1) * page_size).limit(page_size))
    return make_response(jsonify(
        page_reply(page, page_size, total, list(found))), 200)


@cpe_names_bp.route(ONE_NAME, methods=["GET"])
def show_one_cpe_name(cpe):
    key = to_key(cpe)
    found = cpe_names.find_one({"cpe": key}, HIDDEN)
    if found is None:
        abort(404, f"Knight does not know CISA's name for {key}")
    return make_response(jsonify(found), 200)


@cpe_names_bp.route(ALL_NAMES, methods=["POST"])
@jwt_required
@admin_required
def add_cpe_name():
    form = request.form
    check_names(form, ["cpe", "vendor", "product"], "field")
    key = to_key(form.get("cpe"))
    vendor = to_line("vendor", form.get("vendor"), 200)
    product = to_line("product", form.get("product"), 200)
    # saves CISA's spelling, so log4j2 is saved as Log4j2
    match = vulnerabilities.find_one(
        {"vendor": exactly(vendor), "product": exactly(product)},
        {"vendor": 1, "product": 1})
    if match is None:
        abort(400, f"no vulnerability has vendor {vendor} and product "
                   f"{product}")
    try:
        cpe_names.insert_one({
            "cpe": key,
            "vendor": match["vendor"],
            "product": match["product"],
            "source": "admin",  # the import keeps these
            "added_by": g.user["username"],
            "added_on": datetime.now(),
        })
    except DuplicateKeyError:
        abort(409, f"{key} already has a CISA name: delete it first")
    return make_response(jsonify({"url": link_to(key)}), 201)


@cpe_names_bp.route(ONE_NAME, methods=["DELETE"])
@jwt_required
@admin_required
def delete_cpe_name(cpe):
    key = to_key(cpe)
    result = cpe_names.delete_one({"cpe": key})
    if result.deleted_count == 0:
        abort(404, f"Knight does not know CISA's name for {key}")
    return make_response("", 204)
