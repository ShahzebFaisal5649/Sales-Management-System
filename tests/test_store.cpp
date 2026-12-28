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
    { std::ofstream("test_data/items.csv") << "A,Book,oops,1\n"; }
    CHECK(!t.load("test_data", error));
    CHECK(error == "items.csv line 1 is damaged");
    CHECK(t.sales.size() == 1);
    std::filesystem::remove_all("test_data");

    std::printf(failures ? "%d check(s) failed\n" : "All tests passed\n", failures);
    return failures ? 1 : 0;
}
