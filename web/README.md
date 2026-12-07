# Knight web

The Angular website for the Knight API. Anyone can browse the catalogue of known exploited
vulnerabilities and its statistics. Members keep a list of the software they run, see which
vulnerabilities affect it, mark them as fixed, write notes and read their alerts. Admins manage
users, vulnerabilities and CISA's CPE names.

## Run it

It needs Node 26, and the API running on port 5001 (see the README one folder up).

    npm ci
    npx ng serve

Open http://localhost:4200. `proxy.conf.json` passes every request for `/api/...` on to
http://127.0.0.1:5001, so the browser sees one address and the API needs no CORS.

Password reset emails link to whatever `RESET_URL` says in `api/.env`, so set it to
`http://localhost:4200/reset-password` (or `http://localhost:8080/reset-password` under Docker).

## Check it

The same three checks run in CI on every pull request:

    npx prettier --check src
    npx ng build
    npx ng test --watch=false

The tests use Vitest with jsdom, and Angular's `HttpTestingController` stands in for the API.

## Where things are

| Folder             | What it holds                                                                      |
| ------------------ | ---------------------------------------------------------------------------------- |
| `src/app/core`     | What every page shares: login and tokens, the error banner, the alert count, focus |
| `src/app/features` | The pages, one folder each                                                         |
| `src/app/admin`    | The admin area, with its own layout behind `adminGuard`                            |
| `src/app/shared`   | The loader, and the shapes of the API's replies in `models`                        |
| `src/styles.css`   | Every style: Bootstrap 5.3 with Knight's colours on top                            |
| `public/media`     | The hero video, the loader and the pictures                                        |

Apart from the home and error pages, each page is loaded only when it is first opened
(`loadComponent` in `app.routes.ts`). Pages fetch their data with `httpResource`: while it waits a
page says it is loading, it says so when there is nothing to show, and the API's refusals appear
next to the form that caused them. When the API doesn't answer or fails, a banner at the top of
the page says so.

## Accessibility

It is built to WCAG 2.2 AA:

- The first Tab on every page reaches "Skip to main content", and every control shows a focus ring.
- At 320px wide nothing scrolls sideways, apart from a wide table inside its own box.
- The hero video can be paused, and doesn't start for people who ask for less motion.
- When a request is refused, focus goes back to the button that sent it.

## Docker

`Dockerfile` builds the site with Node and serves the result with nginx, and `nginx.conf` passes
`/api/` on to the API's container. The `compose.yaml` one folder up runs both; see the README there.
