"""Catalogue reports, built with aggregation pipelines"""
from flask import Blueprint, jsonify, make_response, request

from globals import db
from validation import check_names, to_whole_number

stats_bp = Blueprint("stats_bp", __name__)
vulnerabilities = db.vulnerabilities

# each bucket includes its lower bound but not the upper one
SEVERITY_BOUNDARIES = [0, 4, 7, 9, 10.1]
SEVERITY_NAMES = {0: "low", 4: "medium", 7: "high", 9: "critical"}


def read_top(args):
    """Read top, default 10."""
    check_names(args, ["top"], "parameter")
    return to_whole_number("top", args.get("top", "10"), 1, 100)


def first(rows, field, empty):
    """Field from the first row or a default if there are no rows"""
    return rows[0][field] if rows else empty


@stats_bp.route("/stats/vendors", methods=["GET"])
def vendors_report():
    """Vendors with the most entries"""
    pipeline = [
        {"$group": {"_id": "$vendor", "count": {"$sum": 1}}},
        {"$sort": {"count": -1, "_id": 1}},
        {"$limit": read_top(request.args)},
        {"$project": {"_id": 0, "vendor": "$_id", "count": "$count"}},
    ]
    return make_response(jsonify(list(vulnerabilities.aggregate(pipeline))),
                         200)


@stats_bp.route("/stats/cwes", methods=["GET"])
def cwes_report():
    """Most common CWEs"""
    pipeline = [
        {"$unwind": "$cwes"},  # one doc per CWE
        {"$group": {"_id": "$cwes", "count": {"$sum": 1}}},
        {"$sort": {"count": -1, "_id": 1}},
        {"$limit": read_top(request.args)},
        {"$project": {"_id": 0, "cwe": "$_id", "count": "$count"}},
    ]
    return make_response(jsonify(list(vulnerabilities.aggregate(pipeline))),
                         200)


@stats_bp.route("/stats/timeline", methods=["GET"])
def timeline_report():
    """Entries added per year"""
    check_names(request.args, [], "parameter")
    pipeline = [
        {"$group": {
            "_id": {"$year": "$date_added"},
            "added": {"$sum": 1},
            "ransomware": {"$sum": {"$cond": ["$ransomware_use", 1, 0]}},
        }},
        {"$sort": {"_id": 1}},
        {"$project": {"_id": 0, "year": "$_id", "added": "$added",
                      "ransomware": "$ransomware"}},
    ]
    return make_response(jsonify(list(vulnerabilities.aggregate(pipeline))),
                         200)


@stats_bp.route("/stats/severity", methods=["GET"])
def severity_report():
    """Count per severity band"""
    check_names(request.args, [], "parameter")
    pipeline = [
        {"$bucket": {
            "groupBy": "$cvss.base_score",
            "boundaries": SEVERITY_BOUNDARIES,
            "default": "no score",
            "output": {"count": {"$sum": 1}},
        }},
    ]
    # replace the bucket lower bound with its name
    report = [{"severity": SEVERITY_NAMES.get(row["_id"], row["_id"]),
               "count": row["count"]}
              for row in vulnerabilities.aggregate(pipeline)]
    return make_response(jsonify(report), 200)


@stats_bp.route("/stats/summary", methods=["GET"])
def summary_report():
    """Total, ransomware, average CVSS and newest five in one query"""
    check_names(request.args, [], "parameter")
    pipeline = [{"$facet": {
        "total": [{"$count": "count"}],
        "ransomware": [{"$match": {"ransomware_use": True}},
                       {"$count": "count"}],
        "average_cvss": [
            {"$group": {"_id": None, "value": {"$avg": "$cvss.base_score"}}},
            {"$project": {"value": {"$round": ["$value", 1]}}},
        ],
        "newest": [
            {"$sort": {"date_added": -1, "cve_id": 1}},
            {"$limit": 5},
            {"$project": {"_id": 0, "cve_id": 1, "name": 1,
                          "date_added": 1}},
        ],
    }}]
    answer = list(vulnerabilities.aggregate(pipeline))[0]
    return make_response(jsonify({
        "total": first(answer["total"], "count", 0),
        "ransomware": first(answer["ransomware"], "count", 0),
        "average_cvss": first(answer["average_cvss"], "value", None),
        "newest": answer["newest"],
    }), 200)
