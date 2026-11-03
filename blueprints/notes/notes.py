"""Notes on a vulnerability, stored inside its document"""
from datetime import datetime
from bson import ObjectId
from flask import Blueprint, abort, g, jsonify, make_response, request, url_for
from blueprints.vulnerabilities.vulnerabilities import (find_vulnerability,
                                                        not_in_catalogue)
from decorators import jwt_required
from globals import db
from validation import check_cve_id, check_names, check_note_id, to_text

notes_bp = Blueprint("notes_bp", __name__)
vulnerabilities = db.vulnerabilities

ALL_NOTES = "/vulnerabilities/<cve_id>/notes"
ONE_NOTE = "/vulnerabilities/<cve_id>/notes/<note_id>"


def link_to(cve_id, note_id):
    """Full URL of a note"""
    return url_for("notes_bp.show_one_note", cve_id=cve_id,
                   note_id=note_id, _external=True)


def find_note(cve_id, note_id):
    """Get one note or 404"""
    vulnerability = vulnerabilities.find_one(
        {"cve_id": cve_id, "notes._id": note_id}, {"_id": 0, "notes.$": 1})
    if vulnerability is None:
        abort(404, f"{cve_id} has no note {note_id}")
    return vulnerability["notes"][0]


def check_author(note):
    """Only the author or an admin can edit or delete. A deleted user's
    username can be registered again, so only an admin can change their notes
    """
    mine = (note["username"] == g.user["username"]
            and not note.get("author_deleted"))
    if not mine and not g.user["admin"]:
        abort(403, "only the note's author or an admin can change it")


@notes_bp.route(ALL_NOTES, methods=["GET"])
def show_all_notes(cve_id):
    vulnerability = find_vulnerability(check_cve_id(cve_id), {"notes": 1})
    return make_response(jsonify(vulnerability.get("notes", [])), 200)


@notes_bp.route(ALL_NOTES, methods=["POST"])
@jwt_required
def add_note(cve_id):
    cve_id = check_cve_id(cve_id)
    check_names(request.form, ["text"], "field")
    note = {
        "_id": ObjectId(),
        "username": g.user["username"],  # from the token, not the form
        "text": to_text("text", request.form.get("text"), 1000),
        "created_at": datetime.now(),
    }
    result = vulnerabilities.update_one({"cve_id": cve_id},
                                        {"$push": {"notes": note}})
    if result.matched_count == 0:
        not_in_catalogue(cve_id)
    return make_response(jsonify({"url": link_to(cve_id, note["_id"])}), 201)


@notes_bp.route(ONE_NOTE, methods=["GET"])
def show_one_note(cve_id, note_id):
    note = find_note(check_cve_id(cve_id), check_note_id(note_id))
    return make_response(jsonify(note), 200)


@notes_bp.route(ONE_NOTE, methods=["PUT"])
@jwt_required
def edit_note(cve_id, note_id):
    cve_id = check_cve_id(cve_id)
    note_id = check_note_id(note_id)
    check_author(find_note(cve_id, note_id))
    check_names(request.form, ["text"], "field")
    text = to_text("text", request.form.get("text"), 1000)
    changes = {"notes.$.text": text, "notes.$.edited_at": datetime.now()}
    result = vulnerabilities.update_one(
        {"cve_id": cve_id, "notes._id": note_id}, {"$set": changes})
    if result.matched_count == 0:  # deleted by another request
        abort(404, f"{cve_id} has no note {note_id}")
    return make_response(jsonify({"url": link_to(cve_id, note_id)}), 200)


@notes_bp.route(ONE_NOTE, methods=["DELETE"])
@jwt_required
def delete_note(cve_id, note_id):
    cve_id = check_cve_id(cve_id)
    note_id = check_note_id(note_id)
    check_author(find_note(cve_id, note_id))
    result = vulnerabilities.update_one(
        {"cve_id": cve_id, "notes._id": note_id},
        {"$pull": {"notes": {"_id": note_id}}})
    if result.matched_count == 0:  # deleted by another request
        abort(404, f"{cve_id} has no note {note_id}")
    return make_response("", 204)
