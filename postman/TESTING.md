# Testing Knight with Postman

This guide lists every request in the Postman collection `postman/Knight.postman_collection.json`: what it sends (the keys and values), the status code it expects, and what its tests check. The tables are generated from the collection itself, so they match the tests exactly.

## Before you start

1. Knight is running and answers at `http://127.0.0.1:5001` (`venv\Scripts\python.exe app.py`, see README Section 5).
2. The five test accounts are loaded (`python data/seed_users.py`), because the collection logs in as `admin`.
3. In Postman, import `Knight.postman_collection.json` and `Knight.postman_environment.json`, then choose the **Knight** environment in the top-right corner.

## How to run it

- **In Postman:** next to the Knight collection, click **⋯ → Run**, keep every request ticked, and click **Run Knight**.
- **From the command line:** `npx newman run postman/Knight.postman_collection.json -e postman/Knight.postman_environment.json`

**Expected result:** 91 requests, 396 tests passed, 0 failed. Newman reports 96 requests, because it also counts the 5 that request 12 sends from its pre-request script.

Run the collection **in order and as a whole**: later requests use values that earlier ones save, such as the login token. It cleans up after itself (it deletes its test vulnerability, notes, asset and user), so it can be run again and again.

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

Tokens expire after 30 minutes, and IDs are new on every run, so these are never typed in by hand.

## Checks on every request

A script on the whole collection runs after every request and adds these tests:

- **Answers in under a second**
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
| 7 | Who am I<br>`GET /auth/me` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; It is the new user, and not an admin; Never shows the password hash<br>saves `{{user_id}}` |
| 8 | Who am I, with no token<br>`GET /auth/me` | nothing | **401** Unauthorized | Status is 401 Unauthorized; Error says: log in first |
| 9 | Get a new token<br>`POST /auth/refresh` | `refresh_token` = `{{refresh_token}}` | **200** OK | Status is 200 OK; Sends a new token and a new refresh token<br>saves `{{old_refresh_token}}`, `{{token}}`, `{{refresh_token}}` |
| 10 | Use the old refresh token<br>`POST /auth/refresh` | `refresh_token` = `{{old_refresh_token}}` | **401** Unauthorized | Status is 401 Unauthorized; Error says: refresh token is not valid or has expired |
| 11 | Refresh with no refresh token<br>`POST /auth/refresh` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: refresh_token is missing or empty |
| 12 | Too many wrong passwords<br>`POST /auth/login` | Basic Auth `{{locked_user}}` / `wrong-pass-2026`, after 5 wrong tries made by its pre-request script | **429** Too Many Requests | Status is 429 Too Many Requests; Error says: too many failed logins; Says when to try again |

### Vulnerabilities

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 13 | List vulnerabilities<br>`GET /vulnerabilities` | nothing | **200** OK | Status is 200 OK; Has the paging fields; The list leaves out the long parts |
| 14 | Filter by vendor and severity<br>`GET /vulnerabilities?vendor=Microsoft&severity=critical` | nothing | **200** OK | Status is 200 OK; Every result is a critical Microsoft one |
| 15 | Search the text<br>`GET /vulnerabilities?q=remote code execution` | nothing | **200** OK | Status is 200 OK; Best matches come first |
| 16 | Page 2, five at a time<br>`GET /vulnerabilities?page=2&page_size=5` | nothing | **200** OK | Status is 200 OK; Page 2 holds five |
| 17 | Page size too big<br>`GET /vulnerabilities?page_size=5000` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: page_size must be a whole number from 1 to 100 |
| 18 | Page number too big<br>`GET /vulnerabilities?page=99999999999999999999` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: page must be a whole number from 1 to 10000 |
| 19 | Null character in a filter<br>`GET /vulnerabilities?product=Log%00` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: product cannot contain a null character |
| 20 | Misspelt parameter<br>`GET /vulnerabilities?vendr=Microsoft` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: unknown parameter: vendr |
| 21 | Show one vulnerability<br>`GET /vulnerabilities/{{cve_id}}` | nothing | **200** OK | Status is 200 OK; It is the one asked for, in full |
| 22 | Show one that is not there<br>`GET /vulnerabilities/CVE-2099-9999` | nothing | **404** Not Found | Status is 404 Not Found; Error says: is not in the catalogue |
| 23 | Show one with a bad ID<br>`GET /vulnerabilities/log4shell` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: a CVE ID looks like CVE-2021-44228 |
| 24 | Show its references<br>`GET /vulnerabilities/{{cve_id}}/references` | nothing | **200** OK | Status is 200 OK; Each reference has a web address |
| 25 | Add a vulnerability<br>`POST /vulnerabilities` | `cve_id` = `{{new_cve_id}}`<br>`vendor` = `Knight`<br>`product` = `Test App`<br>`name` = `Knight Test App Vulnerability`<br>`description` = `A made-up vulnerability for the Postman tests.`<br>`cvss_score` = `7.5`<br>header `x-access-token`: `{{admin_token}}` | **201** Created | Status is 201 Created; Sends the new address |
| 26 | Add it again<br>`POST /vulnerabilities` | `cve_id` = `{{new_cve_id}}`<br>`vendor` = `Knight`<br>`product` = `Test App`<br>`name` = `Knight Test App Vulnerability`<br>`description` = `A made-up vulnerability for the Postman tests.`<br>`cvss_score` = `7.5`<br>header `x-access-token`: `{{admin_token}}` | **409** Conflict | Status is 409 Conflict; Error says: is already in the catalogue |
| 27 | Add one, as a normal user<br>`POST /vulnerabilities` | `cve_id` = `{{new_cve_id}}`<br>`vendor` = `Knight`<br>`product` = `Test App`<br>`name` = `Knight Test App Vulnerability`<br>`description` = `A made-up vulnerability for the Postman tests.`<br>`cvss_score` = `7.5`<br>header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only an admin can do this |
| 28 | Add one with missing fields<br>`POST /vulnerabilities` | `cve_id` = `CVE-2099-0002`<br>header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: these fields are missing: vendor, product, name, description |
| 29 | Change it<br>`PUT /vulnerabilities/{{new_cve_id}}` | `cvss_score` = `9.8`<br>header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK |
| 30 | Check the change<br>`GET /vulnerabilities/{{new_cve_id}}` | nothing | **200** OK | Status is 200 OK; Score 9.8 makes it critical; It records cvss as edited, so an import keeps it |
| 31 | Unmark the edited score<br>`DELETE /vulnerabilities/{{new_cve_id}}/edited/cvss` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 32 | Unmark it again<br>`DELETE /vulnerabilities/{{new_cve_id}}/edited/cvss` | header `x-access-token`: `{{admin_token}}` | **404** Not Found | Status is 404 Not Found; Error says: has not been edited |
| 33 | Unmark a field that can't be edited<br>`DELETE /vulnerabilities/{{new_cve_id}}/edited/notes` | header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: field must be one of: vendor, product, name, description, required_action, date_added, due_date, ransomware_use, cwes, cvss |
| 34 | Change it with a bad score<br>`PUT /vulnerabilities/{{new_cve_id}}` | `cvss_score` = `eleven`<br>header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: cvss_score must be a number from 0 to 10 |
| 35 | Delete it<br>`DELETE /vulnerabilities/{{new_cve_id}}` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 36 | Delete it again<br>`DELETE /vulnerabilities/{{new_cve_id}}` | header `x-access-token`: `{{admin_token}}` | **404** Not Found | Status is 404 Not Found; Error says: is not in the catalogue |

### Notes

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 37 | Add a note<br>`POST /vulnerabilities/{{cve_id}}/notes` | `text` = `Patched our test server today.`<br>header `x-access-token`: `{{token}}` | **201** Created | Status is 201 Created; Sends the new note's address<br>saves `{{note_id}}` |
| 38 | Add an empty note<br>`POST /vulnerabilities/{{cve_id}}/notes` | `text` = `(spaces only)`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: text is missing or empty |
| 39 | List the notes<br>`GET /vulnerabilities/{{cve_id}}/notes` | nothing | **200** OK | Status is 200 OK; The new note is in the list |
| 40 | Show the note<br>`GET /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | nothing | **200** OK | Status is 200 OK; It has the right author and text |
| 41 | Edit the note<br>`PUT /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | `text` = `Patched and checked.`<br>header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK |
| 42 | Check the edit<br>`GET /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | nothing | **200** OK | Status is 200 OK; The text has changed |
| 43 | Admin adds a note<br>`POST /vulnerabilities/{{cve_id}}/notes` | `text` = `A note from the admin.`<br>header `x-access-token`: `{{admin_token}}` | **201** Created | Status is 201 Created<br>saves `{{admin_note_id}}` |
| 44 | Delete someone else's note<br>`DELETE /vulnerabilities/{{cve_id}}/notes/{{admin_note_id}}` | header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only the note's author or an admin can change it |
| 45 | Admin deletes their note<br>`DELETE /vulnerabilities/{{cve_id}}/notes/{{admin_note_id}}` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 46 | Delete my note<br>`DELETE /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 47 | Show the deleted note<br>`GET /vulnerabilities/{{cve_id}}/notes/{{note_id}}` | nothing | **404** Not Found | Status is 404 Not Found; Error says: has no note |

### Assets and exposure

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 48 | List my assets, none yet<br>`GET /users/me/assets` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; A new user has no assets |
| 49 | Add an asset<br>`POST /users/me/assets` | `vendor` = `apache`<br>`product` = `log4j2`<br>`version` = `2.14.1`<br>`importance` = `3`<br>`internet_facing` = `true`<br>header `x-access-token`: `{{token}}` | **201** Created | Status is 201 Created; Uses the catalogue's spelling<br>saves `{{asset_id}}`, `{{known}}` |
| 50 | Add the same asset again<br>`POST /users/me/assets` | `vendor` = `Apache`<br>`product` = `Log4j2`<br>header `x-access-token`: `{{token}}` | **409** Conflict | Status is 409 Conflict; Error says: you already have Apache Log4j2 |
| 51 | Add an asset with a bad importance<br>`POST /users/me/assets` | `vendor` = `Microsoft`<br>`product` = `Windows`<br>`importance` = `5`<br>header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: importance must be one of: 1, 2, 3 |
| 52 | Am I affected at 2.14.1?<br>`GET /users/me/exposure` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; One row for each known vulnerability; 2.14.1 is affected by both; Priority adds up, with up to 3 points for EPSS |
| 53 | Change my asset<br>`PUT /users/me/assets/{{asset_id}}` | `version` = `2.17.1`<br>header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK |
| 54 | Show my asset<br>`GET /users/me/assets/{{asset_id}}` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; It has the new version, and the rest is unchanged |
| 55 | Am I affected at 2.17.1?<br>`GET /users/me/exposure` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; One row for each known vulnerability; Highest priority first; Nothing is overdue on the day it is added; 2.17.1 is unaffected by both |
| 56 | Hide the unaffected rows<br>`GET /users/me/exposure?version_status=affected,unknown` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; No rows left, 2.17.1 is unaffected by both |
| 57 | Exposure with a bad version status<br>`GET /users/me/exposure?version_status=maybe` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: version_status must be one of: affected, unaffected, unknown |
| 58 | Exposure with a bad filter<br>`GET /users/me/exposure?min_priority=high` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: min_priority must be a number from 0 to 21 |
| 59 | Mark Log4Shell as fixed<br>`PUT /users/me/fixed/{{cve_id}}` | header `x-access-token`: `{{token}}` | **201** Created | Status is 201 Created; Says it is marked as fixed |
| 60 | Mark it again<br>`PUT /users/me/fixed/{{cve_id}}` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Says it was already marked |
| 61 | List my fixes<br>`GET /users/me/fixed` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Log4Shell is on the list |
| 62 | Only the fixed ones<br>`GET /users/me/exposure?fixed=true` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Just Log4Shell, marked as fixed |
| 63 | Fix something I don't run<br>`PUT /users/me/fixed/CVE-2024-3400` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: does not affect any of your software |
| 64 | Unmark the fix<br>`DELETE /users/me/fixed/{{cve_id}}` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 65 | My alerts, none yet<br>`GET /users/me/alerts` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Comes in pages, with no alerts for a new user |
| 66 | Dismiss an alert that is not there<br>`DELETE /users/me/alerts/000000000000000000000000` | header `x-access-token`: `{{token}}` | **404** Not Found | Status is 404 Not Found; Error says: you have no alert |
| 67 | Dismiss an alert with a bad ID<br>`DELETE /users/me/alerts/not-an-id` | header `x-access-token`: `{{token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: an alert ID is 24 characters long |
| 68 | Clear my alerts<br>`DELETE /users/me/alerts` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 69 | Delete my asset<br>`DELETE /users/me/assets/{{asset_id}}` | header `x-access-token`: `{{token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 70 | Show the deleted asset<br>`GET /users/me/assets/{{asset_id}}` | header `x-access-token`: `{{token}}` | **404** Not Found | Status is 404 Not Found; Error says: you have no asset |

### Stats

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 71 | Top vendors<br>`GET /stats/vendors?top=5` | nothing | **200** OK | Status is 200 OK; Five vendors, biggest first |
| 72 | Top vendors, with a bad top<br>`GET /stats/vendors?top=0` | nothing | **400** Bad Request | Status is 400 Bad Request; Error says: top must be a whole number from 1 to 100 |
| 73 | Top weaknesses<br>`GET /stats/cwes` | nothing | **200** OK | Status is 200 OK; Ten weaknesses, each a CWE ID |
| 74 | Added each year<br>`GET /stats/timeline` | nothing | **200** OK | Status is 200 OK; Years in order, ransomware never more than added |
| 75 | Severity<br>`GET /stats/severity` | nothing | **200** OK | Status is 200 OK; Only the six severity names |
| 76 | Summary<br>`GET /stats/summary` | nothing | **200** OK | Status is 200 OK; All four answers are there |

### Admin

| # | Request | Sends | Expects | Its tests check |
|---|---|---|---|---|
| 77 | List users, as admin<br>`GET /users` | header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; Never shows a password hash |
| 78 | List users, as a normal user<br>`GET /users` | header `x-access-token`: `{{token}}` | **403** Forbidden | Status is 403 Forbidden; Error says: only an admin can do this |
| 79 | Show the new user<br>`GET /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; It is the new user, with no password hash |
| 80 | Make the new user an admin<br>`PATCH /users/{{user_id}}` | `admin` = `true`<br>header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; The new user is now an admin |
| 81 | The new user can now list users<br>`GET /users` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK |
| 82 | Take admin away again<br>`PATCH /users/{{user_id}}` | `admin` = `false`<br>header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; The new user is not an admin |
| 83 | Change admin with a bad value<br>`PATCH /users/{{user_id}}` | `admin` = `yes`<br>header `x-access-token`: `{{admin_token}}` | **400** Bad Request | Status is 400 Bad Request; Error says: admin must be true or false |
| 84 | Wrong method<br>`PUT /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **405** Method Not Allowed | Status is 405 Method Not Allowed |
| 85 | Unknown address<br>`GET /nothing-here` | nothing | **404** Not Found | Status is 404 Not Found |
| 86 | Log out the new user<br>`POST /auth/logout` | header `x-access-token`: `{{token}}` | **200** OK | Status is 200 OK; Message says: you are logged out |
| 87 | Use the logged-out token<br>`GET /auth/me` | header `x-access-token`: `{{token}}` | **401** Unauthorized | Status is 401 Unauthorized; Error says: you logged out with this token |
| 88 | Refresh after logging out<br>`POST /auth/refresh` | `refresh_token` = `{{refresh_token}}` | **401** Unauthorized | Status is 401 Unauthorized; Error says: refresh token is not valid or has expired |
| 89 | Delete the new user<br>`DELETE /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **204** No Content | Status is 204 No Content; Sends no body |
| 90 | Delete them again<br>`DELETE /users/{{user_id}}` | header `x-access-token`: `{{admin_token}}` | **404** Not Found | Status is 404 Not Found; Error says: there is no user |
| 91 | Log out admin<br>`POST /auth/logout` | header `x-access-token`: `{{admin_token}}` | **200** OK | Status is 200 OK; Message says: you are logged out |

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
| **401** on requests after logging in | `{{token}}` is empty or expired | run the Log in request first, or the whole collection |
| Register fails with **400** `password must be at least 16 characters` | an old copy of the collection | import the collection again |
| Many failures in Assets and exposure | the catalogue is not loaded | `python data/import_data.py` |
| Requests 52 and 55 fail, and `version_status` is `unknown` in every row | the catalogue was imported before version matching was added, so it has no version ranges | `python data/import_data.py` |
