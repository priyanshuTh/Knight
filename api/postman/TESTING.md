# Testing Knight with Postman

This guide lists every request in the Postman collection `postman/Knight.postman_collection.json`: what it sends (the keys and values), the status code it expects, and what its tests check. The tables are generated from the collection itself, so they match the tests exactly.

## Before you start

1. Knight is running and answers at `http://127.0.0.1:5001` (`venv\Scripts\python.exe app.py`, see README Section 5).
2. The five test accounts are loaded (`python data/seed_users.py`), because the collection logs in as `admin`.
3. In Postman, import `Knight.postman_collection.json` and `Knight.postman_environment.json`, then choose the **Knight** environment in the top-right corner.

## How to run it

- **In Postman:** next to the Knight collection, click **⋯ → Run**, keep every request ticked, and click **Run Knight**.
- **From the command line:** `npx newman run postman/Knight.postman_collection.json -e postman/Knight.postman_environment.json`

**Expected result:** 136 requests, 607 tests passed, 0 failed, with or without a mail server or sign-in settings (README Section 5.4). Requests 17, 18 and 20 get 202 with one and 503 without; a 503 gets the error-shape check, and a 202 checks how long the code or link works instead, so the count stays the same. Newman reports 141 requests, because it also counts the 5 that request 16 sends from its pre-request script.

Run the collection **in order and as a whole**: later requests use values that earlier ones save, such as the login token. It cleans up after itself (it deletes its test vulnerability, notes, asset, CPE name and user), so it can be run again and again.

## The environment

| Variable | Value | Where it comes from |
|---|---|---|
| `base_url` | `http://127.0.0.1:5001/api/v1` | fixed in the environment |
| `cve_id` | `CVE-2021-44228` | fixed in the environment |
| `new_cve_id` | `CVE-2099-0001` | fixed in the environment |
| `username` | empty until the run | saved by a request during the run, see the tables below |
| `token` | empty until the run | saved by a request during the run, see the tables below |
| `refresh_token` | empty until the run | saved by a request during the run, see the tables below |
| `old_refresh_token` | empty until the run | saved by a request during the run, see the tables below |
| `admin_token` | empty until the run | saved by a request during the run, see the tables below |
| `user_id` | empty until the run | saved by a request during the run, see the tables below |
| `note_id` | empty until the run | saved by a request during the run, see the tables below |
| `admin_note_id` | empty until the run | saved by a request during the run, see the tables below |
| `asset_id` | empty until the run | saved by a request during the run, see the tables below |
| `known` | empty until the run | saved by a request during the run, see the tables below |
| `cpe_asset_id` | empty until the run | saved by a request during the run, see the tables below |
| `cpe_known` | empty until the run | saved by a request during the run, see the tables below |
| `forgot_reply` | empty until the run | saved by a request during the run, see the tables below |
| `old_token` | empty until the run | saved by a request during the run, see the tables below |

Tokens expire after 30 minutes, and IDs are new on every run, so these are never typed in by hand.

## Checks on every request

A script on the whole collection runs after every request and adds these tests:

- **Answers in under a second**, or two seconds for request 32, Change my password, which checks the old password and hashes the new one with bcrypt, which is slow on purpose
- **Sends JSON**, for every reply except a 204
- **The error has the usual shape** `{"error": "..."}`, for every reply of 400 or above

## The requests

Requests marked with a 4xx status send **wrong values on purpose**, to prove Knight refuses them with the right error. Do not "fix" those values.

### Auth

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 1 | Register a new user<br>`POST /auth/register` | `name` = `Test User`<br>`username` = `{{username}}`<br>`email` = `{{username}}@example.com`<br>`password` = `test-pass-2026-knight` | **201** Created | Status is 201 Created; Says the user is registered<br>saves `{{username}}` |
| 2 | Register the same user again<br>`POST /auth/register` | `name` = `Test User`<br>`username` = `{{username}}`<br>`email` = `{{username}}@example.com`<br>`password` = `test-pass-2026-knight` | **409** Conflict | Status is 409 Conflict; Error says: that username is already registered |
| 3 | Register with a short password<br>`POST /auth/register` | `name` = `Test User`<br>`username` = `{{username}}`<br>`email` = `{{username}}@example.com`<br>`password` = `short` | **400** Bad Request | Status is 400 Bad Request; Error says: password must be at least 16 characters |
| 4 | Log in as the new user<br>`POST /auth/login` | Basic Auth `{{username}}` / `test-pass-2026-knight` | **200** OK | Status is 200 OK; Sends a token and a refresh token<br>saves `{{token}}`, `{{refresh_token}}` |
| 5 | Log in with a wrong password<br>`POST /auth/login` | Basic Auth `{{username}}` / `wrong-pass-2026` | **401** Unauthorized | Status is 401 Unauthorized; Error says: wrong username or password |
| 6 | Log in as admin<br>`POST /auth/login` | Basic Auth `admin` / `admin-pass-2026` | **200** OK | Status is 200 OK<br>saves `{{admin_token}}` |
| 7 | Who am I<br>`GET /auth/me` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; It is the new user, and not an admin; Never shows the password hash; Alert emails are on for a new account<br>saves `{{user_id}}` |
| 8 | Who am I, with no token<br>`GET /auth/me` | nothing | **401** Unauthorized | Status is 401 Unauthorized; Error says: log in first |
| 9 | Turn off alert emails<br>`PATCH /auth/me` | `email_alerts` = `false`<br>header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Says alert emails are off |
| 10 | Alert emails are off<br>`GET /auth/me` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; The account says email_alerts is false |
| 11 | Change a setting with a bad value<br>`PATCH /auth/me` | `email_alerts` = `maybe`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: email_alerts must be true or false |
| 12 | Change no settings<br>`PATCH /auth/me` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: send at least one field to change |
| 13 | Get a new token<br>`POST /auth/refresh` | `refresh_token` = `{{refresh_token}}` | **200** OK | Status is 200 OK; Sends a new token and a new refresh token<br>saves `{{old_refresh_token}}`, `{{token}}`, `{{refresh_token}}` |
| 14 | Use the old refresh token<br>`POST /auth/refresh` | `refresh_token` = `{{old_refresh_token}}` | **401** Unauthorized | Status is 401 Unauthorized; Error says: refresh token is not valid or has expired |
| 15 | Refresh with no refresh token<br>`POST /auth/refresh` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: refresh_token is missing or empty |
| 16 | Too many wrong passwords<br>`POST /auth/login` | Basic Auth `{{locked_user}}` / `wrong-pass-2026`, after 5 wrong tries made by its pre-request script | **429** Too Many Requests | Status is 429 Too Many Requests; Error says: too many failed logins; Says when to try again |
| 17 | Ask for a reset code<br>`POST /auth/forgot-password` | `email` = `{{username}}@example.com` | **202** Accepted, or **503** with no mail server | Status is 202 Accepted, or 503 with no mail server; Says a code was sent if the email is registered; Says the code works for 10 minutes (only with a mail server)<br>saves `{{forgot_reply}}` |
| 18 | Ask for a code for an unknown email<br>`POST /auth/forgot-password` | `email` = `nobody-{{username}}@example.com` | **202** Accepted, or **503** with no mail server | Status is 202 Accepted, or 503 with no mail server; The same reply as for a registered email; Says the code works for 10 minutes (only with a mail server) |
| 19 | Ask for a code with a bad email<br>`POST /auth/forgot-password` | `email` = `not-an-email` | **400** Bad Request | Status is 400 Bad Request; Error says: email must look like name@example.com |
| 20 | Ask for a reset link<br>`POST /auth/forgot-password` | `email` = `{{username}}@example.com`<br>`send` = `link` | **202** Accepted, or **503** with no mail server | Status is 202 Accepted, or 503 with no mail server; Says a link was sent if the email is registered; Says the link works for 15 minutes (only with a mail server) |
| 21 | Ask for a reset with a bad send<br>`POST /auth/forgot-password` | `email` = `{{username}}@example.com`<br>`send` = `sms` | **400** Bad Request | Status is 400 Bad Request; Error says: send must be one of: code, link |
| 22 | Reset with a code that is not 6 digits<br>`POST /auth/reset-password` | `email` = `{{username}}@example.com`<br>`code` = `12ab`<br>`password` = `new-pass-2026-knight` | **400** Bad Request | Status is 400 Bad Request; Error says: code must be the 6 digits from the email |
| 23 | Reset with a wrong code<br>`POST /auth/reset-password` | `email` = `{{username}}@example.com`<br>`code` = `000000`<br>`password` = `new-pass-2026-knight` | **400** Bad Request | Status is 400 Bad Request; Error says: that code is wrong or has expired, so ask for a new one |
| 24 | Reset with a short password<br>`POST /auth/reset-password` | `email` = `{{username}}@example.com`<br>`code` = `123456`<br>`password` = `short` | **400** Bad Request | Status is 400 Bad Request; Error says: password must be at least 16 characters |
| 25 | Reset with a wrong link<br>`POST /auth/reset-password` | `token` = `not-a-real-token`<br>`password` = `new-pass-2026-knight` | **400** Bad Request | Status is 400 Bad Request; Error says: that link is wrong, used or has expired, so ask for a new one |
| 26 | Reset with both a code and a link<br>`POST /auth/reset-password` | `email` = `{{username}}@example.com`<br>`code` = `123456`<br>`token` = `not-a-real-token`<br>`password` = `new-pass-2026-knight` | **400** Bad Request | Status is 400 Bad Request; Error says: send either the token from the link, or your email and the code |
| 27 | List the sign-in providers<br>`GET /auth/oauth` | nothing | **200** OK | Status is 200 OK; Lists each provider with its sign-in address |
| 28 | Sign in with an unknown provider<br>`GET /auth/oauth/myspace` | nothing | **404** Not Found | Status is 404 Not Found; Error says: unknown sign-in provider |
| 29 | A sign-in callback that was never started<br>`GET /auth/oauth/google/callback` | nothing | **400** Bad Request, or **503** with no Google settings | Status is 400, or 503 when Google sign-in is not set up; Says to start again, or that it is not set up |
| 30 | Change my password with a wrong current password<br>`PUT /auth/me/password` | `current_password` = `wrong-pass-2026-knight`<br>`new_password` = `changed-pass-2026-knight`<br>header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: your current password is wrong |
| 31 | Change my password to a short one<br>`PUT /auth/me/password` | `current_password` = `test-pass-2026-knight`<br>`new_password` = `short`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: new_password must be at least 16 characters |
| 32 | Change my password<br>`PUT /auth/me/password` | `current_password` = `test-pass-2026-knight`<br>`new_password` = `changed-pass-2026-knight`<br>header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Sends a new token and a new refresh token; Says the other sessions are logged out<br>saves `{{old_token}}` before it runs, then `{{token}}`, `{{refresh_token}}` |
| 33 | The token from before the change<br>`GET /auth/me` | header `x-access-token`: `{{old_token}}` | **401** Unauthorized | Status is 401 Unauthorized; Error says: your password has been changed |
| 34 | Log in with the new password<br>`POST /auth/login` | Basic Auth `{{username}}` / `changed-pass-2026-knight` | **200** OK | Status is 200 OK; Sends a token and a refresh token<br>saves `{{token}}`, `{{refresh_token}}` |
| 35 | Change my email to an address that can not get mail<br>`PUT /auth/me/email` | `email` = `{{username}}@example.org`<br>`password` = `changed-pass-2026-knight`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: Knight can not send email to that address |
| 36 | Change my email to the one I have<br>`PUT /auth/me/email` | `email` = `{{username}}@example.com`<br>`password` = `changed-pass-2026-knight`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: that is already your email address |
| 37 | Confirm an email change with a wrong code<br>`POST /auth/me/email/confirm` | `code` = `000000`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: that code is wrong or has expired |

### Vulnerabilities

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 38 | List vulnerabilities<br>`GET /vulnerabilities` | nothing | **200** OK | Status is 200 OK; Has the paging fields; The list leaves out the long parts |
| 39 | Filter by vendor and severity<br>`GET /vulnerabilities?vendor=Microsoft&severity=critical` | nothing | **200** OK | Status is 200 OK; Every result is a critical Microsoft one |
| 40 | Filter by CPE name<br>`GET /vulnerabilities?cpe=cisco:adaptive_security_appliance_software` | nothing | **200** OK | Status is 200 OK; Finds it under more than one of CISA's product names |
| 41 | Filter by a bad CPE name<br>`GET /vulnerabilities?cpe=cisco` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: cpe must look like cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:* or apache:log4j |
| 42 | Search the text<br>`GET /vulnerabilities?q=remote code execution` | nothing | **200** OK | Status is 200 OK; Best matches come first |
| 43 | Page 2, five at a time<br>`GET /vulnerabilities?page=2&page_size=5` | nothing | **200** OK | Status is 200 OK; Page 2 holds five |
| 44 | Page size too big<br>`GET /vulnerabilities?page_size=5000` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: page_size must be a whole number from 1 to 100 |
| 45 | Page number too big<br>`GET /vulnerabilities?page=99999999999999999999` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: page must be a whole number from 1 to 10000 |
| 46 | Null character in a filter<br>`GET /vulnerabilities?product=Log%00` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: product cannot contain a null character |
| 47 | Misspelt parameter<br>`GET /vulnerabilities?vendr=Microsoft` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: unknown parameter: vendr |
| 48 | Show one vulnerability<br>`GET /vulnerabilities/{{cve_id}}` | nothing | **200** OK | Status is 200 OK; It is the one asked for, in full |
| 49 | Show one that is not there<br>`GET /vulnerabilities/CVE-2099-9999` | nothing | **404** Not Found | Status is 404 Not Found; Error says: is not in the catalogue |
| 50 | Show one with a bad ID<br>`GET /vulnerabilities/log4shell` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: a CVE ID looks like CVE-2021-44228 |
| 51 | Show its references<br>`GET /vulnerabilities/{{cve_id}}/references` | nothing | **200** OK | Status is 200 OK; Each reference has a web address |
| 52 | Add a vulnerability<br>`POST /vulnerabilities` | `cve_id` = `{{new_cve_id}}`<br>`vendor` = `Knight`<br>`product` = `Test App`<br>`name` = `Knight Test App Vulnerability`<br>`description` = `A made-up vulnerability for the Postman tests.`<br>`cvss_score` = `7.5`<br>header `x-access-token`: `{{admin_token}}` | **201** Created | Status is 201 Created; Sends the new address |
| 53 | Add it again<br>`POST /vulnerabilities` | `cve_id` = `{{new_cve_id}}`<br>`vendor` = `Knight`<br>`product` = `Test App`<br>`name` = `Knight Test App Vulnerability`<br>`description` = `A made-up vulnerability for the Postman tests.`<br>`cvss_score` = `7.5`<br>header `x-access-token`: `{{admin_token}}` | **409** Conflict | Status is 409 Conflict; Error says: is already in the catalogue |
| 54 | Add one, as a normal user<br>`POST /vulnerabilities` | `cve_id` = `{{new_cve_id}}`<br>`vendor` = `Knight`<br>`product` = `Test App`<br>`name` = `Knight Test App Vulnerability`<br>`description` = `A made-up vulnerability for the Postman tests.`<br>`cvss_score` = `7.5`<br>header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only an admin can do this |
| 55 | Add one with missing fields<br>`POST /vulnerabilities` | `cve_id` = `CVE-2099-0002`<br>header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: these fields are missing: vendor, product, name, description |
| 56 | Change it<br>`PUT /vulnerabilities/{{new_cve_id}}` | `cvss_score` = `9.8`<br>header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK |
| 57 | Check the change<br>`GET /vulnerabilities/{{new_cve_id}}` | nothing | **200** OK | Status is 200 OK; Score 9.8 makes it critical; It records cvss as edited, so an import keeps it |
| 58 | Unmark the edited score<br>`DELETE /vulnerabilities/{{new_cve_id}}/edited/cvss` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 59 | Unmark it again<br>`DELETE /vulnerabilities/{{new_cve_id}}/edited/cvss` | header `x-access-token`: `{{admin_token}}` | **404** Not Found | Status is 404 Not Found; Error says: has not been edited |
| 60 | Unmark a field that can't be edited<br>`DELETE /vulnerabilities/{{new_cve_id}}/edited/notes` | header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: field must be one of: vendor, product, name, description, required_action, date_added, due_date, ransomware_use, cwes, cvss |
| 61 | Change it with a bad score<br>`PUT /vulnerabilities/{{new_cve_id}}` | `cvss_score` = `eleven`<br>header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: cvss_score must be a number from 0 to 10 |
| 62 | Delete it<br>`DELETE /vulnerabilities/{{new_cve_id}}` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 63 | Delete it again<br>`DELETE /vulnerabilities/{{new_cve_id}}` | header `x-access-token`: `{{admin_token}}` | **404** Not Found | Status is 404 Not Found; Error says: is not in the catalogue |

### Notes

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 64 | Add a note<br>`POST /vulnerabilities/{{cve_id}}/notes` | `text` = `Patched our test server today.`<br>header `x-access-token`: `{{token}}` | **201** Created | Status is 201 Created; Sends the new note's address<br>saves `{{note_id}}` |
| 65 | Add an empty note<br>`POST /vulnerabilities/{{cve_id}}/notes` | `text` = `(spaces only)`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: text is missing or empty |
| 66 | List the notes<br>`GET /vulnerabilities/{{cve_id}}/notes` | nothing | **200** OK | Status is 200 OK; The new note is in the list |
| 67 | Show the note<br>`GET /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | nothing | **200** OK | Status is 200 OK; It has the right author and text |
| 68 | Edit the note<br>`PUT /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | `text` = `Patched and checked.`<br>header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK |
| 69 | Check the edit<br>`GET /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | nothing | **200** OK | Status is 200 OK; The text has changed |
| 70 | Admin adds a note<br>`POST /vulnerabilities/{{cve_id}}/notes` | `text` = `A note from the admin.`<br>header `x-access-token`: `{{admin_token}}` | **201** Created | Status is 201 Created<br>saves `{{admin_note_id}}` |
| 71 | Delete someone else's note<br>`DELETE /vulnerabilities/{{cve_id}}/notes/{{admin_note_id}}` | header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only the note's author or an admin can change it |
| 72 | Admin deletes their note<br>`DELETE /vulnerabilities/{{cve_id}}/notes/{{admin_note_id}}` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 73 | Delete my note<br>`DELETE /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 74 | Show the deleted note<br>`GET /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | nothing | **404** Not Found | Status is 404 Not Found; Error says: has no note |

### Assets and exposure

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 75 | List my assets, none yet<br>`GET /users/me/assets` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; A new user has no assets |
| 76 | Add an asset<br>`POST /users/me/assets` | `vendor` = `apache`<br>`product` = `log4j2`<br>`version` = `2.14.1`<br>`importance` = `3`<br>`internet_facing` = `true`<br>header `x-access-token`: `{{token}}` | **201** Created | Status is 201 Created; Uses the catalogue's spelling<br>saves `{{asset_id}}`, `{{known}}` |
| 77 | Add the same asset again<br>`POST /users/me/assets` | `vendor` = `Apache`<br>`product` = `Log4j2`<br>header `x-access-token`: `{{token}}` | **409** Conflict | Status is 409 Conflict; Error says: you already have Apache Log4j2 |
| 78 | Add an asset with a bad importance<br>`POST /users/me/assets` | `vendor` = `Microsoft`<br>`product` = `Windows`<br>`importance` = `5`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: importance must be one of: 1, 2, 3 |
| 79 | Am I affected at 2.14.1?<br>`GET /users/me/exposure` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; One row for each known vulnerability; 2.14.1 is affected by both; Priority adds up, with up to 3 points for EPSS |
| 80 | Change my asset<br>`PUT /users/me/assets/{{asset_id}}` | `version` = `2.17.1`<br>header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK |
| 81 | Show my asset<br>`GET /users/me/assets/{{asset_id}}` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; It has the new version, and the rest is unchanged |
| 82 | Am I affected at 2.17.1?<br>`GET /users/me/exposure` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; One row for each known vulnerability; Highest priority first; Nothing is overdue on the day it is added; 2.17.1 is unaffected by both |
| 83 | Hide the unaffected rows<br>`GET /users/me/exposure?version_status=affected,unknown` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; No rows left, 2.17.1 is unaffected by both |
| 84 | Exposure with a bad version status<br>`GET /users/me/exposure?version_status=maybe` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: version_status must be one of: affected, unaffected, unknown |
| 85 | Exposure with a bad filter<br>`GET /users/me/exposure?min_priority=high` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: min_priority must be a number from 0 to 21 |
| 86 | Mark Log4Shell as fixed<br>`PUT /users/me/fixed/{{cve_id}}` | header `x-access-token`: `{{token}}` | **201** Created | Status is 201 Created; Says it is marked as fixed |
| 87 | Mark it again<br>`PUT /users/me/fixed/{{cve_id}}` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Says it was already marked |
| 88 | List my fixes<br>`GET /users/me/fixed` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Log4Shell is on the list |
| 89 | Only the fixed ones<br>`GET /users/me/exposure?fixed=true` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Just Log4Shell, marked as fixed |
| 90 | Fix something I don't run<br>`PUT /users/me/fixed/CVE-2024-3400` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: does not affect any of your software |
| 91 | Unmark the fix<br>`DELETE /users/me/fixed/{{cve_id}}` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 92 | My alerts, none yet<br>`GET /users/me/alerts` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Comes in pages, with no alerts for a new user |
| 93 | Dismiss an alert that is not there<br>`DELETE /users/me/alerts/000000000000000000000000` | header `x-access-token`: `{{token}}` | **404** Not Found | Status is 404 Not Found; Error says: you have no alert |
| 94 | Dismiss an alert with a bad ID<br>`DELETE /users/me/alerts/not-an-id` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: an alert ID is 24 characters long |
| 95 | Clear my alerts<br>`DELETE /users/me/alerts` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 96 | Delete my asset<br>`DELETE /users/me/assets/{{asset_id}}` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 97 | Show the deleted asset<br>`GET /users/me/assets/{{asset_id}}` | header `x-access-token`: `{{token}}` | **404** Not Found | Status is 404 Not Found; Error says: you have no asset |
| 98 | Add an asset with a CPE name<br>`POST /users/me/assets` | `vendor` = `Cisco`<br>`product` = `Adaptive Security Appliance (ASA)`<br>`cpe` = `cpe:2.3:a:cisco:adaptive_security_appliance_software:9.8.1:*:*:*:*:*:*:*`<br>header `x-access-token`: `{{token}}` | **201** Created | Status is 201 Created; It has known vulnerabilities<br>saves `{{cpe_asset_id}}`, `{{cpe_known}}` |
| 99 | Its version comes from the CPE name<br>`GET /users/me/assets/{{cpe_asset_id}}` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Version 9.8.1, from the CPE name |
| 100 | Some rows match by CPE name<br>`GET /users/me/exposure?page_size=100` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; One row for each known vulnerability; Each row says how it matched, and some match by CPE name |
| 101 | Add an asset with a bad CPE name<br>`POST /users/me/assets` | `vendor` = `Cisco`<br>`product` = `IOS`<br>`cpe` = `nonsense`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: cpe must look like cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:* or apache:log4j |
| 102 | Delete the CPE asset<br>`DELETE /users/me/assets/{{cpe_asset_id}}` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |

### Stats

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 103 | Top vendors<br>`GET /stats/vendors?top=5` | nothing | **200** OK | Status is 200 OK; Five vendors, biggest first |
| 104 | Top vendors, with a bad top<br>`GET /stats/vendors?top=0` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: top must be a whole number from 1 to 100 |
| 105 | Top weaknesses<br>`GET /stats/cwes` | nothing | **200** OK | Status is 200 OK; Ten weaknesses, each a CWE ID |
| 106 | Added each year<br>`GET /stats/timeline` | nothing | **200** OK | Status is 200 OK; Years in order, ransomware never more than added |
| 107 | Severity<br>`GET /stats/severity` | nothing | **200** OK | Status is 200 OK; Only the six severity names |
| 108 | Summary<br>`GET /stats/summary` | nothing | **200** OK | Status is 200 OK; All four answers are there |

### CPE names

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 109 | Search CPE names<br>`GET /cpe-names?search=forti` | nothing | **200** OK | Status is 200 OK; Every result has forti in it; Finds Fortinet FortiOS, learned from the records |
| 110 | Show one CPE name<br>`GET /cpe-names/fortinet:fortios` | nothing | **200** OK | Status is 200 OK; CISA calls it Fortinet FortiOS |
| 111 | Show one by its full CPE name<br>`GET /cpe-names/cpe:2.3:o:fortinet:fortios:7.2.4:*:*:*:*:*:*:*` | nothing | **200** OK | Status is 200 OK; It is fortinet:fortios |
| 112 | Show an unknown CPE name<br>`GET /cpe-names/apache:log4j` | nothing | **404** Not Found | Status is 404 Not Found; Error says: Knight does not know CISA's name for apache:log4j |
| 113 | Show something that is not a CPE name<br>`GET /cpe-names/log4j` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: cpe must look like |
| 114 | Add a CPE name, as a normal user<br>`POST /cpe-names` | `cpe` = `apache:log4j`<br>`vendor` = `apache`<br>`product` = `log4j2`<br>header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only an admin can do this |
| 115 | Add a CPE name<br>`POST /cpe-names` | `cpe` = `cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:*`<br>`vendor` = `apache`<br>`product` = `log4j2`<br>header `x-access-token`: `{{admin_token}}` | **201** Created | Status is 201 Created; Gives the address of the new link |
| 116 | Show the added CPE name<br>`GET /cpe-names/apache:log4j` | nothing | **200** OK | Status is 200 OK; Saved with CISA's spelling, by the admin |
| 117 | Add the same CPE name again<br>`POST /cpe-names` | `cpe` = `apache:log4j`<br>`vendor` = `Apache`<br>`product` = `Log4j2`<br>header `x-access-token`: `{{admin_token}}` | **409** Conflict | Status is 409 Conflict; Error says: apache:log4j already has a CISA name |
| 118 | Add a CPE name for software not in the catalogue<br>`POST /cpe-names` | `cpe` = `example:nothing`<br>`vendor` = `Example`<br>`product` = `Nothing`<br>header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: no vulnerability has vendor Example and product Nothing |
| 119 | Delete a CPE name, as a normal user<br>`DELETE /cpe-names/apache:log4j` | header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only an admin can do this |
| 120 | Delete the added CPE name<br>`DELETE /cpe-names/apache:log4j` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 121 | Delete it again<br>`DELETE /cpe-names/apache:log4j` | header `x-access-token`: `{{admin_token}}` | **404** Not Found | Status is 404 Not Found; Error says: Knight does not know CISA's name for apache:log4j |

### Admin

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 122 | List users, as admin<br>`GET /users` | header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; Never shows a password hash |
| 123 | List users, as a normal user<br>`GET /users` | header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only an admin can do this |
| 124 | Show the new user<br>`GET /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; It is the new user, with no password hash |
| 125 | Make the new user an admin<br>`PATCH /users/{{user_id}}` | `admin` = `true`<br>header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; The new user is now an admin |
| 126 | The new user can now list users<br>`GET /users` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK |
| 127 | Take admin away again<br>`PATCH /users/{{user_id}}` | `admin` = `false`<br>header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; The new user is not an admin |
| 128 | Change admin with a bad value<br>`PATCH /users/{{user_id}}` | `admin` = `yes`<br>header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: admin must be true or false |
| 129 | Wrong method<br>`PUT /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **405** Method Not Allowed | Status is 405 Method Not Allowed |
| 130 | Unknown address<br>`GET /nothing-here` | nothing | **404** Not Found | Status is 404 Not Found |
| 131 | Log out the new user<br>`POST /auth/logout` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Message says: you are logged out |
| 132 | Use the logged-out token<br>`GET /auth/me` | header `x-access-token`: `{{token}}` | **401** Unauthorized | Status is 401 Unauthorized; Error says: you logged out with this token |
| 133 | Refresh after logging out<br>`POST /auth/refresh` | `refresh_token` = `{{refresh_token}}` | **401** Unauthorized | Status is 401 Unauthorized; Error says: refresh token is not valid or has expired |
| 134 | Delete the new user<br>`DELETE /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 135 | Delete them again<br>`DELETE /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **404** Not Found | Status is 404 Not Found; Error says: there is no user |
| 136 | Log out admin<br>`POST /auth/logout` | header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; Message says: you are logged out |

## Changing the email address by hand

A new address only counts once the code emailed to it comes back, so this needs Mailpit or a real mail server (README Section 5.4), with Knight restarted after setting it up. Log in first, and send the token in the `x-access-token` header of each request.

| # | Request | Sends | Expects | What to check |
|---|---|---|---|---|
| 1 | Ask for the change<br>`PUT /auth/me/email` | `email` = `new.address@knight.local`<br>`password` = the current password | **202** Accepted | Mailpit shows "Knight: confirm your new email address", sent to the new address, with 6 digits |
| 2 | A wrong code<br>`POST /auth/me/email/confirm` | `code` = any other 6 digits | **400** Bad Request | that code is wrong or has expired, so ask for a new one |
| 3 | The right code<br>`POST /auth/me/email/confirm` | `code` = the 6 digits from the email | **200** OK | `"email": "new.address@knight.local"` |
| 4 | Look at the account<br>`GET /auth/me` | nothing | **200** OK | `email` is the new address, and Mailpit shows "Knight: your email address was changed", sent to the old one |
| 5 | The code again<br>`POST /auth/me/email/confirm` | the same code | **400** Bad Request | the code works only once |

Asking 4 times in a row gives **429** on the 4th, and only the newest address and code count. An account made with Google or Microsoft gets **400** until it sets a password with forgot-password.

## Signing in with Google or Microsoft by hand

A sign-in needs a browser and a real Google or Microsoft account, so the collection only checks the replies that need neither. Register Knight with the provider and put its client ID and secret in `.env` (README Section 5.5), then restart Knight. Use `localhost`, not `127.0.0.1`, in every address below.

| # | Do this | Expect |
|---|---|---|
| 1 | Open `http://localhost:5001/api/v1/auth/oauth` | the provider you set up, with its `url` |
| 2 | Open `http://localhost:5001/api/v1/auth/oauth/google`, or `microsoft` | the provider's sign-in page |
| 3 | Sign in, and allow Knight to see your name and email | **201** and `{"token": ..., "refresh_token": ..., "username": ...}`: a new account, with a username made from your email |
| 4 | In Postman, `GET /auth/me` with that `token` in `x-access-token` | **200**: the account, with `oauth` and no password |
| 5 | Open the address in step 2 again | **200** this time, and the same `username`: it logged in to the same account |
| 6 | Cancel on the provider's page instead of signing in | **401**: the provider did not sign you in (access_denied) |
| 7 | Refresh the reply page from step 5 | **400**: this sign-in has expired or was not started here |
| 8 | Sign in with a provider account whose email is a Knight password account's, such as one you registered with `POST /auth/register` | **409**: an account with this email already exists |

To remove the test account afterwards, delete it as admin with `DELETE /users/<user_id>`, or run `python data/seed_users.py`.

## Resetting a password by hand

A real reset code or link only arrives by email, so the collection checks the replies and the errors, and the whole reset is tested by hand: steps 3 to 9 with a code, and 10 to 14 with a link. Start Mailpit and set the `SMTP_` lines in `.env` (README Section 5.4), then restart Knight. Use an address outside `example.com`, which Knight never emails; Mailpit accepts any address and sends nothing on.

| # | Request | Sends | Expects | What to check |
|---|---|---|---|---|
| 1 | Register<br>`POST /auth/register` | `name` = `Reset Tester`<br>`username` = `resettester`<br>`email` = `resettester@knight.local`<br>`password` = `first-pass-2026-knight` | **201** Created | the account is registered |
| 2 | Log in<br>`POST /auth/login` | Basic Auth `resettester` / `first-pass-2026-knight` | **200** OK | keep the `token` for step 7 |
| 3 | Ask for a code<br>`POST /auth/forgot-password` | `email` = `resettester@knight.local` | **202** Accepted | `http://127.0.0.1:8025` shows an email, "Knight: your password reset code", with 6 digits that work for 10 minutes |
| 4 | A wrong code<br>`POST /auth/reset-password` | `email` = `resettester@knight.local`<br>`code` = any other 6 digits<br>`password` = `second-pass-2026-knight` | **400** Bad Request | that code is wrong or has expired, so ask for a new one |
| 5 | The right code<br>`POST /auth/reset-password` | the same, with the code from the email | **200** OK | your password is changed, so log in with the new one |
| 6 | The code again<br>`POST /auth/reset-password` | the same as step 5 | **400** Bad Request | the code works only once |
| 7 | The old token<br>`GET /auth/me` | header `x-access-token`: the token from step 2 | **401** Unauthorized | your password has been changed, so log in again |
| 8 | The old password<br>`POST /auth/login` | Basic Auth `resettester` / `first-pass-2026-knight` | **401** Unauthorized | wrong username or password |
| 9 | The new password<br>`POST /auth/login` | Basic Auth `resettester` / `second-pass-2026-knight` | **200** OK | a new token, which works with `GET /auth/me` |
| 10 | Ask for a link<br>`POST /auth/forgot-password` | `email` = `resettester@knight.local`<br>`send` = `link` | **202** Accepted | Mailpit shows "Knight: reset your password", with a link to `http://127.0.0.1:5001/reset-password#token=...` that works for 15 minutes |
| 11 | Open the link | click it in Mailpit | the reset page | a form for the new password |
| 12 | Set a new password | `third-pass-2026-knight` in both boxes, then **Change my password** | the page says the password is changed | the token has gone from the address bar |
| 13 | Open the link again | the same link, `third-pass-2026-knight` in both boxes | the page shows an error | that link is wrong, used or has expired, so ask for a new one |
| 14 | The newest password<br>`POST /auth/login` | Basic Auth `resettester` / `third-pass-2026-knight` | **200** OK | the password from the page works |

Asking 4 times in a row, for codes or links, sends only 3 emails, and after 5 tries with any code, even the right one is refused until the latest code or link expires. A new code or link replaces the one before, so only the newest works. To remove the account afterwards, delete it as admin with `DELETE /users/<user_id>`, or run `python data/seed_users.py`.

## Load test

`postman/Knight_load_test.postman_collection.json` holds 7 read-only requests for a Postman **Performance** run (README Section 6). Each one must return **200** with JSON:

| # | Request |
|---|---|
| 1 | List vulnerabilities, 10 a page<br>`GET /vulnerabilities?page_size=10` |
| 2 | Filter: critical Microsoft used by ransomware<br>`GET /vulnerabilities?vendor=Microsoft&severity=critical&ransomware=true` |
| 3 | Keyword search<br>`GET /vulnerabilities?q=remote%20code%20execution` |
| 4 | One vulnerability<br>`GET /vulnerabilities/CVE-2021-44228` |
| 5 | Its references<br>`GET /vulnerabilities/CVE-2021-44228/references` |
| 6 | Top 5 vendors<br>`GET /stats/vendors?top=5` |
| 7 | Summary<br>`GET /stats/summary` |

Suggested settings: Fixed load, 5 to 10 virtual users, 1 to 2 minutes. Error % and Failure % should both be 0.

## If something goes wrong

| You see | Cause | Fix |
|---|---|---|
| **429** `too many failed logins` on a log in request | that username had 5 wrong passwords in the last 15 minutes | wait for the time in the `Retry-After` header, or run `python data/seed_users.py` |
| `ECONNREFUSED 127.0.0.1:5001` | Knight is not running | start it: `venv\Scripts\python.exe app.py` |
| `{{base_url}}` left in the URL, or `Invalid URL` | no environment chosen | choose **Knight** in the top-right corner |
| **405** `The method is not allowed` | wrong method, e.g. GET on `auth/register` | use the method shown in the tables |
| **409** on Register a new user | the same username was used before | run the whole collection; it makes a new `{{username}}` each time |
| **401** on requests after logging in | `{{token}}` is empty or expired, or the account's password was reset after it was made | run the Log in request first, or the whole collection |
| Register fails with **400** `password must be at least 16 characters` | an old copy of the collection | import the collection again |
| Many failures in Assets and exposure | the catalogue is not loaded | `python data/import_data.py` |
| Requests 79 and 82 fail, and `version_status` is `unknown` in every row | the catalogue was imported before version matching was added, so it has no version ranges | `python data/import_data.py` |
| Requests 109 to 111 fail with **404** or find nothing | the catalogue was imported before CPE names were added, or loaded with mongoimport, so `cpe_names` is empty | `python data/import_data.py` |
