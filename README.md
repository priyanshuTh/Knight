# Knight 

Knight tells people which actively exploited vulnerabilities affect the software they run, ranked by priority, with overdue fixes flagged under 
the UK Cyber Essentials 14-day rule.


| Folder | What it is | Runs at |
|---|---|---|
| `api/` | The REST API: Flask and MongoDB | http://127.0.0.1:5000/api/v1 |
| `web/` | The website: Angular | http://localhost:4200 |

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