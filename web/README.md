# Knight web

The Angular website for the Knight API. Anyone can browse the catalogue of known exploited
vulnerabilities and its statistics, and Find my software shows which of them affect the browser
and system in use, or the programs in a list that is pasted or chosen as a file. Members keep a
list of the software they run, see which vulnerabilities affect it and how to fix each one, mark
them as fixed, write notes and read their alerts, and their home page ends with a summary of what
they watch. Admins manage users, vulnerabilities and CISA's CPE names.

## Run it

It needs Node 26, with the API running on port 5001 and the catalogue service on port 8000 (see the
README one folder up).

    npm ci
    npx ng serve

Open http://localhost:4200. `proxy.conf.json` passes requests for `/api/v1/catalogue/...` on to
the catalogue service at http://127.0.0.1:8000 and every other request for `/api/...` on to the
API at http://127.0.0.1:5001, so the browser sees one address and neither service needs CORS.

Password reset emails link to whatever `RESET_URL` says in `api/.env`, so set it to
`http://localhost:4200/reset-password` (or `http://localhost:8080/reset-password` under Docker).

## Check it

The same three checks run in CI on every pull request:

    npx prettier --check src
    npx ng build
    npx ng test --watch=false

The tests use Vitest with jsdom, and Angular's `HttpTestingController` stands in for the API.

## Where things are

| Folder                                    | What it holds                                                                                                          |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `src/app/core`                            | What every page shares: login and tokens, the error banner, the alert and overdue counts, focus                        |
| `src/app/site-layout`, `header`, `footer` | The frame round every page, with the My Knight menu                                                                    |
| `src/app/home`                            | The home page, which ends with Your watch                                                                              |
| `src/app/features`                        | The pages, one folder each; `software-discovery` also holds the software map and the matching                          |
| `src/app/admin`                           | The admin area, with its own layout behind `adminGuard`                                                                |
| `src/app/shared`                          | The loader, the count-up, the empty and error panels, the list filter, and the shapes of the API's replies in `models` |
| `src/styles.css`                          | Every style: Bootstrap 5.3 with Knight's colours on top                                                                |
| `public/media`                            | The hero video, the loader and the pictures                                                                            |

Only the frame round every page loads at the start. Every other page, the home and error pages
included, is loaded when it is first opened (`loadComponent` in `app.routes.ts`), which keeps the
first download under the 550 kB budget in `angular.json`. Pages fetch their data with
`httpResource`: while it waits a page says it is loading, a list with nothing in it shows the next
step, and a page that can't load its data says what failed and, unless the API refused the
request, offers Try again. The API's refusals appear next to the form that caused them. When the
API doesn't answer or fails, a banner at the top of the page says so.

## Accessibility

It is built to WCAG 2.2 AA:

- The first Tab on every page reaches "Skip to main content", and every control shows a focus ring.
- At 320px wide nothing scrolls sideways, apart from a wide table inside its own box.
- The hero video can be paused from the round icon in its corner, which screen readers call Pause
  video. It doesn't start for people who ask for less motion, and neither does any other motion,
  such as numbers counting up or rows easing in.
- The menus work from the keyboard: Escape closes one and puts focus back on its button, and
  tabbing out of it or clicking elsewhere closes it too.
- When a request is refused, focus goes back to the button that sent it. Try again keeps focus
  while it waits, then gives it to the page.

## Docker

`Dockerfile` builds the site with Node and serves the result with nginx, and `nginx.conf` passes
`/api/` on to the API's container. The `compose.yaml` one folder up runs both; see the README there.
