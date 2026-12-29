# Sales Desk (Sales Management System)

Sales, returns, stock, purchasing, customer credit and a day book for a small shop. The rules are written in C++17 and used by both a console program and a web app (compiled to WebAssembly).

Live: https://sales-desk-ledger.vercel.app

Documentation: [docs/Sales-Desk-Documentation.pdf](docs/Sales-Desk-Documentation.pdf)

![The landing page](docs/screens/home.jpg)

## What it does

**At the counter**
- Scan a barcode (or type a name or SKU) and press Enter to add a product
- Money taken at the counter is recorded with the sale; only the unpaid part counts against the credit limit
- A4 invoices and till receipts (print or save as PDF)
- Returns: a credit note shrinks the invoice, puts the stock back and works out any refund

**Stock and suppliers**
- Cost price, selling price, reorder level and usual supplier for every product
- Import products from a CSV file, export them again
- Purchase orders, pre-filled with what is low; receiving one adds stock and updates the average cost
- 3D stockroom: one shelving bay per product, the ones to reorder first

**Money and books**
- Day book: payments in, refunds and expenses out, per day, with CSV export
- Money owed by age (up to 30, 31 to 60, over 60 days), statements and a copyable payment reminder
- Revenue, gross profit, expenses and best sellers for any period

**Also**
- Find anything with Ctrl K
- Backup and restore; optional account so the shop opens on another computer

| Status | Discount | Credit limit |
| --- | --- | --- |
| Silver | 0% | 40,000 |
| Gold | 30% | 100,000 |
| Platinum | 50% | 250,000 |

Discounts and limits can be changed in Settings. Amounts are shown in rupees.

## Limits

- It records payments you have received; it does not take payments or send messages.
- An account holds one shop for one owner: there are no staff logins.
- There is no email address and therefore **no password reset**.
- Gross profit counts only sale lines whose cost price was known at the time of sale.
- Purchasing, returns and expenses are in the web app; the console program keeps their data files but has no menus for them.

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

## Console program

```sh
make && ./sales          # uses the data folder
./sales my_shop_folder   # or another existing folder
make test
```

Without make: `g++ -std=c++17 src/main.cpp -o sales`. The customers in `data/` are made up.

## Layout

- `src/store.hpp` - all the rules and the data files
- `src/main.cpp` - console menus
- `web/public` - web app (`js/three` holds the 3D scenes)
- `web/server` - accounts and saving
- `web/wasm` - WebAssembly bindings

## Asset credits

| Asset | Source | Licence |
| --- | --- | --- |
| Models: cash register, ledger, cardboard box, steel shelves, desk lamp, plant, wall clock, books | [Poly Haven](https://polyhaven.com/models) (`CashRegister_01`, `binder_notebook`, `cardboard_box_01`, `steel_frame_shelves_01`, `desk_lamp_arm_01`, `potted_plant_04`, `wall_clock`, `book_encyclopedia_set_01`) | CC0 |
| Textures: `wood_table_001`, `painted_plaster_wall`, `concrete_floor_painted` | [Poly Haven](https://polyhaven.com/textures) | CC0 |
| Lighting: `brown_photostudio_02` | [Poly Haven](https://polyhaven.com/hdris) | CC0 |
| three.js 0.179 | [threejs.org](https://threejs.org) | MIT |
| Fonts: Spectral, Public Sans, JetBrains Mono | Fontsource | SIL OFL |
