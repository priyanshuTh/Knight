"""Endpoints that read the vulnerabilities collection."""
import math
import re

from flask import Blueprint, jsonify, make_response, request

from globals import db

vulnerabilities_bp = Blueprint("vulnerabilities_bp", __name__)
vulnerabilities = db.vulnerabilities

CVE_PATTERN = re.compile(r"CVE-\d{4}-\d{4,}")
# The list leaves out the long parts. GET one shows everything.
LEAVE_OUT = {"affected": 0, "references": 0, "notes": 0}


@vulnerabilities_bp.route("/vulnerabilities", methods=["GET"])
def show_all_vulnerabilities():
    page = request.args.get("page", "1")
    page_size = request.args.get("page_size", "10")
    if not page.isdigit() or not page_size.isdigit():
        return make_response(jsonify(
            {"error": "page and page_size must be whole numbers"}), 400)
    page, page_size = int(page), int(page_size)
    if page < 1 or not 1 <= page_size <= 100:
        return make_response(jsonify(
            {"error": "page must be 1 or more, and page_size 1 to 100"}), 400)

    total = vulnerabilities.count_documents({})
    results = (vulnerabilities.find({}, LEAVE_OUT)
               .sort([("date_added", -1), ("cve_id", 1)])
               .skip((page - 1) * page_size)
               .limit(page_size))
    return make_response(jsonify({
        "page": page,
        "page_size": page_size,
        "pages": math.ceil(total / page_size),
        "total": total,
        "results": list(results),
    }), 200)


@vulnerabilities_bp.route("/vulnerabilities/<cve_id>", methods=["GET"])
def show_one_vulnerability(cve_id):
    cve_id = cve_id.upper()
    if not CVE_PATTERN.fullmatch(cve_id):
        return make_response(jsonify(
            {"error": "a CVE ID looks like CVE-2021-44228"}), 400)
    vulnerability = vulnerabilities.find_one({"cve_id": cve_id})
    if vulnerability is None:
        return make_response(jsonify(
            {"error": f"{cve_id} is not in the catalogue"}), 404)
    return make_response(jsonify(vulnerability), 200)
