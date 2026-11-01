"""Vulnerability endpoints: list, search, filters and CRUD"""
import re
from datetime import datetime

from flask import Blueprint, abort, jsonify, make_response, request, url_for
from pymongo.errors import DuplicateKeyError

from cpe import cpe_name
from decorators import admin_required, jwt_required
from globals import db
from validation import (check_cve_id, check_names, page_reply, read_page,
                        to_bool, to_choice, to_cpe, to_cwes, to_date,
                        to_list, to_score, to_severities, to_text)

vulnerabilities_bp = Blueprint("vulnerabilities_bp", __name__)
vulnerabilities = db.vulnerabilities

# version keys are only for the exposure report
HIDDEN = {"version_check": 0}
# big arrays are left out of the list GET one returns everything
LEAVE_OUT = {"affected": 0, "references": 0, "notes": 0, "cpes": 0,
             **HIDDEN}
PARAMETERS = ["page", "page_size", "vendor", "product", "ransomware",
              "severity", "cwe", "min_cvss", "max_cvss", "from", "to", "q",
              "sort", "order", "forensic", "cpe"]
SORTS = {"date_added": "date_added", "date_published": "date_published",
         "cvss": "cvss.base_score", "vendor": "vendor", "cve_id": "cve_id"}


def not_in_catalogue(cve_id):
    """The 404 for a CVE ID Knight doesn't have, used by notes and fixed"""
    abort(404, f"{cve_id} is not in the catalogue")


def find_vulnerability(cve_id, fields=None):
    """Get one vulnerability, only the given fields if any, or 404"""
    vulnerability = vulnerabilities.find_one({"cve_id": cve_id}, fields)
    if vulnerability is None:
        not_in_catalogue(cve_id)
    return vulnerability


def between(args, low_name, high_name, convert):
    """Build a $gte/$lte range from two parameters."""
    limits = {}
    if low_name in args:
        limits["$gte"] = convert(low_name, args[low_name])
    if high_name in args:
        limits["$lte"] = convert(high_name, args[high_name])
    if len(limits) == 2 and limits["$gte"] > limits["$lte"]:
        abort(400, f"{low_name} must not be more than {high_name}")
    return limits


def build_filter(args):
    """Build the MongoDB query from the query string."""
    query = {}
    if "vendor" in args:
        query["vendor"] = {"$in": to_list("vendor", args["vendor"])}
    if "product" in args:
        product = to_text("product", args["product"], 200)
        query["product"] = {"$regex": re.escape(product), "$options": "i"}
    if "ransomware" in args:
        query["ransomware_use"] = to_bool("ransomware", args["ransomware"])
    if "forensic" in args:
        query["forensic_triage"] = to_bool("forensic", args["forensic"])
    if "severity" in args:
        query["cvss.severity"] = {"$in": to_severities(args["severity"])}
    if "cwe" in args:
        query["cwes"] = {"$in": to_cwes("cwe", args["cwe"])}
    if "cpe" in args:
        # records that list this vendor:product, whatever CISA calls it
        query["cpes"] = cpe_name(to_cpe("cpe", args["cpe"]))
    scores = between(args, "min_cvss", "max_cvss", to_score)
    if scores:
        query["cvss.base_score"] = scores
    dates = between(args, "from", "to", to_date)
    if dates:
        query["date_added"] = dates
    if "q" in args:
        query["$text"] = {"$search": to_text("q", args["q"], 200)}
    return query


def read_sort(args):
    """Sort order. A text search sorts by relevance by default."""
    order = to_choice("order", args.get("order", "desc"), ["asc", "desc"])
    if "q" in args and "sort" not in args:
        return [("score", {"$meta": "textScore"}), ("cve_id", 1)]
    sort = to_choice("sort", args.get("sort", "date_added"), list(SORTS))
    direction = 1 if order == "asc" else -1
    return [(SORTS[sort], direction), ("cve_id", 1)]


@vulnerabilities_bp.route("/vulnerabilities", methods=["GET"])
def show_all_vulnerabilities():
    check_names(request.args, PARAMETERS, "parameter")
    page, page_size = read_page(request.args)
    query = build_filter(request.args)
    order_by = read_sort(request.args)
    fields = dict(LEAVE_OUT)  # copy do not change LEAVE_OUT
    if "q" in request.args:
        fields["score"] = {"$meta": "textScore"}  # relevance score

    total = vulnerabilities.count_documents(query)
    results = (vulnerabilities.find(query, fields)
               .sort(order_by)
               .skip((page - 1) * page_size)
               .limit(page_size))
    return make_response(jsonify(
        page_reply(page, page_size, total, list(results))), 200)


@vulnerabilities_bp.route("/vulnerabilities/<cve_id>", methods=["GET"])
def show_one_vulnerability(cve_id):
    vulnerability = find_vulnerability(check_cve_id(cve_id), HIDDEN)
    return make_response(jsonify(vulnerability), 200)


# form fields for POST and PUT
REQUIRED = ["cve_id", "vendor", "product", "name", "description"]
OPTIONAL = ["required_action", "date_added", "due_date", "ransomware_use",
            "cwes", "cvss_score"]
LONGEST = {"vendor": 200, "product": 200, "name": 200,
           "description": 2000, "required_action": 2000}
# the stored fields PUT can change, so the ones that can be marked edited
EDITABLE = ["vendor", "product", "name", "description", "required_action",
            "date_added", "due_date", "ransomware_use", "cwes", "cvss"]


def severity_of(score):
    """CVSS severity for a score, the same bands in v3 and v4.0"""
    if score >= 9:
        return "CRITICAL"
    if score >= 7:
        return "HIGH"
    if score >= 4:
        return "MEDIUM"
    if score > 0:
        return "LOW"
    return "NONE"


def read_form(form, creating):
    """Validate the form and return the fields to save."""
    check_names(form, REQUIRED + OPTIONAL, "field")
    if creating:
        missing = [name for name in REQUIRED if name not in form]
        if missing:
            abort(400, "these fields are missing: " + ", ".join(missing))
    elif "cve_id" in form:
        abort(400, "cve_id cannot be changed")

    fields = {}
    for name, longest in LONGEST.items():
        if name in form:
            fields[name] = to_text(name, form[name], longest)
    for name in ["date_added", "due_date"]:
        if name in form:
            fields[name] = to_date(name, form[name])
    if "ransomware_use" in form:
        fields["ransomware_use"] = to_bool("ransomware_use",
                                           form["ransomware_use"])
    if "cwes" in form:
        fields["cwes"] = to_cwes("cwes", form["cwes"])
    if "cvss_score" in form:
        # CVSS scores have one decimal place, like the imported ones
        score = round(to_score("cvss_score", form["cvss_score"]), 1)
        fields["cvss"] = {"base_score": score,
                          "severity": severity_of(score),
                          "vector": None,
                          "version": None}
    return fields


def link_to(cve_id):
    """URL of a vulnerability"""
    return url_for("vulnerabilities_bp.show_one_vulnerability",
                   cve_id=cve_id, _external=True)


@vulnerabilities_bp.route("/vulnerabilities", methods=["POST"])
@jwt_required
@admin_required
def add_vulnerability():
    fields = read_form(request.form, creating=True)
    cve_id = check_cve_id(request.form["cve_id"])
    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    document = {
        "cve_id": cve_id,
        "vendor": fields["vendor"],
        "product": fields["product"],
        "name": fields["name"],
        "description": fields["description"],
        "required_action": fields.get("required_action", ""),
        "date_added": fields.get("date_added", today),
        "due_date": fields.get("due_date"),
        "ransomware_use": fields.get("ransomware_use", False),
        "forensic_triage": False,
        "cwes": fields.get("cwes", []),
        "sources": [],
        "notes": [],
        "cvss": fields.get("cvss"),
        "affected": [],
        "references": [],
        "date_published": None,
        "epss": None,
        "cpes": [],
    }
    try:
        vulnerabilities.insert_one(document)
    except DuplicateKeyError:
        abort(409, f"{cve_id} is already in the catalogue")
    return make_response(jsonify({"url": link_to(cve_id)}), 201)


@vulnerabilities_bp.route("/vulnerabilities/<cve_id>", methods=["PUT"])
@jwt_required
@admin_required
def edit_vulnerability(cve_id):
    cve_id = check_cve_id(cve_id)
    fields = read_form(request.form, creating=False)
    if not fields:
        abort(400, "send at least one field to change")
    # edited_fields tells an import to keep the admin's values
    result = vulnerabilities.update_one({"cve_id": cve_id}, {
        "$set": fields,
        "$addToSet": {"edited_fields": {"$each": list(fields)}},
    })
    if result.matched_count == 0:
        not_in_catalogue(cve_id)
    return make_response(jsonify({"url": link_to(cve_id)}), 200)


@vulnerabilities_bp.route("/vulnerabilities/<cve_id>/edited/<field>",
                          methods=["DELETE"])
@jwt_required
@admin_required
def forget_edit(cve_id, field):
    """Unmark an edited field, so the next import puts CISA's value back"""
    cve_id = check_cve_id(cve_id)
    to_choice("field", field, EDITABLE)
    result = vulnerabilities.update_one(
        {"cve_id": cve_id, "edited_fields": field},
        {"$pull": {"edited_fields": field}})
    if result.matched_count == 0:
        find_vulnerability(cve_id, {"_id": 1})  # 404 if there is no such CVE
        abort(404, f"{field} of {cve_id} has not been edited")
    return make_response("", 204)


@vulnerabilities_bp.route("/vulnerabilities/<cve_id>", methods=["DELETE"])
@jwt_required
@admin_required
def delete_vulnerability(cve_id):
    cve_id = check_cve_id(cve_id)
    result = vulnerabilities.delete_one({"cve_id": cve_id})
    if result.deleted_count == 0:
        not_in_catalogue(cve_id)
    db.alerts.delete_many({"cve_id": cve_id})
    return make_response("", 204)


@vulnerabilities_bp.route("/vulnerabilities/<cve_id>/references",
                          methods=["GET"])
def show_references(cve_id):
    vulnerability = find_vulnerability(check_cve_id(cve_id),
                                       {"references": 1})
    return make_response(jsonify(vulnerability.get("references", [])), 200)
