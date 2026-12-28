# Sales Management System

A console inventory and sales program in C++17 for a small shop.

## Features

- Items with stock levels; customers with a status that sets discount and credit limit
- Sales with several items; stock is checked and reduced, part payments are tracked
- Cancel an unpaid sale and the stock comes back
- **Report:** revenue, money collected and outstanding, best sellers, low stock
- Everything is saved to CSV files after each change; input is validated

| Status | Discount | Credit limit |
| --- | --- | --- |
| Silver | 0% | 40,000 |
| Gold | 30% | 100,000 |
| Platinum | 50% | 250,000 |

## Build and run

```sh
make && ./sales          # uses the data folder
./sales my_shop_folder   # or another existing folder
make test
```

Without make: `g++ -std=c++17 src/main.cpp -o sales`

The sample customers are placeholders, not real people.

## Layout

- `src/store.hpp` - items, customers, sales, payments, report, load and save
- `src/main.cpp` - menus
- `tests/` - unit tests
