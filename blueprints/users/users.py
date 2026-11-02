"""User management, admin only"""
from flask import Blueprint, abort, g, jsonify, make_response, request, url_for
from decorators import admin_required, jwt_required
from globals import db
from validation import (check_names, check_object_id, page_reply, read_page,
                        to_bool)

users_bp = Blueprint("users_bp", __name__)
users = db.users

ONE_USER = "/users/<user_id>"
# never return password hashes
LIST_FIELDS = {"username": 1, "name": 1, "email": 1, "admin": 1,
               "created_at": 1}


def link_to(user_id):
    """Full URL of a user"""
    return url_for("users_bp.show_one_user", user_id=user_id, _external=True)


@users_bp.route("/users", methods=["GET"])
@jwt_required
@admin_required
def show_all_users():
    check_names(request.args, ["page", "page_size"], "parameter")
    page, page_size = read_page(request.args)
    total = users.count_documents({})
    found = (users.find({}, LIST_FIELDS).sort("username", 1)
             .skip((page - 1) * page_size).limit(page_size))
    return make_response(jsonify(
        page_reply(page, page_size, total, list(found))), 200)


@users_bp.route(ONE_USER, methods=["GET"])
@jwt_required
@admin_required
def show_one_user(user_id):
    user_id = check_object_id("a user ID", user_id)
    user = users.find_one({"_id": user_id}, {"password": 0})
    if user is None:
        abort(404, f"there is no user {user_id}")
    return make_response(jsonify(user), 200)


@users_bp.route(ONE_USER, methods=["PATCH"])
@jwt_required
@admin_required
def change_admin(user_id):
    user_id = check_object_id("a user ID", user_id)
    check_names(request.form, ["admin"], "field")
    admin = to_bool("admin", request.form.get("admin", ""))
    if user_id == g.user["_id"] and not admin:
        abort(403, "you cannot remove your own admin rights")
    result = users.update_one({"_id": user_id}, {"$set": {"admin": admin}})
    if result.matched_count == 0:
        abort(404, f"there is no user {user_id}")
    return make_response(jsonify({"url": link_to(user_id), "admin": admin}),
                         200)


@users_bp.route(ONE_USER, methods=["DELETE"])
@jwt_required
@admin_required
def delete_user(user_id):
    user_id = check_object_id("a user ID", user_id)
    if user_id == g.user["_id"]:
        abort(403, "you cannot delete your own account")
    user = users.find_one_and_delete({"_id": user_id}, {"username": 1})
    if user is None:
        abort(404, f"there is no user {user_id}")
    # their notes stay, but someone who registers the username later
    # can not change them
    db.vulnerabilities.update_many(
        {"notes.username": user["username"]},
        {"$set": {"notes.$[note].author_deleted": True}},
        array_filters=[{"note.username": user["username"]}])
    db.refresh_tokens.delete_many({"user_id": user_id})  # they can not refresh
    db.alerts.delete_many({"user_id": user_id})
    db.password_resets.delete_many({"user_id": user_id})
    db.email_changes.delete_many({"user_id": user_id})
    return make_response("", 204)
