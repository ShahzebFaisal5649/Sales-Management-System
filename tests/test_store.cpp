#include <cstdio>
#include <filesystem>
#include <fstream>

#include "../src/store.hpp"

static int failures = 0;
#define CHECK(x) \
    do { if (!(x)) { std::printf("FAIL line %d: %s\n", __LINE__, #x); ++failures; } } while (0)

using namespace sales;

int main() {
    Money m = 0;
    CHECK(parseMoney("650", m) && m == 65000);
    CHECK(parseMoney("650.5", m) && m == 65050);
    CHECK(!parseMoney("-1", m) && !parseMoney("abc", m) && !parseMoney("1.234", m) && !parseMoney("", m));
    CHECK(format(5) == "0.05" && format(65050) == "650.50");

    Store s;
    CHECK(s.addItem({"A", "Book", 100000, 100}));
    CHECK(!s.addItem({"A", "Again", 1, 1}));
    CHECK(!s.addItem({"B", "Bad, name", 1, 1}));
    CHECK(s.addCustomer({"1", "Gia", "123", "Gold"}));
    CHECK(s.addCustomer({"2", "Sam", "456", "Silver"}));
    CHECK(!s.addCustomer({"3", "X", "7", "Diamond"}));

    std::string error;
    const int id = s.sell("1", {{"A", 2}, {"A", 1}}, "2025-01-01", error);
    CHECK(id == 1);
    CHECK(s.items.at("A").stock == 97);
    CHECK(s.findSale(1)->total() == 210000);  // 30% off 3000.00, applied once
    CHECK(s.sell("1", {{"A", 98}}, "2025-01-01", error) == -1);
    CHECK(s.sell("2", {{"A", 41}}, "2025-01-01", error) == -1);  // over the Silver credit limit
    CHECK(s.sell("2", {{"nope", 1}}, "2025-01-01", error) == -1);
    CHECK(s.sell("9", {{"A", 1}}, "2025-01-01", error) == -1);
    CHECK(s.items.at("A").stock == 97);  // rejected sales change nothing

    CHECK(!s.pay(1, 0) && !s.pay(1, 210001) && !s.pay(7, 1));
    CHECK(s.pay(1, 10000));
    CHECK(s.owedBy("1") == 200000);
    CHECK(!s.cancel(1));
    CHECK(s.sell("2", {{"A", 1}}, "2025-01-02", error) == 2);
    CHECK(s.report().find("Outstanding: 3000.00") != std::string::npos);

    std::filesystem::create_directory("test_data");
    CHECK(s.save("test_data"));
    Store t;
    CHECK(t.load("test_data", error));
    CHECK(t.sales.size() == 2 && t.findSale(1)->due() == 200000 && t.items.at("A").stock == 96);
    CHECK(t.cancel(2) && t.items.at("A").stock == 97);
    CHECK(!t.cancel(2) && t.findSale(2)->cancelled && t.findSale(2)->due() == 0);
    CHECK(t.sell("2", {{"A", 1}}, "2025-01-03", error) == 3);  // a cancelled number is not reused
    CHECK(t.sell("2", {{"A", 1}}, "2025-02-30", error) == -1);
    CHECK(t.restock("A", 5) && !t.restock("A", 0) && !t.restock("A", kMaxStock) && !t.restock("Z", 1));
    CHECK(t.pay(1, 100, "2025-01-04") && t.payments.size() == 1);
    CHECK(t.setTier("Silver", 10, 500000) && !t.setTier("Silver", 101, 1) && !t.setTier("Diamond", 1, 1));
    CHECK(t.save("test_data") && t.save("test_data"));
    Store u;
    CHECK(u.load("test_data", error));
    CHECK(u.findSale(2)->cancelled && u.payments.size() == 1 && u.tiers.at("Silver").discountPercent == 10);
    CHECK(!u.parse({{"sales.csv", "1,2025-01-01,nobody,0,0.00,A,1,1.00\n"}}, error));
    CHECK(u.parse({{"items.csv", "A,Book,1.00,3\n"}}, error) && u.items.at("A").reorderAt == 5);
    CHECK(!u.parse({{"items.csv", "A,Book,1.00,3\nA,Book,1.00,3\n"}}, error));
    CHECK(!u.parse({{"customers.csv", "1,A,1,Gold\n"},
                    {"sales.csv", "1,2025-01-01,1,0,0.00,A,1,1.00\n1,2025-01-01,1,0,0.00,A,1,1.00\n"}},
                   error));
    CHECK(!u.parse({{"customers.csv", "1,A,1,Gold\n"}, {"sales.csv", "1,2025-01-01,1,0,2.00,A,1,1.00\n"}}, error));
    CHECK(validDate("2024-02-29") && !validDate("2025-02-29") && !validDate("2025-13-01"));
    { std::ofstream("test_data/items.csv") << "A,Book,oops,1\n"; }
    CHECK(!t.load("test_data", error));
    CHECK(error == "items.csv line 1 is damaged");
    CHECK(t.sales.size() == 3);
    std::filesystem::remove_all("test_data");

    // Money taken at the counter does not count against the credit limit.
    Store w;
    CHECK(w.addItem({"A", "Book", 100000, 100}) && w.addCustomer({"1", "Sam", "1", "Silver"}));
    CHECK(w.sell("1", {{"A", 50}}, "2025-03-01", error) == -1);
    CHECK(w.sell("1", {{"A", 50}}, "2025-03-01", error, 5000001) == -1);
    CHECK(w.sell("1", {{"A", 50}}, "2025-03-01", error, 5000000) == 1 && w.payments.size() == 1);

    // Purchase orders raise stock and set a weighted average cost.
    CHECK(w.addSupplier({"Paper Mill", "1"}) && !w.addSupplier({"Paper Mill", "2"}));
    const std::vector<PurchaseLine> first{{"A", 10, 40000}};
    CHECK(w.order("Nobody", first, "2025-03-02", error) == -1);
    CHECK(w.order("Paper Mill", first, "2025-03-02", error) == 1);
    CHECK(!w.removeItem("A") && !w.removeSupplier("Paper Mill"));
    CHECK(w.receive(1, "2025-03-03") && !w.receive(1, "2025-03-03") && !w.cancelOrder(1));
    CHECK(w.items.at("A").stock == 60 && w.items.at("A").cost == 40000);
    const std::vector<PurchaseLine> more{{"A", 60, 60000}};
    CHECK(w.order("Paper Mill", more, "2025-03-04", error) == 2 && w.receive(2, "2025-03-04"));
    CHECK(w.items.at("A").cost == 50000 && w.items.at("A").stock == 120);
    CHECK(w.sell("1", {{"A", 4}}, "2025-03-05", error, 100000) == 2);
    CHECK(w.findSale(2)->profit() == 200000);

    // Returns shrink the invoice, restock and refund only what was overpaid.
    CHECK(w.returnGoods(2, "A", 1, "2025-03-06", error) && w.findSale(2)->due() == 200000);
    CHECK(w.returnGoods(2, "A", 3, "2025-03-06", error) && w.findSale(2)->total() == 0);
    CHECK(w.returns.back().refund == 100000 && w.findSale(2)->paid == 0 && w.items.at("A").stock == 120);
    CHECK(!w.returnGoods(2, "A", 1, "2025-03-06", error) && !w.cancel(2));
    CHECK(w.addExpense("2025-03-06", "Rent", 500000) == 1 && w.addExpense("2025-03-06", "a,b", 1) == -1);

    Store x;
    CHECK(x.parse(w.files(), error));
    CHECK(x.files() == w.files() && x.findSale(2)->total() == 0 && x.purchases.size() == 2 && x.expenses.size() == 1);
    CHECK(x.removeExpense(1) && !x.removeExpense(1) && x.removeSupplier("Paper Mill"));

    std::printf(failures ? "%d check(s) failed\n" : "All tests passed\n", failures);
    return failures ? 1 : 0;
}
