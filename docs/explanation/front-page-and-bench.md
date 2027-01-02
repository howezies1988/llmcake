# Front page and claim bench

The app serves two pages from one process.

| URL | What it is |
|---|---|
| `/` | React front page in `site/`. Story, shop preview, and the real command. |
| `/app/` | Vue claim bench in `web/`. Give cake, the log, and the gallery. |

`scripts/assemble-web.sh` builds both and writes `web/dist`. The Go server's `--web` directory is that folder. Docker runs the same build.

The front page **Get Started** button goes to the setup flow at `/app/#/setup`, and **See How It Works** scrolls to the How it works section. The **Enter the bakery** link in the rewards section goes to `/app/`. The API card shows `llmcake claim` and `POST /v1/claims`. The header balance, the shop, and the scoreboard read `GET /v1/balance`, `GET /v1/gear`, and `GET /v1/feed`. If those calls fail, the page says the bakery API is not reachable and does not invent a balance.

The claim bench is the part a bot can trust. Its selectors and refusal sentences are what Playwright checks.
