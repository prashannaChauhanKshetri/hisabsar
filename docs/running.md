# Running Hisabsar on your computer

Run every command from the project folder unless a step says otherwise:

```bash
cd ~/Desktop/Hisabsar
```

## What

Hisabsar has three parts. All three must be running to use the app.

| Part | What it is | Start it with | Address |
| --- | --- | --- | --- |
| Database | PostgreSQL, inside Docker | `make db-up` | port 5433 |
| Backend | Django (Python) | `make backend-dev` | port 8000 |
| App | React, what you see in the browser | `make dev` | <http://femina.localhost:5173> |

`.venv` is the **virtual environment**: a folder, `backend/.venv`, holding the Python 3.13 and the packages
that only this project uses.

## Why

The virtual environment keeps this project's packages apart from other projects and from the Python
installed on your computer.

**You do not need to enter it to run the app.** The `make` commands use it by themselves. Enter it only
to type `python`, `pytest` or `manage.py` commands yourself.

## How

### First time only

1. Install Docker Desktop, Node 24 or newer, pnpm and [uv](https://docs.astral.sh/uv/).
2. Run:

```bash
make install           # packages for the app
make backend-install   # creates backend/.venv and installs the Python packages
make db-up             # opens Docker and starts the database
make migrate           # creates the tables
make seed              # adds the demo shop and its login
```

### Run the app every day

```bash
# Terminal 1
make db-up
make backend-dev
```

```bash
# Terminal 2
make dev
```

Open <http://femina.localhost:5173> in Chrome or Firefox (not Safari). Log in with `owner@femina.test` and
`femina-demo-2083`.

**To stop:** press `Ctrl+C` in both terminals, then run `make db-down`. Your data is kept.

### Use it from a phone, tablet or another laptop on the same Wi-Fi

Stop `make backend-dev` and `make dev` first (they use the same ports). Then run only:

```bash
make phone
```

It starts everything and prints the address to open on the other device, for example
`https://femina.192-168-1-32.sslip.io:5174`. The first part (`femina`) is the shop, as it will be online
(`femina.hisabsar.com`). The rest points at this Mac: sslip.io is a public name service that turns
`192-168-1-32.sslip.io` into the address `192.168.1.32`. The browser warns once about the certificate
(made on this Mac): choose **Advanced**, then **Proceed**. If the router blocks such names, the plain
`https://192.168.1.32:5174` also opens Femina. `Ctrl+C` stops everything.

### Enter the virtual environment

```bash
cd ~/Desktop/Hisabsar/backend
source .venv/bin/activate
```

Check that you are inside. The path must end in `Hisabsar/backend/.venv/bin/python`:

```bash
which python
```

To leave:

```bash
deactivate
```

Each new terminal starts outside, so enter again when you open one.

### Commands to use inside it

The database must be running (`make db-up`) for all of these except `ruff` and `mypy`.

| Command | What it does |
| --- | --- |
| `python manage.py runserver 8000` | Starts the backend, the same as `make backend-dev` |
| `python manage.py showmigrations` | Lists the database changes and which are applied |
| `python manage.py shell` | Opens Python with the project loaded |
| `pytest` | Runs all backend tests |
| `pytest apps/tenancy` | Runs the tests of one part |
| `ruff check .` | Finds mistakes in the code |
| `mypy .` | Checks the types |

To update the tables, use `make migrate` from the project folder, not `python manage.py migrate`. The app's own
database login may not change tables; `make migrate` uses the one that may.

### Add a Python package

Use `uv`, not `pip`. `uv` also records the package, so every computer gets the same one:

```bash
cd ~/Desktop/Hisabsar/backend
uv add package-name
```

## Questions

**`no such file or directory: .venv/bin/activate`**
You are in another folder, or the environment does not exist yet. Run `make backend-install` from the project
folder, then `cd backend` and try again.

**`Cannot connect to the Docker daemon`** or **`failed to connect to the docker API`**
Docker Desktop is not running. Run `make db-up`, which opens it.

**`connection refused` on port 5433**
The database is not running. Run `make db-up`.

**`port is already in use`**
The backend or the app is already running in another terminal. Stop it there with `Ctrl+C`.

**`VIRTUAL_ENV=… does not match the project environment path`**
Harmless. Your terminal is inside another project's environment, and `uv` uses the right one anyway.

**The environment is broken. How do I make a new one?**
Run `rm -rf backend/.venv`, then `make backend-install`. This does not touch your data.

**How do I start again with an empty shop?**
Run `make db-reset`, `make migrate` and `make seed`. **This deletes all local data.**

**How do I get a shop full of sample data to try the screens?**
Run `make db-reset migrate sample`. It adds kurtha designs, stock, three weeks of bills and closed
days, a stock correction and a count, and two suppliers with purchases (one cancelled) and a payment.
**This deletes all local data too**, including anything you typed in by hand.

**Do I need a `.env` file?**
No. To change a setting, copy [`.env.example`](../.env.example) to `backend/.env` and edit that.
