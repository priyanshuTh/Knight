# Knight: An API for Tracking Exploited Vulnerabilities

Knight is a RESTful API, written in Python with Flask and MongoDB, that stores the software vulnerabilities attackers are known to be exploiting, together with the official severity data for each one. Users record the software their organisation runs, and Knight tells them which of those vulnerabilities affect it, ranked by priority, with overdue fixes flagged under the UK Cyber Essentials 14-day rule. This README explains why the project exists, where its data comes from, how to set it up and test it, how each endpoint behaves, and the main design decisions behind it.

## Contents

1. [Background and Motivation](#1-background-and-motivation)
2. [What Knight Does](#2-what-knight-does)
3. [Data Sources](#3-data-sources)
4. [Technologies Used](#4-technologies-used)
5. [Installation and Running](#5-installation-and-running)
6. [Testing](#6-testing)
7. [API Endpoints](#7-api-endpoints)
8. [How the Exposure Report Works](#8-how-the-exposure-report-works)
9. [Project Structure](#9-project-structure)
10. [Design Decisions](#10-design-decisions)
11. [Limitations](#11-limitations)
12. [Future Work](#12-future-work)
13. [Use of Generative AI](#13-use-of-generative-ai)

---

## 1. Background and Motivation

Thousands of new vulnerabilities are published every year, and no organisation has the time or staff to patch all of them at once. The usual way of deciding what to fix first is the CVSS severity score, but a high score on its own says little about real risk, because most vulnerabilities are never actually exploited. A more useful question is which vulnerabilities attackers are using right now.

The Cybersecurity and Infrastructure Security Agency (CISA) answers that question with its Known Exploited Vulnerabilities (KEV) catalogue. It was set up under Binding Operational Directive in November 2021, and it only lists vulnerabilities for which there is reliable evidence of active exploitation (CISA, 2021). I chose it as the core dataset for Knight because it turns an unmanageable list into a shorter one where every entry genuinely matters.

Knight lets a user record the software their organisation runs and get back a prioritised list of the exploited vulnerabilities that affect it, so that the most urgent fixes come first.

## 2. What Knight Does

- **Data pipeline.** Four scripts download CISA's catalogue, the CVE record behind each entry and its EPSS score, reshape them into one document per vulnerability and merge them into MongoDB. When CISA publishes a new version, `update_kev.py` notices and updates the database without losing anything users have added.
- **Catalogue search.** The 1,767 vulnerabilities can be listed a page at a time, filtered by vendor, product, severity, CVSS range, CWE, date range, ransomware use and forensic triage, searched by keyword, and sorted.
- **Full CRUD.** Administrators can add, change and delete vulnerabilities. Logged-in users can add notes to any vulnerability, and change or delete their own.
- **User accounts.** Users register, then log in with HTTP Basic Auth to receive a JSON Web Token and a refresh token that keeps them logged in for up to 7 days. Passwords are stored only as bcrypt hashes, 5 wrong passwords lock a username for 15 minutes, logging out blacklists the token and ends its refresh token, and an administrator role protects the routes that change shared data. A user who forgets their password can reset it by email, choosing a 6-digit code or a link, and anyone can sign in with Google or Microsoft instead of a password. Logged-in users can change their password, which logs out their other sessions, or their email address, which only changes once a code sent to the new address comes back.
- **"Am I affected?"** Each user keeps a list of the software they run. One aggregation pipeline joins those assets to the catalogue, by vendor and product or by CPE name, and returns every matching vulnerability with a priority score, whether the asset's version is inside the affected version ranges of the CVE record, whether it has been fixed, how many days it has been open and whether it is overdue.
- **Reports.** Five reports summarise the whole catalogue: the top vendors, the most common weaknesses, a yearly timeline, the severity breakdown and an overall summary.
- **Validation and errors.** Every query parameter and form field is checked for type and range, unknown names are refused, and every error, including the database being unavailable, comes back as JSON with a suitable HTTP status code.
- **Alerts and a daily update.** `daily_update.py` loads CISA new catalogue, or else refreshes the EPSS scores, and is meant to run once a day. When an import adds a vulnerability, every user whose software it matches gets an alert to read through the API, unless the CVE record shows their version is not affected, and by email once a mail server is set up.
- **Automated tests.** A Postman collection of 136 requests runs 607 tests across all 51 endpoints.

## 3. Data Sources

Knight combines three authoritative sources, joined on the CVE identifier.

| Source                      | What Knight takes from it                                                                                                                                                                                           | Where it comes from                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| CISA KEV catalogue          | vendor, product, name and description of the vulnerability, the date CISA listed it, the remediation due date and required action, known ransomware use, the forensic triage flag, CWE identifiers and source links | `cisagov/kev-data`, CISA's official copy on GitHub (CISA, 2026)                 |
| CVE records (JSON 5 format) | the CVSS base score, severity and vector string (v3, or v4.0 where there is no v3 score), the affected products and version ranges, the CPE names, reference links, and the publication date                        | `CVEProject/cvelistV5`, the CVE Program's record repository (CVE Program, 2026) |
| EPSS scores                 | the Exploit Prediction Scoring System score, the probability that a vulnerability is exploited in the next 30 days, with its percentile and date                                                                    | FIRST's EPSS API, `api.first.org` (FIRST, 2026)                                 |

The data currently loaded is **catalogue version 2026.11.03, which contains 1,767 vulnerabilities**. Every one has a CVSS score: 1,686 from CVSS v3, and 81 that have so far only been scored under the newer CVSS v4.0 (Section 10.3). 623 are critical, 926 high, 208 medium and 10 low. 361 of the 1,767 are known to have been used in ransomware campaigns. 1,766 also have an EPSS score; the other, CVE-2026-118527, had not yet been scored by FIRST when the scores were downloaded, so its priority leaves EPSS out until the next update. The median EPSS score is 0.53, but almost a quarter are below 0.1, so even among exploited vulnerabilities the likelihood of attack varies widely.

### 3.1 How the data is reshaped

I did not store CISA's data exactly as it arrives. Each change below was made to make the data easier to query, or to keep it consistent with the rest of the API.

| In CISA's file                                                                      | In Knight                                                    | Reason                                                                                     |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `cveID`, `vendorProject`, `vulnerabilityName`, `shortDescription`, `requiredAction` | `cve_id`, `vendor`, `name`, `description`, `required_action` | snake_case names, consistent with Python and the rest of the API                           |
| `dateAdded`, `dueDate`, stored as text                                              | `date_added`, `due_date`, stored as dates                    | MongoDB can only sort, compare and calculate with real dates                               |
| `knownRansomwareCampaignUse`: "Known" or "Unknown"                                  | `ransomware_use`: true or false                              | a Boolean is simpler and less error-prone to filter on                                     |
| `forensicTriage`: "Yes" or "No"                                                     | `forensic_triage`: true or false                             | the same reason                                                                            |
| `notes`: links in one string, separated by semicolons                               | `sources`: a list of links                                   | a list can be used directly by a client; renamed so that `notes` is free for user comments |
| not present                                                                         | `notes`: a list of sub-documents                             | comments added by users                                                                    |
| from the CVE record                                                                 | `cvss`, `affected`, `references`, `date_published`           | the details added from the second source                                                   |
| the affected versions in the CVE record                                             | `version_check`: the version ranges as keys                  | lets the exposure report compare versions inside MongoDB (Section 8)                       |
| the CPE names in the CVE record                                                     | `cpes`: each as `vendor:product`                             | lets software be matched by its CPE name too (Section 8)                                   |
| not present                                                                         | `epss`: the `score`, `percentile` and `date` from FIRST      | how likely exploitation is, added to the priority (Section 8)                              |

`cvss` and `epss` are embedded documents, while `affected`, `references` and `notes` are lists of sub-documents, each with its own `_id`. `cvss.version` says which CVSS version the score comes from. A shortened example of a stored document, for CVE-2021-44228 ("Log4Shell"), is shown below; the long text is cut, and only the first of its 53 references is kept.

```json
{
  "cve_id": "CVE-2021-44228",
  "vendor": "Apache",
  "product": "Log4j2",
  "name": "Apache Log4j2 Remote Code Execution Vulnerability",
  "description": "Apache Log4j2 contains a vulnerability where JNDI features do not protect against ...",
  "required_action": "For all affected software assets for which updates exist, ...",
  "date_added": "2021-12-10",
  "due_date": "2021-12-24",
  "ransomware_use": true,
  "forensic_triage": false,
  "cwes": ["CWE-20", "CWE-400", "CWE-502"],
  "sources": ["https://nvd.nist.gov/vuln/detail/CVE-2021-44228"],
  "notes": [
    {
      "_id": "6ae0...d8d2",
      "username": "aoife",
      "text": "Upgraded Log4j2 to 2.17.1 ...",
      "created_at": "2026-10-27"
    }
  ],
  "cvss": {
    "base_score": 10,
    "severity": "CRITICAL",
    "vector": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H",
    "version": "3.1"
  },
  "affected": [
    {
      "_id": "6ae0...9292",
      "vendor": "Apache Software Foundation",
      "product": "Apache Log4j2",
      "versions": ["2.0-beta9 to before log4j-core*"]
    }
  ],
  "references": [
    {
      "_id": "6ae0...9293",
      "url": "https://logging.apache.org/log4j/2.x/security.html",
      "tags": []
    }
  ],
  "date_published": "2021-12-10",
  "epss": {
    "score": 0.99999,
    "percentile": 1.0,
    "date": "2026-11-03"
  },
  "version_check": {
    "ranges": [
      {
        "from": ".0000000002,beta.0000000009-",
        "before": ".0000000002.0000000003.0000000001-"
      },
      {
        "from": ".0000000002.0000000004-",
        "before": ".0000000002.0000000012.0000000002-"
      },
      { "from": ".0000000002.0000000013-", "before": ".0000000002.0000000015-" }
    ],
    "complete": true,
    "majors": [2]
  }
}
```

`version_check` holds the version ranges the CVE record lists as affected, here 2.0-beta9 to before 2.3.1, 2.4 to before 2.12.2 and 2.13.0 to before 2.15.0, written as keys that sort in version order (Section 8). It is only used inside the exposure report, so the API leaves it out of every reply. `cpes` holds the `vendor:product` of every CPE name the record lists, such as `cisco:adaptive_security_appliance_software`; Log4Shell's record has none. Once an administrator has changed a vulnerability, it also has an `edited_fields` list, such as `["description"]`, naming the fields an import must leave alone (Section 10.11).

### 3.2 Collections

| Collection        | What each document holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `vulnerabilities` | one vulnerability, as in the example above. Each note holds its author's `username`, the `text` and `created_at`, plus `edited_at` once it has been changed and `author_deleted` once its author's account has been deleted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `users`           | one account: `name`, `username`, `email`, the bcrypt `password` hash (empty for an account made by signing in with Google or Microsoft, which has `oauth` instead: the ID the provider gives the person, such as `{"google": "1098..."}`), the `admin` flag, `email_alerts` (whether alerts are emailed too), `created_at` and, once the password has been reset or changed, `password_changed_at` and `password_version`, plus two lists of sub-documents. Each entry in `assets` is a piece of software the user runs (`vendor`, `product`, `version`, `importance` from 1 to 3, `internet_facing` and `added_on`), and each entry in `fixed` is a vulnerability they have fixed (`cve_id` and `fixed_on`) |
| `blacklist`       | one logged-out `token` and the time it `expires_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `refresh_tokens`  | one login session: the `user_id`, a SHA-256 `token_hash` of its current refresh token and the time it `expires_at` (Section 10.12)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `failed_logins`   | one password try that has not succeeded: the `username` that was tried and the time it `expires_at`, 15 minutes later (Section 10.12)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `password_resets` | one account's password reset: the `user_id`, whether it was `send` as a `code` or a `link`, an HMAC `code_hash` of the code or a SHA-256 `token_hash` of the link's token, how many `emails_sent` and code `tries` there have been, and the time it `expires_at`: 10 minutes after a code is sent, or 15 after a link (Section 10.16)                                                                                                                                                                                                                                                                                                                                                                        |
| `email_changes`   | one waiting change of email address: the `user_id`, the `new_email`, an HMAC `code_hash` of the code sent to it, how many `emails_sent` and `tries` there have been, and the time it `expires_at`, 10 minutes after the latest code (Section 10.18)                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `alerts`          | one alert that a newly imported vulnerability matches a user's software: the `cve_id` and `name`, the asset's `vendor`, `product`, `version` and `asset_id`, its `version_status` (`affected`, or `unknown` when Knight can not tell), the `user_id`, `created_at`, and `emailed_at` once it has been emailed (Sections 10.13 and 10.15)                                                                                                                                                                                                                                                                                                                                                                     |
| `cpe_names`       | one CPE name that is CISA's name for some software written another way, used only to suggest names (Section 10.14): the `cpe` as `vendor:product`, such as `fortinet:fortios`, CISA's `vendor` and `product`, and its `source`, `records` for a link the import learned                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `imports`         | a single document (`_id: "kev"`) recording the catalogue `version` the database holds, a SHA-256 `fingerprint` of its contents, the `count`, the `cve_ids` it loaded and `imported_at` (Sections 10.1 and 10.2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### 3.3 Indexes

| Collection        | Index                                                 | What it is for                                                                     |
| ----------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `vulnerabilities` | `cve_id` (unique)                                     | finding a vulnerability by its ID quickly, and refusing duplicates                 |
|                   | `name` and `description` (text)                       | the keyword search, `q`                                                            |
|                   | `vendor` and `product` (compound)                     | matching vulnerabilities to the software a user runs                               |
|                   | `date_added` (descending)                             | listing the newest entries first                                                   |
|                   | `cvss.base_score` (descending)                        | filtering and sorting by severity                                                  |
|                   | `cpes`                                                | the `cpe` filter                                                                   |
| `cpe_names`       | `cpe` (unique)                                        | finding the CISA name for a CPE name; each has one                                 |
| `users`           | `username` (unique) and `email` (unique)              | refusing a second account with the same username or email                          |
|                   | `oauth.google` and `oauth.microsoft` (unique, sparse) | finding the account a provider's ID belongs to; sparse, as most accounts have none |
| `blacklist`       | `expires_at` (TTL)                                    | MongoDB deletes each token by itself once it would have expired                    |
|                   | `token`                                               | the check made on every request that needs a login                                 |
| `refresh_tokens`  | `token_hash` (unique)                                 | finding the session a refresh token belongs to                                     |
|                   | `expires_at` (TTL)                                    | MongoDB deletes each session once it has expired                                   |
| `failed_logins`   | `username`                                            | counting a username's recent failed logins                                         |
|                   | `expires_at` (TTL)                                    | MongoDB deletes each failure after 15 minutes                                      |
| `password_resets` | `user_id` (unique)                                    | finding an account's reset; each account has at most one                           |
|                   | `expires_at` (TTL)                                    | MongoDB deletes each reset once its code or link expires                           |
|                   | `token_hash` (unique, sparse)                         | finding the reset a link belongs to; sparse, as a code has none                    |
| `email_changes`   | `user_id` (unique)                                    | finding a user's waiting change; each has at most one                              |
|                   | `expires_at` (TTL)                                    | MongoDB deletes each change once its code expires                                  |
| `alerts`          | `user_id` and `created_at` (descending)               | listing a user's alerts, newest first                                              |

All of them are made by one function, `create_indexes()` in `data/common.py`. The import calls it before it writes anything, `seed_users.py` calls it after rebuilding the accounts, and `create_indexes.py` calls it after the data has been loaded with `mongoimport`. MongoDB skips any index that already exists.

## 4. Technologies Used

| Technology               | Version                                    | Role in the project                                                                                                      |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Python                   | 3.12 (3.11 or later needed)                | implementation language                                                                                                  |
| Flask                    | 3.1                                        | web framework and routing                                                                                                |
| MongoDB Community Server | 9.0 (5.0 or later needed, for `$dateDiff`) | document database                                                                                                        |
| PyMongo                  | 4.19                                       | MongoDB driver for Python                                                                                                |
| PyJWT                    | 2.15                                       | creating and checking login tokens                                                                                       |
| bcrypt                   | 5.0                                        | hashing passwords                                                                                                        |
| Authlib                  | 1.9                                        | sign-in with Google or Microsoft through OpenID Connect; it brings joserfc and cryptography to check their signed tokens |
| Requests                 | 2.34                                       | downloading the source data                                                                                              |
| python-dotenv            | 1.2                                        | reading settings from the `.env` file                                                                                    |
| MongoDB Database Tools   | 100.x                                      | `mongoexport` and `mongoimport`, only needed to make or load the data export                                             |
| Postman                  | current                                    | the automated test collection                                                                                            |
| gunicorn                 | 23.0                                       | the production web server inside the Docker image                                                                        |
| Docker Desktop           | Docker 28, Kubernetes 1.34                 | running Knight in containers, optional (Section 5.1 and 5.2)                                                             |

The exact version of every library is pinned in `requirements.txt`.

## 5. Installation and Running

All commands are run from the `knight` folder (the folder that holds `app.py`) and assume MongoDB is running on `127.0.0.1:27017`.

**Step 1: create a virtual environment and install the libraries.**

On Windows:

```
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

On macOS or Linux (on Ubuntu or Debian, run `sudo apt install python3-venv` first, as `python3 -m venv` does not work without it):

```
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

**Step 2: add the settings.** Copy `.env.example` to `.env`, and change `SECRET_KEY` to a long random string, for example the output of `python -c "import secrets; print(secrets.token_hex(32))"`. `SECRET_KEY` signs every login token, so it must never be shared or committed to Git.

| Setting                   | Required         | Meaning                                                                                                                                         |
| ------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`            | yes              | the MongoDB connection string, `mongodb://127.0.0.1:27017` in the template                                                                      |
| `DATABASE_NAME`           | yes              | the name of the database, `knight`                                                                                                              |
| `SECRET_KEY`              | yes, for the app | the key that signs login tokens                                                                                                                 |
| `CVE_URL`                 | no               | where `fetch_cve.py` downloads CVE records from; the CVE Program's `cvelistV5` repository if left out                                           |
| `KEV_URL`                 | no               | where `update_kev.py` downloads the catalogue from; CISA's `kev-data` repository if left out                                                    |
| `EPSS_URL`                | no               | where `fetch_epss.py` downloads EPSS scores from; FIRST's EPSS API if left out                                                                  |
| `SMTP_HOST`               | no               | the mail server that alert emails and reset codes are sent through; with none, Knight sends no email (Section 5.4)                              |
| `SMTP_PORT`               | no               | its port: 587 if left out, or 465 with `ssl`                                                                                                    |
| `SMTP_SECURITY`           | no               | `starttls` (the default), `ssl`, or `none` for a test server such as Mailpit, which is refused with a login                                     |
| `SMTP_USERNAME`           | no               | the login for the mail server, if it needs one                                                                                                  |
| `SMTP_PASSWORD`           | no               | its password                                                                                                                                    |
| `SMTP_FROM`               | no               | the address emails come from; `SMTP_USERNAME` if left out                                                                                       |
| `RESET_URL`               | no               | the page a reset link opens; Knight's own, `http://127.0.0.1:5001/reset-password`, if left out, which only works on the computer Knight runs on |
| `GOOGLE_CLIENT_ID`        | no               | the client ID Google gives Knight; sign-in with Google is off until it and the secret are set (Section 5.5)                                     |
| `GOOGLE_CLIENT_SECRET`    | no               | its secret                                                                                                                                      |
| `MICROSOFT_CLIENT_ID`     | no               | the same for Microsoft                                                                                                                          |
| `MICROSOFT_CLIENT_SECRET` | no               | its secret                                                                                                                                      |

If a required setting is missing or empty, every data script stops with a one-line message that names it, such as `ERROR: DATABASE_URL is missing from the .env file`, and `app.py` will not start, with an error that names the missing setting. `.env` must be saved as UTF-8. Copying `.env.example` keeps it that way, but `>` in Windows PowerShell 5.1 saves UTF-16, and then Knight stops with `.env is not saved as UTF-8`.

**Step 3: load the data**, in one of two ways.

_From the data export_, which is quickest. Unzip `knight_data.zip`, which is handed in with the code, into the `knight` folder, then import each collection and create the indexes:

```
mongoimport --db=knight --collection=vulnerabilities --file=vulnerabilities.json
mongoimport --db=knight --collection=users --file=users.json
mongoimport --db=knight --collection=imports --file=imports.json
mongoimport --db=knight --collection=alerts --file=alerts.json
mongoimport --db=knight --collection=blacklist --file=blacklist.json
mongoimport --db=knight --collection=refresh_tokens --file=refresh_tokens.json
mongoimport --db=knight --collection=failed_logins --file=failed_logins.json
mongoimport --db=knight --collection=password_resets --file=password_resets.json
mongoimport --db=knight --collection=email_changes --file=email_changes.json
python data/create_indexes.py
```

These commands use the database name `knight`, so `--db` needs changing if `DATABASE_NAME` is different. `mongoexport` does not save indexes, so `create_indexes.py` makes them again, including the text index that the keyword search needs and the unique indexes that refuse duplicates. The export has one file for each of Knight's collections except `cpe_names`, which came later, so run `python data/import_data.py` once after importing and it learns the CPE names. It holds catalogue version 2026.11.03, the five test accounts in Section 6, three example notes, and the alert that the update to this version made for `james`, who runs the Linux kernel named in the newly listed CVE-2026-46300. The other five files are empty, as their collections only hold short-lived entries such as logged-out tokens and reset codes, but importing them recreates every collection.

_Or from the files in the repository._ The repository holds the KEV catalogue, the saved CVE record for every entry in `data/cve/`, and their EPSS scores in `data/epss.json`, so nothing needs downloading:

```
python data/import_data.py
python data/seed_users.py
```

To move to CISA's newest catalogue instead, run `update_kev.py`. It downloads the newest catalogue and compares its SHA-256 fingerprint with the one stored in the `imports` collection. If the database already holds that version, it stops there. Otherwise it saves the new catalogue and runs `fetch_cve.py`, which downloads only the CVE records not yet in `data/cve/` (usually just a few), deletes the records of vulnerabilities no longer in the catalogue, downloads the EPSS scores, and merges everything into MongoDB. Pressing Ctrl+C keeps the records saved so far, so running the script again carries on where it stopped.

```
python data/update_kev.py
```

`python data/fetch_cve.py` does the same download, clean-up and import for the catalogue already in `data/`, without fetching a new one. If a vulnerability's record is missing from `data/cve/`, the import keeps the details the database already has for it instead of emptying them.

EPSS scores change every day, so `python data/fetch_epss.py` downloads all of them again from FIRST, 100 at a time, and imports them, without fetching a new catalogue or any CVE records. It only replaces `data/epss.json` once every score has arrived, so a failed download keeps the scores saved before.

`seed_users.py` adds the five test accounts in Section 6. It drops and rebuilds the `users` collection and empties `blacklist`, `refresh_tokens`, `failed_logins`, `alerts`, `password_resets` and `email_changes` each time it runs, so any other accounts are removed.

_Optionally, dummy users._ To try Knight with more data, `generate_users.py` adds dummy users: 100 by default, or any number from 1 to 100 given after the script name. Each one runs one to four of the 50 most common products in the catalogue, has some of those vulnerabilities marked as fixed, and has written a few notes. They are named `dummy_user01`, `dummy_user02` and so on, and all log in with `dummy-pass-2026`. Running the script again replaces them, and `remove` deletes them together with their notes:

```
python data/generate_users.py          # 100 dummy users
python data/generate_users.py remove   # delete them and their notes
```

`seed_users.py` also removes the dummy accounts, but not their notes, so `remove` is the cleaner way to take them out.

**Step 4: start the API.**

```
python app.py
```

The API then answers at `http://127.0.0.1:5001/api/v1`, and `http://127.0.0.1:5001/` returns "Knight is ready for a WAR!". Knight uses port 5001 instead of Flask's usual 5000, because Windows had reserved port 5000 on the machine it was developed on. Debug mode is off, so a crash returns a JSON error rather than Flask's debugger page.

### 5.1 Running with Docker

Docker runs Knight and a MongoDB of its own in containers, so nothing but Docker Desktop needs installing. The image is built from the `Dockerfile`: Python 3.12, the libraries in `requirements.txt`, then the code and the data files, run by an ordinary user rather than root, behind the gunicorn web server. `.dockerignore` keeps `.env`, `venv` and the Git history out of the image, so the secret key is never built into it. `docker-compose.yml` starts the two containers together, reads the settings from `.env`, and points Knight at the `mongo` container instead of `127.0.0.1`.

With Docker Desktop running, and `.env` made as in Step 2:

```
docker compose up --build -d
docker compose run --rm knight python data/import_data.py
docker compose run --rm knight python data/seed_users.py
```

The first command builds the image and starts both containers. The other two load the catalogue and the test accounts into the container's database, from the files inside the image. Knight then answers at `http://127.0.0.1:5001/api/v1` as before, so the Postman collection runs unchanged. If Knight is also running outside Docker, stop it first, as both use port 5001. `docker compose down` stops the containers; the data stays in the `mongo-data` volume until `docker compose down -v`.

### 5.2 Running on Kubernetes

The `k8s/` folder describes the same setup for Kubernetes, tested with the cluster built into Docker Desktop (Settings, Kubernetes, Enable). Everything goes into a `knight` namespace:

| File                   | What it creates                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `00-namespace.yaml`    | the `knight` namespace                                                                                                    |
| `10-config.yaml`       | a ConfigMap with the settings that are not secret                                                                         |
| `20-mongo.yaml`        | MongoDB as a StatefulSet with 1 GB of storage and at most 1 CPU core, and its Service                                     |
| `30-knight.yaml`       | the API as a Deployment of two copies, each limited to 1 CPU core and 256 MB, and a LoadBalancer Service in front of them |
| `40-setup-job.yaml`    | a Job that loads the catalogue and the test accounts once                                                                 |
| `50-daily-update.yaml` | a CronJob that runs the daily update at 06:00 UTC (Section 5.3)                                                           |

`SECRET_KEY` is kept in a Kubernetes Secret, made with a command so that it is never written into a file. From the `knight` folder:

```
docker build -t knight:1.0 .
kubectl apply -f k8s/00-namespace.yaml
kubectl create secret generic knight-secret -n knight --from-literal=SECRET_KEY=$(venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))")
kubectl apply -f k8s/
kubectl wait --for=condition=complete job/knight-setup -n knight --timeout=180s
kubectl get service knight -n knight
```

The `$(venv\Scripts\python.exe ...)` part works in PowerShell. On macOS or Linux, use `$(venv/bin/python ...)` instead.

The setup Job usually restarts once or twice while MongoDB is still starting, then shows `Completed`. The `knight` Service is a LoadBalancer, which Docker Desktop publishes on the computer itself: once `kubectl get service` shows `localhost` as its external IP, the cluster's Knight answers at `http://127.0.0.1:5001` with nothing more to run. Port 5001 then stays taken for as long as Knight runs in the cluster, so before running Knight with `python app.py` or Docker Compose, stop the cluster's copies with `kubectl scale deployment/knight --replicas=0 -n knight` (and `--replicas=2` to bring them back). On a cluster without LoadBalancer support, `kubectl port-forward service/knight 5001:5001 -n knight` does the same job for as long as it runs, but it is a debugging tunnel and is not suitable for load tests. Each copy of Knight has two health checks: Kubernetes restarts a copy that stops answering at `/`, and only sends requests to copies whose `vulnerabilities` endpoint works, which needs MongoDB. A copy being replaced, for example in an update, keeps answering for 5 seconds while requests move to the new copies, so a rolling update loses no requests: in a test, 0 of 8,163 requests failed during a restart, against 71 of 4,452 without the pause. Because Knight keeps no state of its own (logins are tokens, and logouts are stored in MongoDB), either copy can answer any request. `kubectl get pods -n knight` shows what is running, and `kubectl delete namespace knight` removes all of it.

### 5.3 Running the daily update

CISA adds entries to its catalogue several times a week, and FIRST updates EPSS every day, so `data/daily_update.py` is meant to run once a day. It runs `update_kev.py`, which loads CISA new catalogue if there is one, together with the new CVE records and the EPSS scores; if there is nothing new, it downloads fresh EPSS scores and imports them instead. Either way, a vulnerability that the import adds for the first time gives an alert to every user whose software it matches, unless their version is not affected (Section 10.13). It exits with code 1 if something fails, so a scheduler can report the failure.

The schedule lives outside Knight, in the operating system or in Kubernetes. A timer inside the API would run once in every gunicorn worker, and not at all while the API was stopped.

| Where Knight runs | How to run the update every day at 06:00                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows           | `schtasks /Create /TN "Knight daily update" /SC DAILY /ST 06:00 /TR "C:\path\to\knight\venv\Scripts\python.exe C:\path\to\knight\data\daily_update.py"` |
| Linux or macOS    | the cron line `0 6 * * * cd /path/to/knight && venv/bin/python data/daily_update.py >> daily_update.log 2>&1`                                           |
| Docker Compose    | the same, with the command `docker compose run --rm knight python data/daily_update.py`                                                                 |
| Kubernetes        | nothing more: `kubectl apply -f k8s/` creates the `knight-daily-update` CronJob from `k8s/50-daily-update.yaml`                                         |

To run it at once instead: `python data/daily_update.py`, or `kubectl create job --from=cronjob/knight-daily-update knight-update-now -n knight` on Kubernetes. Each Kubernetes run starts from the files built into the image, so it downloads any CVE records that are newer than the image; rebuilding the image now and then keeps those downloads small.

### 5.4 Email

Knight sends three kinds of email once it knows a mail server to send through: a summary of each user's new alerts after every import (Section 10.15), the code or link that resets a forgotten password (Section 10.16), and the code that confirms a new email address (Section 10.18). A reset link opens Knight's own page at `http://127.0.0.1:5001/reset-password`, or the page `RESET_URL` names, such as a front end's. Until `SMTP_HOST` is set, no email is sent, `auth/forgot-password` and `PUT auth/me/email` return 503, and everything else works as before. Users can turn the alert emails off with `PATCH auth/me` and `email_alerts=false`; reset codes are still sent, because the user has just asked for one. Addresses at the domains kept for examples, such as `example.com`, are skipped, so the test and dummy accounts never get any. To try a reset, register an account with another address, as [postman/TESTING.md](postman/TESTING.md#resetting-a-password-by-hand) describes.

To see the emails without sending any for real, run Mailpit, a test mail server that keeps every email and shows it at `http://127.0.0.1:8025`. With Docker Desktop running:

```
docker run -d --name mailpit -p 1025:1025 -p 8025:8025 axllent/mailpit:v1.31
```

then set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025` and `SMTP_SECURITY=none` in `.env`; `.env.example` has these lines ready. Docker Compose starts Mailpit by itself and always sends Knight's email to it, whatever `.env` says, because `127.0.0.1` inside a container is the container itself.

**Sending to real users.** Running a mail server of one's own is not worth it: mail from a home or university connection is usually refused or marked as spam. Knight sends through an existing provider's SMTP server instead, logged in as an account there:

| Provider                              | `SMTP_HOST`         | `SMTP_PORT` | `SMTP_SECURITY` | `SMTP_USERNAME`   | `SMTP_PASSWORD`                                                                                                             |
| ------------------------------------- | ------------------- | ----------- | --------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Gmail                                 | `smtp.gmail.com`    | `587`       | `starttls`      | the Gmail address | an app password, made under Google Account, Security, 2-Step Verification, App passwords; the normal password does not work |
| SendGrid                              | `smtp.sendgrid.net` | `587`       | `starttls`      | `apikey`          | an API key from SendGrid's settings                                                                                         |
| Others, such as Mailgun or Amazon SES | from the provider   | `587`       | `starttls`      | from the provider | from the provider                                                                                                           |

`SMTP_FROM` must be the account's own address, or one the provider has verified, or the email is refused or lands in spam. Gmail suits a small project and allows a few hundred emails a day; a service such as SendGrid is the usual choice for a real product, as it handles bounces and spam reports. Knight refuses to log in without encryption, so with an `SMTP_USERNAME`, `SMTP_SECURITY` must be `starttls` or `ssl`. `RESET_URL` must then be the public address of the reset page, such as `https://knight.example.org/reset-password`, because a link to `127.0.0.1` only works on the computer Knight runs on, and Knight itself must be served over HTTPS, as passwords and reset tokens travel to it. With Docker Compose, change the four `SMTP_` lines in `docker-compose.yml`, or remove them so the ones in `.env` are used. With Kubernetes, the settings go in `k8s/10-config.yaml`, which has them ready to uncomment, and the password in the Secret: add `--from-literal=SMTP_PASSWORD=<the password>` to the `kubectl create secret` command in Section 5.2. The daily update's CronJob reads the Secret too, as it emails the alerts.

### 5.5 Sign-in with Google or Microsoft

Users can sign in with a Google account or a personal Microsoft account (Outlook.com, Hotmail or Live) instead of a password (Section 10.17). The first sign-in makes a Knight account from the name and email the provider shares, with a username made from the email, and later ones log into it. Each provider stays off until `.env` has its client ID and secret, which come from registering Knight with the provider, at no cost.

**Google.** In the Google Cloud console (`console.cloud.google.com`), create a project and set up its OAuth consent screen, adding yourself as a test user. Then create an OAuth client of type _Web application_, with the authorised redirect URI `http://localhost:5001/api/v1/auth/oauth/google/callback`, and put its client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

**Microsoft.** In the Azure portal (`portal.azure.com`), under App registrations, register a new application for _Personal Microsoft accounts only_, with a _Web_ redirect URI of `http://localhost:5001/api/v1/auth/oauth/microsoft/callback`. Its _Application (client) ID_ goes in `.env` as `MICROSOFT_CLIENT_ID`. Under Certificates & secrets, make a client secret and put its _Value_ in `MICROSOFT_CLIENT_SECRET`.

Restart Knight and open `http://localhost:5001/api/v1/auth/oauth/google` in a browser. Use `localhost` rather than `127.0.0.1`, because the address must match the redirect URI exactly, and Microsoft only allows `http://` for `localhost`. After the sign-in, the browser shows Knight's reply, `{"token": "...", "refresh_token": "...", "username": "..."}`, which works like a login; it is 201 the first time, when the account is made. `auth/oauth` lists the providers that are set up, for a front end to show its buttons. On a public server, the redirect URIs use its HTTPS address instead. With Docker Compose the settings come from `.env` as they are, and with Kubernetes the client IDs go in the ConfigMap and the secrets in `knight-secret`.

## 6. Testing

The Postman collection needs the API running and the test accounts loaded, because it logs in as `admin`. Import `postman/Knight.postman_collection.json` and `postman/Knight.postman_environment.json` into Postman, choose the Knight environment (its `base_url` is `http://127.0.0.1:5001/api/v1`), and run the collection in the Collection Runner. **[postman/TESTING.md](postman/TESTING.md)** is a guide for testers: it lists every request with the keys and values it sends, the status code it expects and what its tests check.

The 136 requests are grouped into seven folders (Auth, Vulnerabilities, Notes, Assets and exposure, Stats, CPE names, and Admin), use all 51 endpoints and run 607 tests. Each request has its own tests on the status code and, for most, the content of the reply, and a collection-level script adds three checks to every request: that it answers in under a second (two for changing the password, which runs bcrypt twice, as it checks the old password and hashes the new one), that it sends JSON (except for a 204), and that every error has the `{"error": ...}` shape. The run registers a new user with a unique name (`tester` followed by a timestamp), adds and removes its own test vulnerability, notes and CPE name, and deletes the new user at the end, so it can be run again and again without changing the catalogue or the test accounts. The three requests that ask for a reset code or link expect 202, or 503 when no mail server is set up, so the run passes either way and counts 607 tests both times: a 503 gets the error-shape check, and a 202 checks how long the code or link works in its place. The three sign-in requests check what needs no browser: the list of providers, an unknown provider and a callback that was never started. A whole sign-in needs a browser and a Google or Microsoft account, so it is [tested by hand](postman/TESTING.md#signing-in-with-google-or-microsoft-by-hand). A real reset code or link only arrives by email, so [TESTING.md](postman/TESTING.md#resetting-a-password-by-hand) also lists the steps for testing a whole reset by hand with Mailpit, and [a change of email address](postman/TESTING.md#changing-the-email-address-by-hand).

**Load testing.** `postman/Knight_load_test.postman_collection.json` holds seven read-only requests (the list, a filter, a keyword search, one vulnerability, its references and two reports) for a Postman performance test, with a check that every reply is `200` JSON. It deliberately leaves out logins, which are slow on purpose because bcrypt is built to resist password guessing, and anything that writes to the database. In Postman, open the collection's Run, choose Performance, set a fixed load of 5 to 10 virtual users for a minute or two with the Knight environment, and run it. Error % (requests with no reply at all) and Failure % (replies that failed the check) should both be 0.

The test accounts, created by `seed_users.py` and included in the export:

| Username | Password          | Role and software                                                                                                      |
| -------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `admin`  | `admin-pass-2026` | administrator, no software                                                                                             |
| `aoife`  | `aoife-pass-2026` | Microsoft Windows, Apache Log4j2 and Microsoft Exchange Server; has already marked Log4Shell (CVE-2021-44228) as fixed |
| `james`  | `james-pass-2026` | Apache Tomcat, Linux Kernel and Roundcube Webmail                                                                      |
| `mei`    | `mei-pass-2026`   | Apple macOS, Google Chromium V8 and Adobe Acrobat and Reader                                                           |
| `seun`   | `seun-pass-2026`  | Fortinet FortiOS, Cisco IOS and IOS XE Software, and Palo Alto Networks PAN-OS                                         |

These passwords are for the local test accounts only. `seed_users.py` saves the accounts straight into MongoDB, so their passwords can be shorter than the 16 characters that registering through the API requires.

## 7. API Endpoints

Every address starts with `http://127.0.0.1:5001/api/v1/`. Request bodies are form data (`x-www-form-urlencoded`). A logged-in user sends their token in the `x-access-token` header. In the "Who" column, _Anyone_ needs no token, _Logged in_ needs a valid token and _Admin_ needs an administrator's token.

| Method | Address                                    | Purpose                                                                                 | Who                    | Status codes                                |
| ------ | ------------------------------------------ | --------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------- |
| POST   | `auth/register`                            | Register an account                                                                     | Anyone                 | 201, 400, 409                               |
| POST   | `auth/login`                               | Log in with Basic Auth and get a token and a refresh token                              | Anyone                 | 200, 401, 429                               |
| POST   | `auth/refresh`                             | Swap a refresh token for a new token and refresh token                                  | Anyone                 | 200, 400, 401                               |
| POST   | `auth/logout`                              | Log out: the token is blacklisted and its refresh token ends                            | Logged in              | 200, 401                                    |
| GET    | `auth/me`                                  | Show my own account                                                                     | Logged in              | 200, 401                                    |
| PATCH  | `auth/me`                                  | Change my settings: whether alerts are emailed                                          | Logged in              | 200, 400, 401                               |
| PUT    | `auth/me/password`                         | Change my password; my other sessions are logged out                                    | Logged in              | 200, 400, 401, 403, 429                     |
| PUT    | `auth/me/email`                            | Change my email, step 1: a code goes to the new address                                 | Logged in              | 202, 400, 401, 403, 409, 429, 503           |
| POST   | `auth/me/email/confirm`                    | Change my email, step 2: the code makes it my address                                   | Logged in              | 200, 400, 401, 409                          |
| POST   | `auth/forgot-password`                     | Email me a code or a link to reset my password                                          | Anyone                 | 202, 400, 503                               |
| POST   | `auth/reset-password`                      | Set a new password with the code or link, which logs me out everywhere                  | Anyone                 | 200, 400                                    |
| GET    | `auth/oauth`                               | List the providers this server can sign in with                                         | Anyone                 | 200, 400                                    |
| GET    | `auth/oauth/<provider>`                    | Start signing in with `google` or `microsoft`: redirects to its sign-in page            | Anyone                 | 302, 400, 404, 502, 503                     |
| GET    | `auth/oauth/<provider>/callback`           | Where the provider sends the browser back: logs in, or makes an account the first time  | Anyone                 | 200, 201, 400, 401, 403, 404, 409, 502, 503 |
| GET    | `vulnerabilities`                          | List the catalogue, with filters, keyword search, sorting and pages                     | Anyone                 | 200, 400                                    |
| POST   | `vulnerabilities`                          | Add a vulnerability                                                                     | Admin                  | 201, 400, 401, 403, 409                     |
| GET    | `vulnerabilities/<cve_id>`                 | Show one vulnerability in full                                                          | Anyone                 | 200, 400, 404                               |
| PUT    | `vulnerabilities/<cve_id>`                 | Change a vulnerability                                                                  | Admin                  | 200, 400, 401, 403, 404                     |
| DELETE | `vulnerabilities/<cve_id>`                 | Delete a vulnerability                                                                  | Admin                  | 204, 400, 401, 403, 404                     |
| DELETE | `vulnerabilities/<cve_id>/edited/<field>`  | Unmark a field an admin edited, so the next import restores CISA's value                | Admin                  | 204, 400, 401, 403, 404                     |
| GET    | `vulnerabilities/<cve_id>/references`      | Show a vulnerability's references                                                       | Anyone                 | 200, 400, 404                               |
| GET    | `vulnerabilities/<cve_id>/notes`           | List the notes on a vulnerability                                                       | Anyone                 | 200, 400, 404                               |
| POST   | `vulnerabilities/<cve_id>/notes`           | Add a note                                                                              | Logged in              | 201, 400, 401, 404                          |
| GET    | `vulnerabilities/<cve_id>/notes/<note_id>` | Show one note                                                                           | Anyone                 | 200, 400, 404                               |
| PUT    | `vulnerabilities/<cve_id>/notes/<note_id>` | Edit a note                                                                             | Its author or an admin | 200, 400, 401, 403, 404                     |
| DELETE | `vulnerabilities/<cve_id>/notes/<note_id>` | Delete a note                                                                           | Its author or an admin | 204, 400, 401, 403, 404                     |
| GET    | `users/me/assets`                          | List my software                                                                        | Logged in              | 200, 401                                    |
| POST   | `users/me/assets`                          | Add a piece of software                                                                 | Logged in              | 201, 400, 401, 409                          |
| GET    | `users/me/assets/<asset_id>`               | Show one of my assets                                                                   | Logged in              | 200, 400, 401, 404                          |
| PUT    | `users/me/assets/<asset_id>`               | Change an asset's version, importance or internet facing                                | Logged in              | 200, 400, 401, 404                          |
| DELETE | `users/me/assets/<asset_id>`               | Delete one of my assets                                                                 | Logged in              | 204, 400, 401, 404                          |
| GET    | `users/me/exposure`                        | Which exploited vulnerabilities affect my software, by priority, with fixed and overdue | Logged in              | 200, 400, 401                               |
| GET    | `users/me/fixed`                           | List what I have fixed                                                                  | Logged in              | 200, 401                                    |
| PUT    | `users/me/fixed/<cve_id>`                  | Mark a vulnerability as fixed                                                           | Logged in              | 201, 200, 400, 401, 404                     |
| DELETE | `users/me/fixed/<cve_id>`                  | Take it off my fixed list                                                               | Logged in              | 204, 400, 401, 404                          |
| GET    | `users/me/alerts`                          | List my alerts: new vulnerabilities in my software, newest first                        | Logged in              | 200, 400, 401                               |
| DELETE | `users/me/alerts/<alert_id>`               | Dismiss one of my alerts                                                                | Logged in              | 204, 400, 401, 404                          |
| DELETE | `users/me/alerts`                          | Clear all my alerts                                                                     | Logged in              | 204, 401                                    |
| GET    | `stats/vendors`                            | The vendors with the most vulnerabilities                                               | Anyone                 | 200, 400                                    |
| GET    | `stats/cwes`                               | The most common weaknesses (CWEs)                                                       | Anyone                 | 200, 400                                    |
| GET    | `stats/timeline`                           | How many were added each year, and how many are used by ransomware                      | Anyone                 | 200, 400                                    |
| GET    | `stats/severity`                           | How many are low, medium, high or critical (or none, a score of 0), or have no score    | Anyone                 | 200, 400                                    |
| GET    | `stats/summary`                            | The total, ransomware count, average score and five newest                              | Anyone                 | 200, 400                                    |
| GET    | `cpe-names`                                | List the CPE names Knight knows CISA's name for, to suggest names                       | Anyone                 | 200, 400                                    |
| GET    | `cpe-names/<cpe>`                          | Show CISA's name for one CPE name, in full or as `vendor:product`                       | Anyone                 | 200, 400, 404                               |
| POST   | `cpe-names`                                | Give a CPE name CISA's name                                                             | Admin                  | 201, 400, 401, 403, 409                     |
| DELETE | `cpe-names/<cpe>`                          | Forget CISA's name for a CPE name                                                       | Admin                  | 204, 400, 401, 403, 404                     |
| GET    | `users`                                    | List users, without password hashes                                                     | Admin                  | 200, 400, 401, 403                          |
| GET    | `users/<user_id>`                          | Show one user                                                                           | Admin                  | 200, 400, 401, 403, 404                     |
| PATCH  | `users/<user_id>`                          | Give or take away admin rights                                                          | Admin                  | 200, 400, 401, 403, 404                     |
| DELETE | `users/<user_id>`                          | Delete a user                                                                           | Admin                  | 204, 400, 401, 403, 404                     |

Two codes are left out of the table because any endpoint can return them: 405 when the address exists but does not accept the method, and 503 when MongoDB cannot be reached. Outside the API, `http://127.0.0.1:5001/reset-password` is the page a reset link opens (Section 10.16).

A few rules sit behind these codes. Only a note's author or an administrator can change or delete it. An administrator cannot remove their own admin rights or delete their own account (403), so Knight can never be left without one by mistake. A vulnerability can only be marked as fixed if it affects one of the user's assets (400 otherwise); marking it a second time returns 200 instead of 201 and does not add it twice. Adding the same software twice returns 409.

### 7.1 Query parameters

| Endpoint                                            | Parameter                        | What it accepts                                                            |
| --------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------- |
| `vulnerabilities`                                   | `page`, `page_size`              | 1 to 10,000 and 1 to 100; the defaults are 1 and 10                        |
|                                                     | `vendor`                         | one or more vendor names, exactly as in the catalogue, separated by commas |
|                                                     | `product`                        | part of a product name, in any case                                        |
|                                                     | `severity`                       | `none`, `low`, `medium`, `high` or `critical`, separated by commas         |
|                                                     | `cwe`                            | one or more CWE IDs, such as `CWE-79,CWE-787`                              |
|                                                     | `cpe`                            | a CPE name, in full or as `vendor:product`                                 |
|                                                     | `min_cvss`, `max_cvss`           | a CVSS score from 0 to 10                                                  |
|                                                     | `from`, `to`                     | a date added to the catalogue, as `YYYY-MM-DD`                             |
|                                                     | `ransomware`, `forensic`         | `true` or `false`                                                          |
|                                                     | `q`                              | words to search for in the name and description                            |
|                                                     | `sort`                           | `date_added` (the default), `date_published`, `cvss`, `vendor` or `cve_id` |
|                                                     | `order`                          | `desc` (the default) or `asc`                                              |
| `users/me/exposure`                                 | `page`, `page_size`              | as above                                                                   |
|                                                     | `min_priority`                   | the lowest priority to include, from 0 to 21                               |
|                                                     | `ransomware`, `fixed`, `overdue` | `true` or `false`                                                          |
|                                                     | `version_status`                 | `affected`, `unaffected` or `unknown`, separated by commas                 |
| `stats/vendors`, `stats/cwes`                       | `top`                            | how many rows to return, from 1 to 100; the default is 10                  |
| `users`                                             | `page`, `page_size`              | as above                                                                   |
| `users/me/alerts`                                   | `page`, `page_size`              | as above                                                                   |
| `cpe-names`                                         | `page`, `page_size`              | as above                                                                   |
|                                                     | `search`                         | part of the CPE name, vendor or product, in any case                       |
| `stats/timeline`, `stats/severity`, `stats/summary` | none                             |                                                                            |

The parameters can be combined, for example `vulnerabilities?vendor=Microsoft&severity=critical&ransomware=true&sort=cvss`. A keyword search adds a `score` to each result, and without a `sort` the best matches come first. On all of these endpoints an unknown parameter is refused with a message that lists the allowed ones, so a typing mistake such as `vendr` cannot go unnoticed.

The list of vulnerabilities, the exposure report, the list of users and the CPE names come in pages, in the shape `{"page": 1, "page_size": 10, "pages": 177, "total": 1767, "results": [...]}`.

### 7.2 Request bodies

| Endpoint                                                                                 | Fields                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `auth/register`                                                                     | `name` (up to 100 characters), `username` (3 to 30 letters, digits or underscores, saved in lower case; names like `dummy_user01` are kept for the dummy users), `email` and `password` (at least 16 characters and at most 72 bytes, the most bcrypt can use); all four are required                             |
| POST `auth/login`                                                                        | no body: the username and password are sent with Basic Auth                                                                                                                                                                                                                                                       |
| POST `auth/refresh`                                                                      | `refresh_token`, from logging in or from the last refresh                                                                                                                                                                                                                                                         |
| PATCH `auth/me`                                                                          | `email_alerts`: `true` or `false`                                                                                                                                                                                                                                                                                 |
| PUT `auth/me/password`                                                                   | `current_password` and `new_password` (the same rules as registering)                                                                                                                                                                                                                                             |
| PUT `auth/me/email`                                                                      | `email`, the new address, and `password`, the current one                                                                                                                                                                                                                                                         |
| POST `auth/me/email/confirm`                                                             | `code`, the 6 digits from the email                                                                                                                                                                                                                                                                               |
| POST `auth/forgot-password`                                                              | `email`, and `send`: `code` (6 digits that work for 10 minutes; the default) or `link` (a link to the reset page that works for 15 minutes)                                                                                                                                                                       |
| POST `auth/reset-password`                                                               | either `email` and `code` (the 6 digits from the email), or `token` (from the link, which the reset page sends by itself); and `password`, the new one, with the same rules as registering                                                                                                                        |
| POST `vulnerabilities`                                                                   | required: `cve_id`, `vendor`, `product`, `name` and `description`; optional: `required_action`, `date_added` and `due_date` (as `YYYY-MM-DD`), `ransomware_use` (`true` or `false`), `cwes` (separated by commas) and `cvss_score` (0 to 10, rounded to one decimal place, from which the severity is worked out) |
| PUT `vulnerabilities/<cve_id>`                                                           | any of the same fields except `cve_id`, at least one                                                                                                                                                                                                                                                              |
| POST `vulnerabilities/<cve_id>/notes` and PUT `vulnerabilities/<cve_id>/notes/<note_id>` | `text`, up to 1,000 characters                                                                                                                                                                                                                                                                                    |
| POST `users/me/assets`                                                                   | required: `vendor` and `product`; optional: `version`, `cpe` (a CPE name, whose version is used when `version` is left out), `importance` (1, 2 or 3; 2 if left out) and `internet_facing` (`true` or `false`; `false` if left out)                                                                               |
| PUT `users/me/assets/<asset_id>`                                                         | `version`, `cpe` (a CPE name with a version also sets `version`, unless `version` is sent too), `importance` or `internet_facing`, at least one                                                                                                                                                                   |
| PATCH `users/<user_id>`                                                                  | `admin`: `true` or `false`                                                                                                                                                                                                                                                                                        |
| POST `cpe-names`                                                                         | all required: `cpe` (a CPE name, in full or as `vendor:product`), and `vendor` and `product`, which must name software in the catalogue, ignoring capitals; CISA's spelling is saved                                                                                                                              |

Text is trimmed, must not be empty and cannot contain a null character. A user's `name` and the software fields (`vendor`, `product`, `version` and `cpe`) must also stay on one line, with no line breaks or other control characters, because they are written into emails, and a line break would let someone add lines of their own to an email Knight sends. An unknown field is refused in the same way as an unknown parameter. When software is added, Knight looks up its vendor and product in the catalogue, ignoring capitals, and saves the catalogue's spelling, so `apache` and `log4j2` are stored as `Apache` and `Log4j2` and still match.

### 7.3 Replies and errors

Adding a vulnerability, note, asset or CPE name returns 201 with the new item's full address, such as `{"url": "http://127.0.0.1:5001/api/v1/users/me/assets/<asset_id>"}`, and changing one returns 200 with the same. Adding software also returns how many known vulnerabilities it has. Registering, logging out, marking a fix, and asking for or using a reset code or link return a short `message`, logging in and refreshing return `{"token": "...", "refresh_token": "..."}`, as do signing in with Google or Microsoft, which adds the `username`, and changing the password, which adds a `message`, and a delete returns 204 with no body. Dates are sent as `YYYY-MM-DD`, MongoDB IDs as plain strings, and each document's fields keep the order they were saved in.

Every error has the same shape, `{"error": "<message>"}`, so a client only has to handle one format:

| Status                    | When it is used                                                                                                                                                                              | Example                              |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 400 Bad Request           | a value is missing, of the wrong type or out of range, a name is unknown, or a reset code or link is wrong or has expired                                                                    | `vulnerabilities?min_cvss=high`      |
| 401 Unauthorized          | no token, a wrong password, or a token that is invalid, expired, logged out or older than a password reset; or a sign-in with Google or Microsoft that was cancelled or could not be checked | `auth/me` with no token              |
| 403 Forbidden             | logged in, but not allowed; a sign-in with no verified email; or a wrong current password when changing the password or email                                                                | a normal user adding a vulnerability |
| 404 Not Found             | the item or the address does not exist                                                                                                                                                       | `vulnerabilities/CVE-1999-0001`      |
| 405 Method Not Allowed    | the address does not accept that method; the `Allow` header lists the ones it does                                                                                                           | PUT `users/<user_id>`                |
| 409 Conflict              | the item already exists, or a sign-in with Google or Microsoft uses the email of a password account, or a new email address is already registered                                            | registering a username twice         |
| 429 Too Many Requests     | 5 wrong passwords for a username in 15 minutes, at login or when changing the password or email, or too many email codes; `Retry-After` gives the wait                                       | a 6th wrong password in a row        |
| 500 Internal Server Error | Knight itself failed; the details are hidden                                                                                                                                                 | none expected                        |
| 502 Bad Gateway           | Google or Microsoft could not be reached during a sign-in                                                                                                                                    | signing in while offline             |
| 503 Service Unavailable   | MongoDB did not answer within five seconds, or a reset code or a new email address is asked for with no mail server set up, or a sign-in provider has no settings                            | any request while MongoDB is stopped |

## 8. How the Exposure Report Works

The report is built by one aggregation pipeline on the `users` collection (`blueprints/exposure/exposure.py`). It starts from the logged-in user's document, puts in the user's assets with a key for each version (see Versions below), makes one document per asset with `$unwind`, joins each asset to the vulnerabilities with the same vendor and product (ignoring capitals, because CISA spells a few products two ways, such as `Drupal core` and `Drupal Core`), or whose CVE record lists the asset's CPE name, using `$lookup`, and makes one row for each asset and vulnerability pair. `$addFields` then works out whether the asset's version is affected, the priority, whether the vulnerability is fixed, how many days it has been open and whether it is overdue, and `$facet` returns the total and one page in a single trip to the database.

**Priority.** Each row gets a priority from 0 to 21, rounded to one decimal place:

| Part                         | Points                           |
| ---------------------------- | -------------------------------- |
| CVSS base score              | 0 to 10 (0 if there is no score) |
| Used by ransomware           | +3                               |
| EPSS score (0 to 1) × 3      | 0 to 3                           |
| The asset is internet facing | +2                               |
| The asset's importance       | +1, +2 or +3                     |

For example, Log4Shell on the test user `aoife`'s Log4j2 server, which is internet facing and rated as most important, scores 10 + 3 + 3.0 (EPSS 0.99999) + 2 + 3 = 21, the maximum. EPSS (FIRST, 2026) is the probability that a vulnerability will be exploited in the next 30 days. Every vulnerability in the catalogue has already been exploited somewhere, but EPSS still separates the ones attackers are using widely from the ones seen once, so it gets the same weight as known ransomware use.

**Versions.** Matching on vendor and product alone would give a patched Log4j2 2.17.1 the same answer as 2.14.1, so each row also gets a `version_status`, using the same three words as the CVE records: `affected`, `unaffected` or `unknown`. When the catalogue is imported, `cve_records.py` reads the versions each CVE record lists as affected (a `version` with `lessThan` or `lessThanOrEqual`, or a single version, plus the `changes` list that switches a range off and on, as Log4Shell's does) and stores them as `version_check` ranges. MongoDB compares text one character at a time, so `2.9` would come after `2.15`. `versions.py` therefore turns each version into a key in which every number is padded to ten digits and a test release such as `2.0-beta9` comes before `2.0` itself. These keys sort in version order, so the pipeline can compare them with `$lte` and `$lt`. The key for the asset's version is worked out in Python when the report is asked for, so assets saved earlier need no change. A row is:

- `affected` when the asset's version is inside one of the ranges;
- `unaffected` when it is outside all of them, every affected entry in the record could be read, and the record uses the same first number as the asset, so that `Exchange Server 2019` is never compared with build numbers such as `15.2`;
- `unknown` in every other case: the asset has no version, its version is not a version number (Windows `11 24H2`), or the CVE record has no ranges Knight can read.

When a CVE record lists several products, only those whose name contains the KEV product are used, such as `Apache Log4j2` for `Log4j2`, or all of them if none do. 759 of the 1,767 saved CVE records have ranges Knight can read. For the test accounts, `aoife`'s Log4j2 2.14.1 is affected by both Log4j2 entries, and changing it to 2.17.1 makes both unaffected, while `seun`'s FortiOS 7.2.4 is affected by CVE-2024-21762 but not by CVE-2022-42475, which only reaches 7.2.2. A short version such as `10.2` is read as `10.2.0`.

**CPE names.** CISA names products in its own words, and not always the same way: the Cisco ASA appears both as `Adaptive Security Appliance (ASA)` and as `Adaptive Security Appliance (ASA) and Firepower Threat Defense (FTD)`. Many CVE records also list CPE names (Common Platform Enumeration), the standard names that asset inventory tools use, such as `cpe:2.3:a:cisco:adaptive_security_appliance_software:9.8.1:*:*:*:*:*:*:*`. An asset can be given its CPE name in the `cpe` field, and a vulnerability then matches it if the vendor and product match, as before, or if its record lists the same CPE vendor and product. For the test asset above, that finds 6 vulnerabilities instead of the 4 under CISA's first name. If no `version` is given, the one in the CPE name is used, so `9.8.1` is checked against the version ranges as usual. The CPE names are read when the catalogue is imported, from both the CNA's section of the record and CISA's, in the current form (`cpe:2.3:...`) and the older one (`cpe:/...`), and stored as `vendor:product` in `cpes`. `vulnerabilities?cpe=cisco:adaptive_security_appliance_software` finds the same records directly.

**Overdue.** Following the Cyber Essentials requirement to install high-risk and critical updates within 14 days (NCSC, n.d.), a row is overdue when it has not been marked as fixed, its CVSS score is 7 or more, the asset's version is not `unaffected`, and more than 14 days have passed since the later of two dates: the day CISA listed it and the day the user added that software to Knight. The later date is used because a user cannot be expected to fix software before they have told Knight they run it.

Rows still to fix come first, and unaffected versions come after the rest, each highest priority first. `version_status=affected,unknown` leaves out the rows that are known to be safe. The alerts use the same rule, so no alert is made for a version that is `unaffected` (Section 10.13). Each row gives the CVE ID and name, the asset's vendor, product, version and ID, how it matched (`matched_by`: `name` or `cpe`), the `version_status`, the priority, `fixed`, `overdue` and `days_open`, the CVSS and EPSS scores, ransomware use, whether the asset is internet facing, its importance, the date the vulnerability was added and CISA's required action.

## 9. Project Structure

```
knight/
├── app.py              creates the Flask app, its JSON rules and the error handlers
├── config.py           reads the settings and creates the database connection
├── globals.py          the database connection and secret key shared by the blueprints
├── validation.py       every check on the values a request sends
├── versions.py         turns version numbers into keys that sort in version order
├── cpe.py              reads CPE names, such as cpe:2.3:a:apache:log4j:2.14.1:...
├── mail.py             sends email through the SMTP server in .env
├── decorators.py       @jwt_required and @admin_required
├── blueprints/
│   ├── auth/               register, log in, log out, password reset, who am I
│   ├── vulnerabilities/    the catalogue: search, filters and CRUD
│   ├── notes/              notes inside each vulnerability
│   ├── assets/             each user's software
│   ├── exposure/           the "Am I affected?" report
│   ├── fixed/              each user's fixed list
│   ├── alerts/             each user's alerts about new vulnerabilities
│   ├── oauth/              sign-in with Google or Microsoft
│   ├── account/            changing my password or email address
│   ├── stats/              the five catalogue reports
│   ├── cpe_names/          CISA's name for each CPE name Knight knows, to suggest names
│   └── users/              account management for administrators
├── data/
│   ├── known_exploited_vulnerabilities.json    the KEV catalogue, version 2026.11.03
│   ├── epss.json           the EPSS score of each vulnerability, kept in Git too
│   ├── fetch_cve.py        downloads the CVE record for each vulnerability, then imports
│   ├── fetch_epss.py       downloads the EPSS scores again, then imports
│   ├── import_data.py      merges the documents into MongoDB, the script to run
│   ├── documents.py        turns each KEV entry into one document, with its EPSS score
│   ├── cve_records.py      reads the CVSS score, affected versions and references
│   │                       from a saved CVE record
│   ├── common.py           the helpers every data script shares
│   ├── update_kev.py       checks for a new catalogue, then downloads and imports it
│   ├── daily_update.py     the daily job: update_kev.py, or else fetch_epss.py
│   ├── alerts.py           makes the alerts when an import adds a vulnerability
│   ├── seed_users.py       adds the five test accounts
│   ├── generate_users.py   adds dummy users with random software, fixes and notes
│   ├── create_indexes.py   makes the indexes after mongoimport
│   └── cve/                the saved CVE records, kept in Git so nothing needs downloading
├── templates/          reset_password.html, the page a reset link opens
├── postman/            the test collections, their environment and TESTING.md
├── k8s/                the Kubernetes manifests (Sections 5.2 and 5.3)
├── Dockerfile          how the Docker image is built (Section 5.1)
├── .dockerignore       what stays out of the image, such as .env
├── docker-compose.yml  Knight and MongoDB in containers together
├── .env.example        a template for the settings file
├── .gitignore          keeps venv, .env and half-finished downloads out of Git
└── requirements.txt    the libraries and their exact versions
```

Each blueprint lives in its own folder, as `blueprints/<name>/<name>.py`, and all twelve are registered in `app.py` under the prefix `/api/v1`.

## 10. Design Decisions

The full reasoning behind each decision, with the alternatives considered, is in my Design and Development document. In brief:

**10.1 Updating the data instead of reloading it.** My first version of the import script deleted the whole collection and inserted every document again on each run. This was simple, but every re-import would have deleted the notes users had written. The current version compares the new data with what is already stored and only writes the differences: new vulnerabilities are inserted, existing ones have only their changed fields updated, except fields an administrator has edited (Section 10.11), and the `_id`s of unchanged affected products and references are kept. A vulnerability that CISA removes from the catalogue is deleted, unless real users have written notes on it, in which case it is kept and a warning is shown; it stays on the import record, so a later import removes it once those notes are gone. Notes from the dummy accounts made by `generate_users.py` do not count, so test data cannot keep old entries alive. A vulnerability that an administrator added through the API is never deleted by an import, because the `imports` record lists the CVE IDs the previous import loaded, and only those can be removed. All the changes are sent to MongoDB in a single bulk operation.

**10.2 Detecting new versions from the database.** After each successful import, the catalogue version and a SHA-256 fingerprint of its contents are saved in the `imports` collection. `update_kev.py` compares a newly downloaded catalogue against this record, not against the file on disk, so an import that fails halfway through is noticed and repeated on the next run.

**10.3 Which severity score to use.** A CVE record can contain scores from more than one organisation. Knight uses the score in CISA's own section of the record (`CISA-ADP`) where there is one, and otherwise the score from the organisation that issued the CVE. A CVSS v3.0 or v3.1 score is used first (FIRST, 2019), and a CVSS v4.0 score (FIRST, 2023) only when the record has no v3 score. This fills the 81 scores that used to be empty without changing any score that was already there, and both versions use the same severity bands, so the `severity` filter and the reports treat them alike. `cvss.version` records which version each score comes from.

**10.4 Sub-documents for user data.** Notes live inside their vulnerability, and assets and fixes inside their user, because each is always read together with its parent. Vulnerabilities are shared by every user, so they have a collection of their own, and the exposure report joins the two.

**10.5 Tokens with a blacklist.** Logging in returns a JSON Web Token, signed with HS256, that lasts 30 minutes (Jones, Bradley and Sakimura, 2015). Logging out adds the token to a blacklist, which a TTL index empties by itself. Every protected request also reads the user from the database, so a deleted account or removed admin rights take effect at once rather than when the token expires. The `users/me/...` addresses take the user from the token, never from the URL, so one user cannot reach another's software by changing an ID.

**10.6 One place for settings and checks.** All settings are read in `config.py`, and every check on request values lives in `validation.py`, so each endpoint validates in the same way and gives the same style of message. Three of the limits came from crashes found during testing: a very large `page` made the skip too big for MongoDB, so pages stop at 10,000; a `page` thousands of digits long was more than Python's `int()` will read, so a number with more digits than its maximum is refused before it is converted; and a null character in the `product` filter broke MongoDB's regular expression, so text containing one is refused.

**10.7 One error handler for every HTTP error.** Rather than writing a handler for each status code, `app.py` has one handler for all of Werkzeug's HTTP errors, which turns each into `{"error": ...}` while keeping headers such as `Allow`. A second handler turns a lost MongoDB connection into a 503, and `config.py` sets a five-second timeout so that the reply comes quickly instead of after PyMongo's default 30 seconds.

**10.8 Safe data scripts.** Downloads are first written to a temporary `.part` file and only renamed once they are complete, so a download that was cut off part way never looks like a saved record. `fetch_cve.py` gives up after five failed downloads in a row, as that usually means the network is down. All seven data scripts share the same helpers from `common.py`: `open_database()` checks that MongoDB is answering before anything is changed, turns any database error into one clear message and always closes the connection, and `run_script()` turns a known problem into a one-line message and exit code 1, and Ctrl+C into exit code 130, instead of a traceback. The import itself is split by job, so each file has one reason to change: `cve_records.py` reads a CVE record, `documents.py` builds each document from a KEV entry, its CVE record and its EPSS score, and `import_data.py` only merges the documents into MongoDB.

**10.9 Comparing versions inside MongoDB.** The version check could have been done in Python after the pipeline, but then the `fixed`, `overdue` and `version_status` filters, the sorting and the paging would all have had to move to Python as well, and the report would no longer be one query. Instead, versions are stored as keys that sort in version order, so MongoDB can compare them with ordinary operators. The keys for the CVE ranges are made once, at import, while the key for each asset is made when the report is asked for. Storing it on the asset would have meant changing every asset already saved, and recomputing them whenever the key format changed. I also chose to answer `unknown` rather than guess: a version outside the ranges only counts as `unaffected` when the whole record could be read and uses the same numbering as the asset, because wrongly telling a user they are safe is worse than asking them to check.

**10.10 EPSS in the priority.** CVSS describes how bad a vulnerability would be, not how likely it is to be used, and the ransomware flag only says yes or no. EPSS adds a measure of likelihood that changes as attacks rise and fall. It is multiplied by 3 rather than split into bands, so a score of 0.49 and one of 0.51 differ by a fraction of a point instead of a whole one, and 3 points is the same weight as known ransomware use. The scores are saved in `data/epss.json`, like the CVE records, so an import works without a network connection, and `fetch_epss.py` refreshes them.

**10.11 Keeping administrators' edits.** When an administrator changes a vulnerability with PUT, the names of the fields they changed are added to its `edited_fields` list, and the import leaves those fields alone and prints which values it kept. Without this, the next import would quietly set a corrected description or score back to CISA's. Field names are stored rather than a copy of CISA's values because the import already knows CISA's values, and `$addToSet` adds each name once however often the field is changed. A locked field would otherwise ignore CISA's later corrections for ever, so `DELETE vulnerabilities/<cve_id>/edited/<field>` unmarks it, and the next import puts CISA's value back. Creating a vulnerability with POST does not count as an edit: if CISA later lists a CVE an administrator added by hand, its data replaces the hand-made placeholder.

**10.12 Login limits and refresh tokens.** bcrypt makes each guess slow, but nothing stopped a script from trying password after password. Each wrong password is now saved in `failed_logins` with an `expires_at` 15 minutes ahead, and once a username has 5 that have not expired, logging in as it returns 429 with a `Retry-After` header, even with the right password, until the oldest one expires. The count is per username rather than per address, because behind Docker or Kubernetes many users can arrive from one address; the cost is that someone who knows a username can lock its owner out for 15 minutes. Unknown usernames are counted in the same way, so a lockout does not reveal which accounts exist. Each try is saved before its password is checked, and the user's tries are cleared once a password is right, so even guesses sent at the same moment get only 5 between them: a first version saved a failure only after bcrypt had checked it, and a test showed 40 wrong passwords sent at once were all checked. Refresh tokens let a user stay logged in without making the 30-minute token last longer. Each one is a random string of 256 bits, stored only as a SHA-256 hash, and it works once: `find_one_and_update` swaps it for a new one in a single step, so two requests cannot both use it, and a stolen copy is useless once the owner has refreshed. A session lasts 7 days from its last refresh. The access token carries the session's ID (`sid`), so logging out ends the refresh token as well, and deleting a user or resetting their password ends all of theirs. It also carries the account's ID (`user_id`), and `@jwt_required` finds the account by that rather than by username: once an administrator deletes a user, someone else can register the same username, and the deleted user's token, which can have up to 30 minutes left, must not open the new account. For the same reason a deleted user's notes are marked `author_deleted`, so only an administrator can change them after that.

**10.13 Alerts made by the import.** Only the import knows when a vulnerability is new to Knight, so it makes the alerts: for each vulnerability it inserts, it finds the users with an asset of the same vendor and product, ignoring capitals as the exposure report does, and saves one alert for each. The first import into an empty database makes none, or every user would receive 1,767. Alerts have a collection of their own rather than living inside the user, as notes and fixes do, because they keep arriving and are read on their own, a page at a time. They are deleted once they no longer make sense: when the user dismisses them, deletes that asset or is deleted, and when the vulnerability leaves the catalogue. No alert is made when the CVE record shows the user's version is not affected, by the same rule as the exposure report (Section 8). The import works on the documents in memory rather than through the pipeline, so the rule is written a second time, in Python, as `version_status()` in `versions.py`; a test runs both on every row of every user and finds them the same, on 3,869 rows. When Knight can not tell, the alert is still made, as missing a real problem is worse than an extra alert. Each alert keeps the version and whether it was `affected` or `unknown`, and the email says which, while the exposure report still works the status out fresh, in case the version changes later. Users read their alerts through `users/me/alerts`, and get them by email as well once a mail server is set up (Section 10.15).

**10.14 Matching by CPE name without a mapping.** The first idea was a table that turns each CPE name into CISA's vendor and product. The records showed that this cannot work: `debian:debian_linux`, for example, appears in records CISA files under ImageMagick, Roundcube and Chromium, because Debian ships all three. Instead each asset carries its own CPE name, as inventory tools record it, and the exposure report matches on either name. The CPE name stays exactly as the user gave it, and its vendor and product are worked out when needed, the same way the version keys are. Each row's `matched_by` says which name matched, so a user can see why a vulnerability is listed. The same rule is used everywhere software is matched: the report, the count when an asset is added, the check before a fix is marked, and the alerts. The `cpe_names` collection does not change this, as it is only used to suggest names. The import saves a CPE name there only when its vendor and product are CISA's written another way, ignoring capitals and anything but letters and digits, such as `fortinet:fortios` for Fortinet FortiOS and `palo_alto_networks:pan-os` for Palo Alto Networks PAN-OS, so `debian:debian_linux` is never saved as ImageMagick. An administrator can add others through `cpe-names`, such as `apache:log4j` for Apache Log4j2, or delete one; the import keeps what an administrator added. A client can then offer CISA's spelling and the CPE name together while a user types, but nothing that matches software reads it.

**10.15 Alert emails that never break the import.** Each user gets one email per import listing all their new alerts, rather than one per alert, so a large new catalogue does not flood their inbox. An alert is marked with `emailed_at` only once the server has accepted the email, so if the server is down, or refuses an address, the next import tries again; alerts older than 7 days are no longer emailed, as they would arrive out of date. All the emails go over one connection, so a problem with one email must not stop the rest: when the server turns down a single email, for example for its size or for an accented address it cannot take, that user waits for the next import and the others are still sent, and when the connection itself fails halfway, the emails already sent are marked, so nobody gets the same one twice. A mail problem is only ever a warning: the vulnerabilities and the alerts are saved first, and the alerts can still be read through the API. The connection uses TLS by default and checks the server's certificate, the password comes only from `.env` or a Kubernetes Secret, and each email is built with Python's `EmailMessage`, so text from CISA cannot change the headers. Mail is not sent to the domains reserved for examples, such as `example.com`, because nothing there can receive it. Users can turn the emails off, as is expected under UK data protection law.

**10.16 Password reset by an emailed code or link.** A user who has forgotten their password asks `auth/forgot-password` for a reset and chooses how it arrives: 6 random digits that work for 10 minutes, to type into an app, or a link that works for 15 minutes and opens a page for choosing a new password. Either works once, and asking again replaces the one before. The reply is the same whether or not the email is registered, and the email is sent from a separate thread, so the reply never waits for the mail server, which would make a registered email noticeably slower to answer than an unknown one. A 6-digit code has only a million values, so it is stored as an HMAC made with the secret key rather than a plain SHA-256 hash, which could be reversed in moments. Each account gets at most 5 code tries and 3 reset emails until the latest one expires, so a guess has a 1 in 200,000 chance and nobody can fill a user's inbox. Each try is counted with `find_one_and_update` before the code is compared, so tries sent all at once cannot get past the limit, and the code is deleted before the password changes, so it works only once. The email limit is checked in the same update that counts the email, because a first version read the count and then added to it, and 40 requests sent at once got up to 6 reset emails out instead of 3; the email-change code below works the same way. A link carries a 256-bit random token instead, which cannot be guessed, so a SHA-256 hash is enough, as for refresh tokens, and `find_one_and_delete` uses it up in one step. The link's address comes from `RESET_URL`, never from the request, because a faked `Host` header could otherwise send a user's link to another site, and the token goes after the `#`, which browsers never send to a server, so it stays out of server logs. The page loads nothing from other sites, cannot be shown inside another site's frame, and removes the token from the address bar once it has been used. A reset logs the user out everywhere, as someone else may have been using the old password: their refresh tokens are deleted, and each token carries the account's `password_version`, which a reset increases, so `@jwt_required` refuses every token made before it. My first version compared the token's issue time with the time of the reset instead, but token times are only kept to the second, and a test showed that a token made in the same second as a reset still worked. A reset also clears the username's failed logins, since the owner has just proved who they are.

**10.17 Sign-in with Google or Microsoft.** Signing in with a provider uses OpenID Connect through Authlib rather than a hand-written OAuth exchange, because Authlib checks the parts that are easy to get wrong: the `state` that stops another site completing a sign-in into its own account (CSRF), the `nonce` that stops an old token being replayed, PKCE, which makes a stolen code useless without a secret that only the browser's session holds, and the signature, issuer, audience and expiry of the ID token, against the keys the provider publishes. While it happens, the sign-in is kept in Flask's signed session cookie, the only cookie Knight sets, for an hour at most. An account is found by the ID the provider gives the person (`sub`), never by email, as an email address can change hands; the email is only used to make a new account. Google must say the email is verified, and Microsoft is limited to personal accounts, whose email is the one they sign in with: a work account's email is set by its organisation and is not checked by Microsoft, which has been used to take over accounts on other sites that trusted it. A sign-in whose email already belongs to a password account is refused with 409 rather than linked to it. Knight does not check emails when people register, so that account may have been made by someone else using the address, who would otherwise keep access. Apple is left out, because Sign in with Apple needs a paid developer account and an HTTPS address, so it cannot be tried on `127.0.0.1` (Section 12).

**10.18 Changing the password or email while logged in.** Both changes ask for the current password as well as the token, so someone who has copied a token cannot lock the owner out, and each wrong password counts towards the same lockout as a wrong login, so the endpoint cannot be used to guess it instead. A new password ends every session, in case the old one was known to someone else: the refresh tokens are deleted and `password_version` goes up, as after a reset, but the reply carries a new token, so the device that made the change stays logged in. A new email address only counts once the code sent to it comes back, as an unchecked address would let a user put someone else's address on their account, and Knight would then email that person, or send them the account's reset codes. The code follows the rules of a reset code: 6 digits stored as an HMAC, 10 minutes, at most 3 codes and 5 tries, with the purpose in the HMAC so a reset code can never confirm an email. The old address is told about the change, without being given the new one, so an owner whose account was taken over finds out. Any reset code or link already sent to the old address stops working once the change is confirmed, as losing that mailbox may be the reason for the change. An account made with Google or Microsoft has no password to give, so it sets one with forgot-password first, which proves it controls the email.

## 11. Limitations

- **Many versions cannot be checked.** 1,008 of the 1,767 saved CVE records give no version ranges Knight can read, for example only `n/a` or a sentence such as "Windows 7 SP1; Windows 8.1", so every version of that software is `unknown`. Versions are compared as numbers and words, which suits most products, but vendors with their own schemes, such as Juniper's `18.4R1-S7`, may be ordered wrongly. A CVE record that lists several products is matched by name, so a range for another product can still be counted, which errs towards `affected`.
- **Keyword search matches whole words.** `q=log4j` finds nothing, while `q=log4j2` finds two entries.
- **Email needs a mail server.** Without one set in `.env`, alerts are only in the API, and users see them only when they ask. An alert is still made when Knight can not tell whether the version is affected, so a user with no version, or software whose CVE record gives no ranges, gets every alert for it.
- **Few records list CPE names.** Only 223 of the 1,767 saved CVE records contain a CPE name, so for most software the `cpe` field adds nothing yet, and only 49 CPE names agree with CISA's names closely enough for the import to learn them. Records that list an operating system, such as `debian:debian_linux`, because it ships the vulnerable package, match every asset with that CPE name.
- **CVSS v3 and v4.0 scores are mixed.** 81 vulnerabilities are scored under CVSS v4.0 and the rest under v3, and the two versions do not always give the same number for the same flaw, so their priorities are not perfectly comparable.
- **Edited fields stop following CISA.** Once an administrator has changed a field, CISA's later corrections to it are ignored until an administrator unmarks it, and Knight does not record who made an edit or when.
- **A lockout can be used against a user.** Anyone who knows a username can lock its owner out for 15 minutes by sending wrong passwords.
- **Old tokens live on after a refresh.** A refresh does not cancel the previous 30-minute token, so it keeps working until it expires, unless it was the one used to log out.
- **Only a change of email is checked.** Registering does not check that an address belongs to the person, so someone could register with another person's address; changing it later does check, with a code sent to the new address, but needs a mail server. Anyone who knows a user's address can also send them up to 3 unwanted reset emails every 10 to 15 minutes.
- **Sign-in replies in the browser.** After signing in with Google or Microsoft, the browser shows Knight's JSON reply with the token, as the callback does not pass the token on to a client. An account made this way has no password until its owner sets one with forgot-password, a Google or Microsoft sign-in cannot be linked to an existing password account, and work or school Microsoft accounts and Apple are not supported.
- **Saved CVE records are not refreshed.** Once a record has been downloaded it is not fetched again, so later corrections are missed unless the saved copy is deleted.

## 12. Future Work

1. Passing a Google or Microsoft sign-in on to a client, such as a website, instead of showing the JSON reply in the browser.
2. Sign in with Apple, which needs a paid Apple Developer account and an HTTPS address, and linking a Google or Microsoft sign-in to an existing account.

## 13. Use of Generative AI

I used generative AI tools while developing Knight: a tutoring chat that guided me through the build plan stage by stage, and Claude Code. Claude Code helped with the error handling in the data scripts, the `config.py` module, the incremental import, the update script and to find erorrs and logic erorrs. It also added test accounts, the index script and the Postman collection. Later it tidied my own files to the PEP 8 style and helped write this README.

## References

CISA (2021) _BOD 22-01: Reducing the Significant Risk of Known Exploited Vulnerabilities_. Available at: https://www.cisa.gov/news-events/directives/bod-22-01-reducing-significant-risk-known-exploited-vulnerabilities

CISA (2026) _Known Exploited Vulnerabilities Catalog_. Available at: https://www.cisa.gov/known-exploited-vulnerabilities-catalog

CVE Program (2026) _cvelistV5: CVE records in JSON 5 format_. Available at: https://github.com/CVEProject/cvelistV5

FIRST (2019) _Common Vulnerability Scoring System v3.1: Specification Document_. Available at: https://www.first.org/cvss/v3.1/specification-document

FIRST (2023) _Common Vulnerability Scoring System Version 4.0: Specification Document_. Available at: https://www.first.org/cvss/v4.0/specification-document

FIRST (2026) _Exploit Prediction Scoring System (EPSS)_. Available at: https://www.first.org/epss/

Jones, M., Bradley, J. and Sakimura, N. (2015) _JSON Web Token (JWT)_. RFC 7519. Available at: https://www.rfc-editor.org/rfc/rfc7519

NCSC (n.d.) _About Cyber Essentials_. Available at: https://www.ncsc.gov.uk/cyberessentials/overview
