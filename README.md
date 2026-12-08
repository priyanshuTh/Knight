# Knight 

Knight tells people which actively exploited vulnerabilities affect the software they run, ranked by priority, with overdue fixes flagged under 
the UK Cyber Essentials 14-day rule.


| Folder | What it is | Runs at |
|---|---|---|
| `api/` | The REST API: Flask and MongoDB | http://127.0.0.1:5001/api/v1 |
| `web/` | The website: Angular | http://localhost:4200 |
| `tools/` | A script that lists the programs on your computer, to import on Find my software (see `tools/README.md`) | Your computer |

## Run it 

1. Start MongoDB
2. In one terminal, start the API (see `api/README.md` for the first-time setup):
        cd api
        venv\Scripts\activate    (mac: source venv/bin/activate)
        python app.py

3. In a second terminal, start the website (first time: `npm install`):
        cd web
        ng serve

4. Open http://localhost:4200. While `ng serve` runs, it passes every request for `/api/...` on to the API, so both use one address.

## Run it with Docker

With Docker Desktop running and `api/.env` made as in `api/README.md`, from this folder:

        docker compose up --build -d

The first time, load the catalogue and the test accounts:

        docker compose run --rm knight python data/import_data.py
        docker compose run --rm knight python data/seed_users.py

Open http://localhost:8080. nginx serves the built website and passes `/api/...` on to the API, which also answers at http://127.0.0.1:5001/api/v1 for Postman, so stop the API first if it runs outside Docker. Emails go to Mailpit at http://127.0.0.1:8025. `docker compose down` stops everything; the data stays until `docker compose down -v`.