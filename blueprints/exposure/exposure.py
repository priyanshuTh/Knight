"""Exposure report: which KEV entries affect software"""
from flask import Blueprint, g, jsonify, make_response, request
from cpe import cpe_name
from decorators import jwt_required
from globals import db
from validation import (check_names, page_reply, read_page, to_bool,
                        to_choice, to_list, to_number)
from versions import major_version, version_key

exposure_bp = Blueprint("exposure_bp", __name__)
users = db.users

PARAMETERS = ["page", "page_size", "min_priority", "ransomware", "fixed",
              "overdue", "version_status"]
# the same three words as CVE records use
VERSION_STATUSES = ["affected", "unaffected", "unknown"]
# Cyber Essentials: CVSS 7+ has to be fixed within 14 days
SERIOUS_SCORE = 7
DAYS_TO_FIX = 14
EPSS_POINTS = 3  # EPSS is 0 to 1, so it adds up to 3, as ransomware does
# 10 CVSS + 3 ransomware + 3 EPSS + 2 internet facing + 3 importance
HIGHEST_PRIORITY = 21


def build_filter(args):
    """Filters applied to the rows after they are built"""
    conditions = {}
    if "min_priority" in args:
        conditions["priority"] = {
            "$gte": to_number("min_priority", args["min_priority"], 0,
                              HIGHEST_PRIORITY)}
    if "ransomware" in args:
        conditions["match.ransomware_use"] = to_bool("ransomware",
                                                     args["ransomware"])
    if "fixed" in args:
        conditions["is_fixed"] = to_bool("fixed", args["fixed"])
    if "overdue" in args:
        conditions["is_overdue"] = to_bool("overdue", args["overdue"])
    if "version_status" in args:
        conditions["version_status"] = {"$in": [
            to_choice("version_status", status.lower(), VERSION_STATUSES)
            for status in to_list("version_status", args["version_status"])]}
    return conditions


def my_assets(user_id):
    """each with the sort key and first number of its version,
    and the vendor:product of its CPE name
    """
    user = users.find_one({"_id": user_id}, {"assets": 1}) or {}
    assets = user.get("assets", [])
    for asset in assets:
        asset["version_key"] = version_key(asset.get("version"))
        asset["version_major"] = major_version(asset["version_key"])
        asset["cpe_name"] = cpe_name(asset.get("cpe"))
    return assets


def same_name():
    """True if a vulnerability has the asset vendor and product,
    ignoring capitals: CISA spells some products two ways (Drupal core /
    Drupal Core)
    """
    return {"$and": [
        {"$eq": [{"$toLower": "$vendor"}, "$$vendor"]},
        {"$eq": [{"$toLower": "$product"}, "$$product"]},
    ]}


def in_a_range():
    """True if the asset version is inside one of the CVE ranges"""
    return {"$anyElementTrue": [{"$map": {
        "input": "$match.version_check.ranges",
        "as": "range",
        # None is an open end
        "in": {"$and": [
            {"$or": [{"$not": ["$$range.from"]},
                     {"$lte": ["$$range.from", "$assets.version_key"]}]},
            {"$or": [{"$not": ["$$range.before"]},
                     {"$lt": ["$assets.version_key", "$$range.before"]}]},
        ]},
    }}]}


def exposure_pipeline(user_id, assets, conditions):
    """Aggregation pipeline for the exposure report
    assets come from my_assets(), as MongoDB can not make the version keys
    """
    return [
        # logged-in user
        {"$match": {"_id": user_id}},

        # my assets with their version keys
        {"$set": {"assets": {"$literal": assets}}},

        # one doc per asset
        {"$unwind": "$assets"},

        # join vulnerabilities on vendor + product, or on the asset CPE
        # name being one the CVE record lists
        {"$lookup": {
            "from": "vulnerabilities",
            "let": {"vendor": {"$toLower": "$assets.vendor"},
                    "product": {"$toLower": "$assets.product"},
                    "cpe": "$assets.cpe_name"},
            "pipeline": [
                {"$match": {"$expr": {"$or": [
                    same_name(),
                    {"$in": ["$$cpe", {"$ifNull": ["$cpes", []]}]},
                ]}}},
                # says how it matched, the name first
                {"$set": {"matched_by": {
                    "$cond": [same_name(), "name", "cpe"]}}},
            ],
            "as": "match",
        }},

        # one doc per asset/vulnerability pair
        {"$unwind": "$match"},

        # does the CVE record say my version is affected? The alerts use
        # the same rule in Python, versions.version_status()
        {"$addFields": {"version_status": {"$switch": {
            "branches": [
                # no version, or no ranges that could be read
                {"case": {"$or": [{"$not": ["$assets.version_key"]},
                                  {"$not": ["$match.version_check"]}]},
                 "then": "unknown"},
                {"case": in_a_range(), "then": "affected"},
                # only if the record uses the same first number, so a
                # different numbering such as Exchange 2019 is not misread
                {"case": {"$and": [
                    "$match.version_check.complete",
                    {"$in": ["$assets.version_major",
                             "$match.version_check.majors"]},
                ]}, "then": "unaffected"},
            ],
            "default": "unknown",
        }}}},

        # priority, fixed flag and days open
        {"$addFields": {
            # one decimal place, so 9.8 + 2.7 is 12.5 not 12.500000000000002
            "priority": {"$round": [{"$add": [
                {"$ifNull": ["$match.cvss.base_score", 0]},
                {"$cond": ["$match.ransomware_use", 3, 0]},
                {"$multiply": [{"$ifNull": ["$match.epss.score", 0]},
                               EPSS_POINTS]},
                {"$cond": ["$assets.internet_facing", 2, 0]},
                "$assets.importance",
            ]}, 1]},
            "is_fixed": {"$in": ["$match.cve_id",
                                 {"$ifNull": ["$fixed.cve_id", []]}]},
            "days_open": {"$dateDiff": {
                # count from later of the listed date and
                # date the asset was added
                "startDate": {"$max": ["$match.date_added",
                                       "$assets.added_on"]},
                "endDate": "$$NOW",
                "unit": "day",
            }},
        }},

        # overdue = not fixed, CVSS 7+, open over 14 days and version
        # is not known to be safe
        {"$addFields": {
            "is_unaffected": {"$eq": ["$version_status", "unaffected"]},
            "is_overdue": {"$and": [
                {"$not": ["$is_fixed"]},
                {"$gte": ["$match.cvss.base_score", SERIOUS_SCORE]},
                {"$gt": ["$days_open", DAYS_TO_FIX]},
                {"$ne": ["$version_status", "unaffected"]},
            ]},
        }},

        # query string filters
        {"$match": conditions},

        # unfixed first, unaffected versions after the rest, then highest
        # priority
        {"$sort": {"is_fixed": 1, "is_unaffected": 1, "priority": -1,
                   "match.cve_id": 1}},

        # fields to return
        {"$project": {
            "_id": 0,
            "cve_id": "$match.cve_id",
            "name": "$match.name",
            "vendor": "$assets.vendor",
            "product": "$assets.product",
            "version": "$assets.version",
            "asset_id": "$assets._id",
            "matched_by": "$match.matched_by",
            "version_status": "$version_status",
            "priority": "$priority",
            "fixed": "$is_fixed",
            "overdue": "$is_overdue",
            "days_open": "$days_open",
            "cvss": "$match.cvss.base_score",
            "epss": "$match.epss.score",
            "ransomware_use": "$match.ransomware_use",
            "internet_facing": "$assets.internet_facing",
            "importance": "$assets.importance",
            "date_added": "$match.date_added",
            "required_action": "$match.required_action",
        }},
    ]


@exposure_bp.route("/users/me/exposure", methods=["GET"])
@jwt_required
def show_exposure():
    check_names(request.args, PARAMETERS, "parameter")
    page, page_size = read_page(request.args)
    pipeline = exposure_pipeline(g.user["_id"], my_assets(g.user["_id"]),
                                 build_filter(request.args))

    # total and page in one query
    pipeline.append({"$facet": {
        "total": [{"$count": "count"}],
        "results": [{"$skip": (page - 1) * page_size}, {"$limit": page_size}],
    }})
    answer = list(users.aggregate(pipeline))[0]
    total = answer["total"][0]["count"] if answer["total"] else 0
    return make_response(jsonify(
        page_reply(page, page_size, total, answer["results"])), 200)
