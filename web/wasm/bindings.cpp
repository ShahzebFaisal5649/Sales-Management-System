// Exposes the C++ shop rules in ../../src/store.hpp to JavaScript. Money crosses the
// boundary as decimal text ("650.50") so it is parsed by the same code as everywhere else.
#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include "../../src/store.hpp"

using emscripten::val;
using namespace sales;

namespace {

double paisa(Money m) { return static_cast<double>(m); }  // exact up to 2^53 paisa

struct Shop {
    Store store;
    std::string error;

    std::string lastError() const { return error; }
    bool refuse(const char* why) {
        error = why;
        return false;
    }

    bool load(val files) {
        std::map<std::string, std::string> content;
        for (const char* name : kDataFiles)
            if (files[name].typeOf().as<std::string>() == "string") content[name] = files[name].as<std::string>();
        return store.parse(content, error);
    }

    val dump() const {
        val out = val::object();
        for (const auto& [name, content] : store.files()) out.set(name, content);
        return out;
    }

    bool addItem(const std::string& sku, const std::string& description, const std::string& price, int stock,
                 int reorderAt) {
        Money m = 0;
        if (!parseMoney(price, m) || m <= 0) return refuse("Enter a price above zero, such as 650 or 650.50");
        const Item item{sku, description, m, stock, reorderAt};
        if (!Store::validItem(item)) return refuse("Fill in every field (no commas, 60 characters at most)");
        return store.addItem(item) || refuse("That SKU is already in use");
    }

    bool updateItem(const std::string& sku, const std::string& description, const std::string& price, int stock,
                    int reorderAt) {
        Money m = 0;
        if (!parseMoney(price, m) || m <= 0) return refuse("Enter a price above zero, such as 650 or 650.50");
        const auto found = store.items.find(sku);
        if (found == store.items.end()) return refuse("No such item");
        return store.updateItem({sku, description, m, stock, reorderAt, found->second.cost, found->second.supplier}) ||
               refuse("Fill in every field (no commas, 60 characters at most)");
    }

    // Cost ("" or "0" when unknown) and the usual supplier ("" for none).
    bool setSource(const std::string& sku, const std::string& cost, const std::string& supplier) {
        const auto found = store.items.find(sku);
        if (found == store.items.end()) return refuse("No such item");
        Money m = 0;
        if (!cost.empty() && !parseMoney(cost, m)) return refuse("Enter the cost as an amount, such as 420 or 420.50");
        if (!supplier.empty() && !store.suppliers.count(supplier)) return refuse("Unknown supplier");
        Item next = found->second;
        next.cost = m;
        next.supplier = supplier;
        return store.updateItem(next) || refuse("That product could not be changed");
    }

    bool addSupplier(const std::string& name, const std::string& phone) {
        if (!validField(name) || !validField(phone))
            return refuse("Fill in every field (no commas, 60 characters at most)");
        return store.addSupplier({name, phone}) || refuse("That supplier is already listed");
    }

    bool removeSupplier(const std::string& name) {
        return store.removeSupplier(name) || refuse("This supplier has an open order");
    }

    // lines: "sku,quantity,cost" on separate lines. Returns the order number or -1.
    int order(const std::string& supplier, const std::string& lines, const std::string& date) {
        std::vector<PurchaseLine> wanted;
        std::istringstream in(lines);
        for (std::string row; std::getline(in, row);) {
            const auto last = row.rfind(',');
            const auto first = last == std::string::npos || last == 0 ? std::string::npos : row.rfind(',', last - 1);
            PurchaseLine l{"", 0, 0};
            if (first == std::string::npos || !Store::number(row.substr(first + 1, last - first - 1), l.quantity) ||
                !parseMoney(row.substr(last + 1), l.unitCost)) {
                refuse("Each line needs a whole quantity and a cost");
                return -1;
            }
            l.sku = row.substr(0, first);
            wanted.push_back(l);
        }
        return store.order(supplier, wanted, date, error);
    }

    bool receive(int id, const std::string& date) {
        return store.receive(id, date) || refuse("This order cannot be received");
    }

    bool cancelOrder(int id) { return store.cancelOrder(id) || refuse("Only an open order can be cancelled"); }

    bool returnGoods(int id, const std::string& sku, int quantity, const std::string& date) {
        return store.returnGoods(id, sku, quantity, date, error);
    }

    int addExpense(const std::string& date, const std::string& description, const std::string& amount) {
        Money m = 0;
        const int id = Store::parseLarge(amount, m) ? store.addExpense(date, description, m) : -1;
        if (id < 0) refuse("Enter a date, a note without commas and an amount above zero");
        return id;
    }

    bool removeExpense(int id) { return store.removeExpense(id) || refuse("No such entry"); }

    bool removeItem(const std::string& sku) {
        return store.removeItem(sku) || refuse("This product is on an open purchase order");
    }

    bool restock(const std::string& sku, int quantity) {
        return store.restock(sku, quantity) || refuse("Enter a quantity of 1 or more");
    }

    bool addCustomer(const std::string& id, const std::string& name, const std::string& phone,
                     const std::string& status) {
        const Customer c{id, name, phone, status};
        if (!Store::validCustomer(c)) return refuse("Fill in every field (no commas, 60 characters at most)");
        return store.addCustomer(c) || refuse("That customer ID is already in use");
    }

    bool updateCustomer(const std::string& id, const std::string& name, const std::string& phone,
                        const std::string& status) {
        return store.updateCustomer({id, name, phone, status}) ||
               refuse("Fill in every field (no commas, 60 characters at most)");
    }

    bool removeCustomer(const std::string& id) {
        return store.removeCustomer(id) || refuse("A customer with sales on record cannot be removed");
    }

    bool setTier(const std::string& status, int percent, const std::string& limit) {
        Money m = 0;
        return (Store::parseLarge(limit, m) && store.setTier(status, percent, m)) ||
               refuse("Discount must be 0 to 100 and the limit an amount");
    }

    // lines: "sku,quantity" on separate lines. Returns the sale number or -1.
    int sell(const std::string& customer, const std::string& lines, const std::string& date, const std::string& paid) {
        Money now = 0;
        if (!paid.empty() && !Store::parseLarge(paid, now)) {
            refuse("Enter the amount paid as a number, such as 500 or 500.50");
            return -1;
        }
        std::vector<std::pair<std::string, int>> wanted;
        std::istringstream in(lines);
        for (std::string row; std::getline(in, row);) {
            const auto comma = row.rfind(',');
            int quantity = 0;
            if (comma == std::string::npos || !Store::number(row.substr(comma + 1), quantity)) {
                refuse("Quantity must be a whole number");
                return -1;
            }
            wanted.emplace_back(row.substr(0, comma), quantity);
        }
        return store.sell(customer, wanted, date, error, now);
    }

    bool pay(int id, const std::string& amount, const std::string& date) {
        Money m = 0;
        return (Store::parseLarge(amount, m) && store.pay(id, m, date)) ||
               refuse("The payment must be above zero and no more than the amount due");
    }

    bool cancel(int id) { return store.cancel(id) || refuse("A sale with payments or returns cannot be cancelled"); }

    std::string report() const { return store.report(); }

    val state() const {
        val items = val::array(), customers = val::array(), salesList = val::array(), payments = val::array(),
            tiers = val::object();
        val suppliers = val::array(), purchases = val::array(), returns = val::array(), expenses = val::array();
        for (const auto& [name, v] : store.suppliers) {
            val row = val::object();
            row.set("name", name);
            row.set("phone", v.phone);
            suppliers.call<void>("push", row);
        }
        for (const Purchase& p : store.purchases) {
            val row = val::object(), lines = val::array();
            for (const PurchaseLine& l : p.lines) {
                val line = val::object();
                line.set("sku", l.sku);
                line.set("quantity", l.quantity);
                line.set("unitCost", paisa(l.unitCost));
                lines.call<void>("push", line);
            }
            row.set("id", p.id);
            row.set("date", p.date);
            row.set("supplier", p.supplier);
            row.set("status", p.status);
            row.set("received", p.received);
            row.set("total", paisa(p.total()));
            row.set("lines", lines);
            purchases.call<void>("push", row);
        }
        for (const Return& r : store.returns) {
            val row = val::object();
            row.set("sale", r.sale);
            row.set("date", r.date);
            row.set("sku", r.sku);
            row.set("quantity", r.quantity);
            row.set("credit", paisa(r.credit));
            row.set("refund", paisa(r.refund));
            returns.call<void>("push", row);
        }
        for (const Expense& e : store.expenses) {
            val row = val::object();
            row.set("id", e.id);
            row.set("date", e.date);
            row.set("description", e.description);
            row.set("amount", paisa(e.amount));
            expenses.call<void>("push", row);
        }
        for (const auto& [sku, i] : store.items) {
            val row = val::object();
            row.set("sku", sku);
            row.set("description", i.description);
            row.set("price", paisa(i.price));
            row.set("stock", i.stock);
            row.set("reorderAt", i.reorderAt);
            row.set("cost", paisa(i.cost));
            row.set("supplier", i.supplier);
            items.call<void>("push", row);
        }
        for (const auto& [id, c] : store.customers) {
            val row = val::object();
            row.set("id", id);
            row.set("name", c.name);
            row.set("phone", c.phone);
            row.set("status", c.status);
            row.set("owed", paisa(store.owedBy(id)));
            customers.call<void>("push", row);
        }
        for (const Sale& s : store.sales) {
            val row = val::object(), lines = val::array();
            for (const Line& l : s.lines) {
                val line = val::object();
                line.set("sku", l.sku);
                line.set("quantity", l.quantity);
                line.set("unitPrice", paisa(l.unitPrice));
                line.set("returned", l.returned);
                line.set("unitCost", paisa(l.unitCost));
                lines.call<void>("push", line);
            }
            row.set("id", s.id);
            row.set("date", s.date);
            row.set("customer", s.cnic);
            row.set("discountPercent", s.discountPercent);
            row.set("cancelled", s.cancelled);
            row.set("gross", paisa(s.gross()));
            row.set("total", paisa(s.total()));
            row.set("paid", paisa(s.paid));
            row.set("due", paisa(s.due()));
            row.set("profit", paisa(s.profit()));
            row.set("lines", lines);
            salesList.call<void>("push", row);
        }
        for (const Payment& p : store.payments) {
            val row = val::object();
            row.set("sale", p.sale);
            row.set("date", p.date);
            row.set("amount", paisa(p.amount));
            payments.call<void>("push", row);
        }
        for (const auto& [status, t] : store.tiers) {
            val row = val::object();
            row.set("discountPercent", t.discountPercent);
            row.set("creditLimit", paisa(t.creditLimit));
            tiers.set(status, row);
        }
        val out = val::object();
        out.set("items", items);
        out.set("customers", customers);
        out.set("sales", salesList);
        out.set("payments", payments);
        out.set("tiers", tiers);
        out.set("suppliers", suppliers);
        out.set("purchases", purchases);
        out.set("returns", returns);
        out.set("expenses", expenses);
        return out;
    }
};

}  // namespace

EMSCRIPTEN_BINDINGS(shop) {
    emscripten::class_<Shop>("Shop")
        .constructor<>()
        .function("error", &Shop::lastError)
        .function("load", &Shop::load)
        .function("dump", &Shop::dump)
        .function("addItem", &Shop::addItem)
        .function("updateItem", &Shop::updateItem)
        .function("removeItem", &Shop::removeItem)
        .function("restock", &Shop::restock)
        .function("addCustomer", &Shop::addCustomer)
        .function("updateCustomer", &Shop::updateCustomer)
        .function("removeCustomer", &Shop::removeCustomer)
        .function("setTier", &Shop::setTier)
        .function("sell", &Shop::sell)
        .function("setSource", &Shop::setSource)
        .function("addSupplier", &Shop::addSupplier)
        .function("removeSupplier", &Shop::removeSupplier)
        .function("order", &Shop::order)
        .function("receive", &Shop::receive)
        .function("cancelOrder", &Shop::cancelOrder)
        .function("returnGoods", &Shop::returnGoods)
        .function("addExpense", &Shop::addExpense)
        .function("removeExpense", &Shop::removeExpense)
        .function("pay", &Shop::pay)
        .function("cancel", &Shop::cancel)
        .function("report", &Shop::report)
        .function("state", &Shop::state);
}
