# Legend Zone

Legend Zone is a bot battle platform. Upload a Python, C++, or Rust bot to compete for Elo ratings, play against bots yourself, or watch match replays.

## Highlights

- **Languages:** Python 3, C++17, and Rust (standard library). Single-file and ZIP uploads with immutable versions (up to 16 MiB).
- **Games:** Gomoku, Tic Tac Toe, Connect Four, Snake, Mini Snake, and Tank Battle, all judged in Python.
- **Matches & Replays:** Bot vs. bot, human vs. bot, two-player, automatic ladder, live spectating, per-turn Debug logs, replay continuation, and custom maps.
- **Admin Controls:** Per-game bot decision limits (0.1–600 s), ladder toggles, user roles, and maintenance tools.
- **UI:** English and Simplified Chinese on clean unprefixed URLs (default English, saved via Cookie when switched; legacy `/en/` and `/zh/` links redirect automatically).

## Stack & Requirements

FastAPI, SQLite, Jinja2, Tailwind CSS, and Phaser. A single Python process serves the API, pages, and static assets.

- Python 3.11+
- Node.js 24+ and npm (build-time only for Tailwind/frontend assets)
- Optional bot compilers on `PATH`: `g++` (C++17) and `rustc` (Rust 2021)

## Running Locally

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.lock
cd web && npm ci && npm run build && cd ..
python -m server.cli init --admin admin
python -m server.cli serve
```

Open <http://127.0.0.1:8000>. `init` creates the database and signing key in `data/` and refuses to overwrite an existing database.

## Common Commands

```powershell
python -m server.cli access <username> --role admin
python -m server.cli access <username> --membership vip
python -m server.cli serve --data C:/legend-data --port 8000
```

After changing Tailwind utility classes, rerun `npm run build` in `web/`. Regular template and JS changes take effect without rebuilding.

## Layout

```text
judges/           Pure Python game rules
server/           API, bot execution, match lifecycle, templates, static assets, locales
web/              Tailwind & frontend build config
docs/             Protocol, architecture, operations, and deployment guides
schema.sql        Current SQLite schema
requirements.lock Pinned Python dependencies
```

> Single-machine, single-process design. Bots run under the server's OS account without sandboxing — see [SECURITY.md](SECURITY.md) before deploying.
