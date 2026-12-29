# Sales Desk (Sales Management System)

Stock, sales and customer credit for a small shop. The rules are written in C++17 and used by both a console program and a web app (compiled to WebAssembly).

## What it does

- Products with stock and reorder levels, restocking
- Customers with a status that sets discount and credit limit (editable in the web app)
- Sales with several items: stock and credit limit are checked, part payments tracked
- Cancel an unpaid sale and the stock comes back; its invoice number is never reused
- Printable invoices and customer statements (print to PDF)
- Sales by date range with CSV export, best sellers, money owed
- 3D stockroom: one shelf per product, amber when low, red when empty
- Backup and restore; optional account so the shop opens on another computer

| Status | Discount | Credit limit |
| --- | --- | --- |
| Silver | 0% | 40,000 |
| Gold | 30% | 100,000 |
| Platinum | 50% | 250,000 |

It records payments you have received; it does not take payments. An account holds one shop for one owner: there are no staff logins. Amounts are shown in rupees.

## Deploy (Vercel)

1. Import the repository and set **Root Directory** to `web`. No build command is needed: the WebAssembly is committed.
2. Set the environment variable `DATABASE_URL` (or `POSTGRES_URL`) to a Postgres connection string. All tables are created on first use in the `sales` schema; nothing is written to `public`.
3. Without a database the site still works signed out, and the account screens say that accounts are unavailable.

## Run locally

```sh
cd web
npm install
npm start      # http://localhost:3000, with an in-memory database (PGlite)
npm test
```

After changing the C++, rebuild the WebAssembly from the repository root:

```sh
docker run --rm -v "$PWD:/src" emscripten/emsdk:4.0.10 sh web/wasm/build.sh
```

Accounts use salted scrypt password hashes, server-side sessions in an HttpOnly cookie and rate limits on sign-in. There is no email address and therefore **no password reset**.

## Console program

```sh
make && ./sales          # uses the data folder
./sales my_shop_folder   # or another existing folder
make test
```

Without make: `g++ -std=c++17 src/main.cpp -o sales`. The customers in `data/` are made up.

## Layout

- `src/store.hpp` - items, customers, sales, payments, report, load and save
- `src/main.cpp` - console menus
- `web/` - web app, API (`web/server`) and WebAssembly bindings (`web/wasm`)
