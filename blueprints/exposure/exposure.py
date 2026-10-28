"""Exposure report: which KEV entries affect my software."""
from flask import Blueprint, g, jsonify, make_response, request

from decorators import jwt_required
from globals import db
from validation import check_names, page_reply, read_page, to_bool, to_number

exposure_bp = Blueprint("exposure_bp", __name__)
users = db.users

PARAMETERS = ["page", "page_size", "min_priority", "ransomware", "fixed",
              "overdue"]
# Cyber Essentials: CVSS 7+ has to be fixed within 14 days
SERIOUS_SCORE = 7
DAYS_TO_FIX = 14


def build_filter(args):
    """Filters applied to the rows after they are built."""
    conditions = {}
    if "min_priority" in args:
        conditions["priority"] = {
            "$gte": to_number("min_priority", args["min_priority"], 0, 18)}
    if "ransomware" in args:
        conditions["match.ransomware_use"] = to_bool("ransomware",
                                                     args["ransomware"])
    if "fixed" in args:
        conditions["is_fixed"] = to_bool("fixed", args["fixed"])
    if "overdue" in args:
        conditions["is_overdue"] = to_bool("overdue", args["overdue"])
    return conditions


def exposure_pipeline(user_id, conditions):
    """Aggregation pipeline for the exposure report."""
    return [
        # logged-in user
        {"$match": {"_id": user_id}},

        # one doc per asset
        {"$unwind": "$assets"},

        # join vulnerabilities on vendor + product, ignoring capitals:
        # CISA spells some products two ways (Drupal core / Drupal Core)
        {"$lookup": {
            "from": "vulnerabilities",
            "let": {"vendor": {"$toLower": "$assets.vendor"},
                    "product": {"$toLower": "$assets.product"}},
            "pipeline": [
                {"$match": {"$expr": {"$and": [
                    {"$eq": [{"$toLower": "$vendor"}, "$$vendor"]},
                    {"$eq": [{"$toLower": "$product"}, "$$product"]},
                ]}}},
            ],
            "as": "match",
        }},

        # one doc per asset/vulnerability pair
        {"$unwind": "$match"},

        # priority, fixed flag and days open
        {"$addFields": {
            "priority": {"$add": [
                {"$ifNull": ["$match.cvss.base_score", 0]},
                {"$cond": ["$match.ransomware_use", 3, 0]},
                {"$cond": ["$assets.internet_facing", 2, 0]},
                "$assets.importance",
            ]},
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

        # overdue = not fixed, CVSS 7+ and open over 14 days
        {"$addFields": {
            "is_overdue": {"$and": [
                {"$not": ["$is_fixed"]},
                {"$gte": ["$match.cvss.base_score", SERIOUS_SCORE]},
                {"$gt": ["$days_open", DAYS_TO_FIX]},
            ]},
        }},

        # query string filters
        {"$match": conditions},

        # unfixed first, then highest priority
        {"$sort": {"is_fixed": 1, "priority": -1, "match.cve_id": 1}},

        # fields to return
        {"$project": {
            "_id": 0,
            "cve_id": "$match.cve_id",
            "name": "$match.name",
            "vendor": "$assets.vendor",
            "product": "$assets.product",
            "asset_id": "$assets._id",
            "priority": "$priority",
            "fixed": "$is_fixed",
            "overdue": "$is_overdue",
            "days_open": "$days_open",
            "cvss": "$match.cvss.base_score",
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
    pipeline = exposure_pipeline(g.user["_id"], build_filter(request.args))

    # total and page in one query
    pipeline.append({"$facet": {
        "total": [{"$count": "count"}],
        "results": [{"$skip": (page - 1) * page_size}, {"$limit": page_size}],
    }})
    answer = list(users.aggregate(pipeline))[0]
    total = answer["total"][0]["count"] if answer["total"] else 0
    return make_response(jsonify(
        page_reply(page, page_size, total, answer["results"])), 200)
