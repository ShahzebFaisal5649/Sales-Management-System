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

const char* const kFiles[] = {"items.csv", "customers.csv", "sales.csv", "payments.csv", "tiers.csv"};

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
        for (const char* name : kFiles)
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
        return store.updateItem({sku, description, m, stock, reorderAt}) ||
               refuse("Fill in every field (no commas, 60 characters at most)");
    }

    bool removeItem(const std::string& sku) { return store.removeItem(sku) || refuse("No such item"); }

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
    int sell(const std::string& customer, const std::string& lines, const std::string& date) {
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
        return store.sell(customer, wanted, date, error);
    }

    bool pay(int id, const std::string& amount, const std::string& date) {
        Money m = 0;
        return (Store::parseLarge(amount, m) && store.pay(id, m, date)) ||
               refuse("The payment must be above zero and no more than the amount due");
    }

    bool cancel(int id) { return store.cancel(id) || refuse("A sale with payments cannot be cancelled"); }

    std::string report() const { return store.report(); }

    val state() const {
        val items = val::array(), customers = val::array(), salesList = val::array(), payments = val::array(),
            tiers = val::object();
        for (const auto& [sku, i] : store.items) {
            val row = val::object();
            row.set("sku", sku);
            row.set("description", i.description);
            row.set("price", paisa(i.price));
            row.set("stock", i.stock);
            row.set("reorderAt", i.reorderAt);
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
        .function("pay", &Shop::pay)
        .function("cancel", &Shop::cancel)
        .function("report", &Shop::report)
        .function("state", &Shop::state);
}
