# Knight

Knight tells people which actively exploited vulnerabilities affect the software they run, ranked
by priority, with overdue fixes flagged under the UK Cyber Essentials 14-day rule.

Thousands of vulnerabilities are published every year, but only a small share are ever used in
attacks, so a severity score alone says little about what to fix first. CISA's Known Exploited
Vulnerabilities catalogue lists only the ones with reliable evidence of active exploitation.
Knight loads that catalogue, adds the CVSS score and affected versions from each CVE record and
the EPSS score from FIRST, and checks it against the software each member runs.

## What it does

- **Browse the catalogue.** Anyone can search and filter the vulnerabilities, open each one with
  its scores and CISA's required action, and see statistics on the whole catalogue. Members can
  write notes on each one.
- **Find my software.** The website reads which browser and system it runs on and shows the
  vulnerabilities CISA lists for them. A list of installed programs, pasted or chosen as a file,
  is matched in the browser the same way, and the script in `tools/` makes that list.
- **Am I affected?** Members keep a list of the software they run, with its version, how important
  it is and whether it faces the internet. Knight lists every vulnerability that matches it with a
  priority from 0 to 21, whether that version is affected and how to fix it, and members mark each
  one as fixed. A vulnerability with a CVSS score of 7 or more that is still open 14 days after
  CISA listed it, or after the software was added if that is later, is overdue.
- **Alerts.** When CISA lists a new vulnerability, the daily update tells each member whose
  software it matches, on the website and by email once a mail server is set up.
- **Accounts.** Anyone can register. Members can reset a forgotten password by email and change
  their password or email address, and the API also signs people in with Google or Microsoft.
  Administrators manage users, vulnerabilities and CISA's CPE names.

## How it fits together

| Folder       | What it is                                                                            | Runs at                                | Read more                                  |
| ------------ | ------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------ |
| `api/`       | The REST API, Flask and MongoDB, with the scripts that load and update the data       | http://127.0.0.1:5001/api/v1           | [api/README.md](api/README.md)             |
| `web/`       | The website, Angular                                                                  | http://localhost:4200                  | [web/README.md](web/README.md)             |
| `catalogue/` | A Laravel service that lists CISA's vendor and product names, from the API's database | http://127.0.0.1:8000/api/v1/catalogue | [catalogue/README.md](catalogue/README.md) |
| `tools/`     | A script that lists the programs on a computer, to import on Find my software         | Your computer                          | [tools/README.md](tools/README.md)         |

The website asks the API for everything under `/api/v1`, apart from CISA's names for Find my
software, which come from the catalogue service under `/api/v1/catalogue`. Only the API writes to
the database, and the catalogue service only reads it. A list of programs stays in the browser:
only the rows a member ticks and adds to My software are sent.
`docs/decisions/api/Knight_Endpoint_Summary.pdf` summarises the API's endpoints.

## Run it

1. Start MongoDB.
2. In one terminal, start the API. The first time, set it up and load the data as Section 5 of
   [api/README.md](api/README.md) describes.

   ```
   cd api
   venv\Scripts\activate
   python app.py
   ```

   On macOS or Linux, activate with `source venv/bin/activate`.

3. In a second terminal, start the catalogue service. The first time, run `composer run setup`
   before it, as [catalogue/README.md](catalogue/README.md) describes.

   ```
   cd catalogue
   php artisan serve
   ```

4. In a third terminal, start the website. The first time, run `npm ci` before it.

   ```
   cd web
   npx ng serve
   ```

5. Open http://localhost:4200. While `ng serve` runs, it passes requests for `/api/v1/catalogue/...`
   on to the catalogue service and every other request for `/api/...` on to the API, so all three
   use one address.

## Run it with Docker

With Docker Desktop running and `api/.env` made as in [api/README.md](api/README.md), from this
folder:

```
docker compose up --build -d
```

The first time, load the catalogue and the test accounts:

```
docker compose run --rm knight python data/import_data.py
docker compose run --rm knight python data/seed_users.py
```

Open http://localhost:8080. nginx serves the built website and passes `/api/...` on to the API, or
`/api/v1/catalogue/...` on to the catalogue service. The API also answers at
http://127.0.0.1:5001/api/v1 for Postman and the catalogue service at
http://127.0.0.1:8000/api/v1/catalogue/names, so stop either one first if it runs outside Docker.
Emails go to Mailpit at http://127.0.0.1:8025. `docker compose down` stops everything; the data
stays until `docker compose down -v`.

## Checks

Each pull request runs the checks for the folders it changes, from `.github/workflows`:

| Workflow    | What it checks                                                                                |
| ----------- | --------------------------------------------------------------------------------------------- |
| `api`       | Loads the data into a new MongoDB, starts the API and runs the Postman collection with Newman |
| `web`       | Prettier, the build and the tests                                                             |
| `tools`     | The script's tests, then the script itself on Windows, macOS and Linux                        |
| `catalogue` | Pint, then the tests against a new MongoDB                                                    |
