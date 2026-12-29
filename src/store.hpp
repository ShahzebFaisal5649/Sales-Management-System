// Items, customers, sales and payments, saved as CSV text. Money is held in paisa
// (1/100 rupee) as integers so that totals never drift. The same code runs in the console
// program, in the tests and (compiled to WebAssembly) in the web app.
#pragma once
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

namespace sales {

using Money = long long;

constexpr Money kMaxSale = 1000000000000000LL;  // keeps discount arithmetic far from overflow
constexpr int kMaxStock = 999999999;

inline std::string format(Money m) {
    const Money a = m < 0 ? -m : m;
    const std::string paisa = std::to_string(a % 100);
    return (m < 0 ? "-" : "") + std::to_string(a / 100) + "." + (paisa.size() < 2 ? "0" : "") + paisa;
}

// Accepts "650", "650.5" or "650.50"; rejects signs, text and more than two decimals.
inline bool parseMoney(const std::string& s, Money& out) {
    const auto dot = s.find('.');
    const std::string whole = s.substr(0, dot);
    std::string frac = dot == std::string::npos ? "" : s.substr(dot + 1);
    const auto digits = [](const std::string& t) { return t.find_first_not_of("0123456789") == std::string::npos; };
    if (whole.empty() || whole.size() > 9 || frac.size() > 2 || !digits(whole) || !digits(frac)) return false;
    frac.resize(2, '0');
    out = std::atoll(whole.c_str()) * 100 + std::atoll(frac.c_str());
    return true;
}

// Commas and line breaks would corrupt the data files. 60 characters, counted in UTF-8.
inline bool validField(const std::string& s) {
    const auto length = std::count_if(s.begin(), s.end(), [](char c) { return (c & 0xC0) != 0x80; });
    return !s.empty() && length <= 60 && s.find_first_of(std::string(",\r\n\0", 4)) == std::string::npos;
}

// A real calendar date written YYYY-MM-DD.
inline bool validDate(const std::string& s) {
    if (s.size() != 10 || s[4] != '-' || s[7] != '-') return false;
    for (const std::size_t i : {0u, 1u, 2u, 3u, 5u, 6u, 8u, 9u})
        if (s[i] < '0' || s[i] > '9') return false;
    const int y = std::atoi(s.substr(0, 4).c_str()), m = std::atoi(s.substr(5, 2).c_str()),
              d = std::atoi(s.substr(8, 2).c_str());
    static const int days[] = {31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (m < 1 || m > 12 || d < 1 || d > days[m - 1]) return false;
    return m != 2 || d < 29 || (y % 4 == 0 && (y % 100 != 0 || y % 400 == 0));
}

struct Item {
    std::string sku, description;
    Money price;
    int stock;
    int reorderAt = 5;  // warn when stock falls to this level
    Money cost = 0;     // average purchase cost of one unit; 0 while unknown
    std::string supplier = "";
};

struct Supplier {
    std::string name, phone;
};

struct Tier {
    int discountPercent;
    Money creditLimit;  // most a customer may owe at once
};

inline const char* const kStatuses[] = {"Silver", "Gold", "Platinum"};

inline const char* const kDataFiles[] = {"items.csv",     "customers.csv", "sales.csv", "payments.csv",
                                         "tiers.csv",     "suppliers.csv", "purchases.csv",
                                         "costs.csv",     "returns.csv",   "expenses.csv"};

struct Customer {
    std::string cnic, name, phone, status;
};

struct Line {
    std::string sku;
    int quantity;
    Money unitPrice;
    int returned = 0;    // units that have come back on a credit note
    Money unitCost = 0;  // what a unit cost when it was sold; 0 if unknown
    int kept() const { return quantity - returned; }
};

struct PurchaseLine {
    std::string sku;
    int quantity;
    Money unitCost;
};

struct Purchase {
    int id;
    std::string date, supplier, status, received;  // status: open, received or cancelled
    std::vector<PurchaseLine> lines;
    Money total() const {
        Money t = 0;
        for (const PurchaseLine& l : lines) t += l.unitCost * l.quantity;
        return t;
    }
};

struct Return {
    int sale;
    std::string date, sku;
    int quantity;
    Money credit, refund;  // value taken off the invoice, and cash handed back
};

struct Expense {
    int id;
    std::string date, description;
    Money amount;
};

struct Payment {
    int sale;
    std::string date;
    Money amount;
};

struct Sale {
    int id;
    std::string date, cnic;
    int discountPercent;
    Money paid;
    std::vector<Line> lines;
    bool cancelled = false;  // kept on record so its number is never used again

    Money gross() const {
        Money g = 0;
        for (const Line& l : lines) g += l.unitPrice * l.kept();
        return g;
    }
    Money total() const { return gross() - (gross() * discountPercent + 50) / 100; }
    Money due() const { return cancelled ? 0 : total() - paid; }
    bool hasReturns() const {
        return std::any_of(lines.begin(), lines.end(), [](const Line& l) { return l.returned > 0; });
    }
    // Margin on the units kept, counting only lines whose cost is known.
    Money profit() const {
        if (cancelled) return 0;
        Money p = 0;
        for (const Line& l : lines)
            if (l.unitCost > 0) {
                const Money value = l.unitPrice * l.kept();
                p += value - (value * discountPercent + 50) / 100 - l.unitCost * l.kept();
            }
        return p;
    }
};

class Store {
public:
    std::map<std::string, Item> items;
    std::map<std::string, Customer> customers;
    std::vector<Sale> sales;
    std::vector<Payment> payments;
    std::map<std::string, Supplier> suppliers;
    std::vector<Purchase> purchases;
    std::vector<Return> returns;
    std::vector<Expense> expenses;
    std::map<std::string, Tier> tiers{{"Silver", {0, 4000000}}, {"Gold", {30, 10000000}}, {"Platinum", {50, 25000000}}};

    static bool validItem(const Item& i) {
        return validField(i.sku) && validField(i.description) && i.price > 0 && i.stock >= 0 && i.stock <= kMaxStock &&
               i.reorderAt >= 0 && i.reorderAt <= kMaxStock && i.cost >= 0 &&
               (i.supplier.empty() || validField(i.supplier));
    }

    bool addItem(const Item& i) { return validItem(i) && items.emplace(i.sku, i).second; }

    bool updateItem(const Item& i) {
        const auto found = items.find(i.sku);
        if (!validItem(i) || found == items.end()) return false;
        found->second = i;
        return true;
    }

    bool restock(const std::string& sku, int quantity) {
        const auto found = items.find(sku);
        if (found == items.end() || quantity <= 0 || quantity > kMaxStock - found->second.stock) return false;
        found->second.stock += quantity;
        return true;
    }

    // A product still expected from a supplier stays until the order is received or cancelled.
    bool onOrder(const std::string& sku) const {
        for (const Purchase& p : purchases)
            if (p.status == "open")
                for (const PurchaseLine& l : p.lines)
                    if (l.sku == sku) return true;
        return false;
    }

    bool removeItem(const std::string& sku) { return !onOrder(sku) && items.erase(sku) > 0; }

    static bool validCustomer(const Customer& c) {
        return validField(c.cnic) && validField(c.name) && validField(c.phone) &&
               std::any_of(std::begin(kStatuses), std::end(kStatuses), [&](const char* s) { return c.status == s; });
    }

    bool addCustomer(const Customer& c) { return validCustomer(c) && customers.emplace(c.cnic, c).second; }

    bool updateCustomer(const Customer& c) {
        const auto found = customers.find(c.cnic);
        if (!validCustomer(c) || found == customers.end()) return false;
        found->second = c;
        return true;
    }

    // A customer with sales on record stays, so that old invoices keep their name.
    bool removeCustomer(const std::string& cnic) {
        for (const Sale& s : sales)
            if (s.cnic == cnic) return false;
        return customers.erase(cnic) > 0;
    }

    bool setTier(const std::string& status, int discountPercent, Money creditLimit) {
        const auto found = tiers.find(status);
        if (found == tiers.end() || discountPercent < 0 || discountPercent > 100 || creditLimit < 0 ||
            creditLimit > kMaxSale)
            return false;
        found->second = {discountPercent, creditLimit};
        return true;
    }

    Money owedBy(const std::string& cnic) const {
        Money owed = 0;
        for (const Sale& s : sales)
            if (s.cnic == cnic) owed += s.due();
        return owed;
    }

    // Records a whole sale, with any money taken at the counter, or nothing. Only the unpaid
    // part counts against the credit limit. Returns the sale id, or -1 with the reason in 'error'.
    int sell(const std::string& cnic, const std::vector<std::pair<std::string, int>>& wanted,
             const std::string& date, std::string& error, Money paidNow = 0) {
        const auto customer = customers.find(cnic);
        if (customer == customers.end()) return fail(error, "Unknown customer");
        if (wanted.empty()) return fail(error, "The sale has no items");
        if (!validDate(date)) return fail(error, "The date must be a real date written YYYY-MM-DD");
        const std::string& status = customer->second.status;
        const Tier& tier = tiers.at(status);
        int last = 0;
        for (const Sale& s : sales) last = std::max(last, s.id);
        Sale sale{last + 1, date, cnic, tier.discountPercent, 0, {}};
        std::map<std::string, long long> quantities;
        for (const auto& [sku, quantity] : wanted) {
            if (!items.count(sku)) return fail(error, "Unknown item " + sku);
            if (quantity <= 0 || quantity > 1000000) return fail(error, "Quantity must be 1 to 1000000");
            quantities[sku] += quantity;
        }
        Money gross = 0;
        for (const auto& [sku, quantity] : quantities) {
            const Item& item = items.at(sku);
            if (quantity > item.stock)
                return fail(error, "Only " + std::to_string(item.stock) + " of " + sku + " in stock");
            if (item.price > (kMaxSale - gross) / quantity) return fail(error, "The sale is too large");
            gross += item.price * quantity;
            sale.lines.push_back({sku, static_cast<int>(quantity), item.price, 0, item.cost});
        }
        if (paidNow < 0 || paidNow > sale.total())
            return fail(error, "The payment cannot be more than the total of " + format(sale.total()));
        if (paidNow < sale.total() && owedBy(cnic) + sale.total() - paidNow > tier.creditLimit)
            return fail(error, "Credit limit of " + format(tier.creditLimit) + " for " + status +
                                   " customers would be exceeded");
        for (const Line& l : sale.lines) items.at(l.sku).stock -= l.quantity;
        sale.paid = paidNow;
        sales.push_back(sale);
        if (paidNow > 0) payments.push_back({sale.id, date, paidNow});
        return sale.id;
    }

    Sale* findSale(int id) {
        for (Sale& s : sales)
            if (s.id == id) return &s;
        return nullptr;
    }

    bool pay(int id, Money amount, const std::string& date = "") {
        Sale* s = findSale(id);
        if (!s || amount <= 0 || amount > s->due() || (!date.empty() && !validDate(date))) return false;
        s->paid += amount;
        if (!date.empty()) payments.push_back({id, date, amount});
        return true;
    }

    // Puts the stock back. Sales with money already paid cannot be cancelled.
    bool cancel(int id) {
        Sale* s = findSale(id);
        if (!s || s->cancelled || s->paid > 0 || s->hasReturns()) return false;
        for (const Line& l : s->lines) {
            const auto item = items.find(l.sku);
            if (item != items.end()) item->second.stock = std::min(kMaxStock, item->second.stock + l.quantity);
        }
        s->cancelled = true;
        return true;
    }

    // Takes goods back on a credit note: stock returns, the invoice shrinks and any money
    // paid above the new total is handed back.
    bool returnGoods(int id, const std::string& sku, int quantity, const std::string& date, std::string& error) {
        Sale* s = findSale(id);
        if (!s || s->cancelled) return fail(error, "No such open invoice") > 0;
        if (!validDate(date)) return fail(error, "The date must be a real date written YYYY-MM-DD") > 0;
        for (Line& l : s->lines) {
            if (l.sku != sku) continue;
            if (quantity <= 0 || quantity > l.kept())
                return fail(error, "Only " + std::to_string(l.kept()) + " of " + sku + " can come back") > 0;
            const Money before = s->total();
            l.returned += quantity;
            const Money refund = std::max<Money>(0, s->paid - s->total());
            s->paid -= refund;
            const auto item = items.find(sku);
            if (item != items.end()) item->second.stock = std::min(kMaxStock, item->second.stock + quantity);
            returns.push_back({id, date, sku, quantity, before - s->total(), refund});
            return true;
        }
        return fail(error, "That item is not on the invoice") > 0;
    }

    bool addSupplier(const Supplier& v) {
        return validField(v.name) && validField(v.phone) && suppliers.emplace(v.name, v).second;
    }

    bool removeSupplier(const std::string& name) {
        for (const Purchase& p : purchases)
            if (p.supplier == name && p.status == "open") return false;
        if (!suppliers.erase(name)) return false;
        for (auto& [sku, item] : items)
            if (item.supplier == name) item.supplier.clear();
        return true;
    }

    // Returns the order number, or -1 with the reason in 'error'.
    int order(const std::string& supplier, const std::vector<PurchaseLine>& wanted, const std::string& date,
              std::string& error) {
        if (!suppliers.count(supplier)) return fail(error, "Unknown supplier");
        if (wanted.empty()) return fail(error, "The order has no items");
        if (!validDate(date)) return fail(error, "The date must be a real date written YYYY-MM-DD");
        Money total = 0;
        for (const PurchaseLine& l : wanted) {
            if (!items.count(l.sku)) return fail(error, "Unknown item " + l.sku);
            if (l.quantity <= 0 || l.quantity > 1000000) return fail(error, "Quantity must be 1 to 1000000");
            if (l.unitCost <= 0 || l.unitCost > (kMaxSale - total) / l.quantity)
                return fail(error, "Enter a cost above zero for " + l.sku);
            total += l.unitCost * l.quantity;
        }
        int last = 0;
        for (const Purchase& p : purchases) last = std::max(last, p.id);
        purchases.push_back({last + 1, date, supplier, "open", "", wanted});
        return last + 1;
    }

    Purchase* findPurchase(int id) {
        for (Purchase& p : purchases)
            if (p.id == id) return &p;
        return nullptr;
    }

    // Goods in: stock goes up and each product's cost becomes the weighted average.
    bool receive(int id, const std::string& date) {
        Purchase* p = findPurchase(id);
        if (!p || p->status != "open" || !validDate(date)) return false;
        std::map<std::string, long long> arriving;
        for (const PurchaseLine& l : p->lines) {
            const auto found = items.find(l.sku);
            if (found == items.end() || (arriving[l.sku] += l.quantity) > kMaxStock - found->second.stock) return false;
        }
        for (const PurchaseLine& l : p->lines) {
            Item& item = items.at(l.sku);
            if (item.cost == 0 || item.stock == 0) {
                item.cost = l.unitCost;
            } else {
                const double units = static_cast<double>(item.stock) + l.quantity;
                item.cost = static_cast<Money>((static_cast<double>(item.cost) * item.stock +
                                                static_cast<double>(l.unitCost) * l.quantity) /
                                                   units +
                                               0.5);
            }
            item.stock += l.quantity;
        }
        p->status = "received";
        p->received = date;
        return true;
    }

    bool cancelOrder(int id) {
        Purchase* p = findPurchase(id);
        if (!p || p->status != "open") return false;
        p->status = "cancelled";
        return true;
    }

    int addExpense(const std::string& date, const std::string& description, Money amount) {
        if (!validDate(date) || !validField(description) || amount <= 0 || amount > kMaxSale) return -1;
        int last = 0;
        for (const Expense& e : expenses) last = std::max(last, e.id);
        expenses.push_back({last + 1, date, description, amount});
        return last + 1;
    }

    bool removeExpense(int id) {
        const auto found =
            std::find_if(expenses.begin(), expenses.end(), [id](const Expense& e) { return e.id == id; });
        if (found == expenses.end()) return false;
        expenses.erase(found);
        return true;
    }

    std::string report() const {
        Money revenue = 0, collected = 0;
        std::size_t count = 0;
        std::map<std::string, long long> units;
        std::map<std::string, Money> owed;
        for (const Sale& s : sales) {
            if (s.cancelled) continue;
            ++count;
            revenue += s.total();
            collected += s.paid;
            if (s.due() > 0) owed[s.cnic] += s.due();
            for (const Line& l : s.lines) units[l.sku] += l.kept();
        }
        std::ostringstream out;
        out << "Sales: " << count << "   Revenue: " << format(revenue) << "   Collected: " << format(collected)
            << "   Outstanding: " << format(revenue - collected) << "\n\nBest sellers\n";
        std::vector<std::pair<std::string, long long>> best(units.begin(), units.end());
        std::stable_sort(best.begin(), best.end(), [](const auto& a, const auto& b) { return a.second > b.second; });
        if (best.size() > 3) best.resize(3);
        for (const auto& [sku, n] : best)
            out << "  " << sku << "  " << (items.count(sku) ? items.at(sku).description : "(removed)") << "  x" << n
                << '\n';
        if (best.empty()) out << "  (no sales yet)\n";
        out << "\nOwed by customers\n";
        for (const auto& [cnic, amount] : owed) out << "  " << customers.at(cnic).name << "  " << format(amount) << '\n';
        if (owed.empty()) out << "  (nothing outstanding)\n";
        out << "\nLow stock\n";
        bool any = false;
        for (const auto& [sku, item] : items)
            if (item.stock <= item.reorderAt) {
                out << "  " << sku << "  " << item.description << "  " << item.stock << " left\n";
                any = true;
            }
        if (!any) out << "  (none)\n";
        return out.str();
    }

    // The data files, by name. Columns added later are written only when they hold something.
    std::map<std::string, std::string> files() const {
        std::ostringstream i, c, s, p, t, v, o, k, r, e;
        for (const auto& [sku, x] : items) {
            i << sku << ',' << x.description << ',' << format(x.price) << ',' << x.stock << ',' << x.reorderAt;
            if (x.cost > 0 || !x.supplier.empty()) i << ',' << format(x.cost);
            if (!x.supplier.empty()) i << ',' << x.supplier;
            i << '\n';
        }
        for (const auto& [name, x] : suppliers) v << name << ',' << x.phone << '\n';
        for (const Purchase& x : purchases) {
            o << x.id << ',' << x.date << ',' << x.supplier << ',' << x.status << ','
              << (x.received.empty() ? "-" : x.received);
            for (const PurchaseLine& l : x.lines) o << ',' << l.sku << ',' << l.quantity << ',' << format(l.unitCost);
            o << '\n';
        }
        for (const Sale& x : sales)
            for (const Line& l : x.lines)
                if (l.unitCost > 0) k << x.id << ',' << l.sku << ',' << format(l.unitCost) << '\n';
        for (const Return& x : returns)
            r << x.sale << ',' << x.date << ',' << x.sku << ',' << x.quantity << ',' << format(x.credit) << ','
              << format(x.refund) << '\n';
        for (const Expense& x : expenses)
            e << x.id << ',' << x.date << ',' << x.description << ',' << format(x.amount) << '\n';
        for (const auto& [cnic, x] : customers)
            c << cnic << ',' << x.name << ',' << x.phone << ',' << x.status << '\n';
        for (const Sale& x : sales) {
            s << (x.cancelled ? "x" : "") << x.id << ',' << x.date << ',' << x.cnic << ',' << x.discountPercent << ','
              << format(x.paid);
            for (const Line& l : x.lines) s << ',' << l.sku << ',' << l.quantity << ',' << format(l.unitPrice);
            s << '\n';
        }
        for (const Payment& x : payments) p << x.sale << ',' << x.date << ',' << format(x.amount) << '\n';
        for (const auto& [status, x] : tiers)
            t << status << ',' << x.discountPercent << ',' << format(x.creditLimit) << '\n';
        return {{"items.csv", i.str()},     {"customers.csv", c.str()}, {"sales.csv", s.str()},
                {"payments.csv", p.str()},  {"tiers.csv", t.str()},     {"suppliers.csv", v.str()},
                {"purchases.csv", o.str()}, {"costs.csv", k.str()},     {"returns.csv", r.str()},
                {"expenses.csv", e.str()}};
    }

    // Replaces the store with the given files (absent ones are empty). A damaged row gives
    // false with its location and changes nothing.
    bool parse(const std::map<std::string, std::string>& content, std::string& error) {
        Store next;
        const auto read = [&](const std::string& file, const auto& row) {
            const auto found = content.find(file);
            if (found == content.end()) return true;
            std::istringstream in(found->second);
            std::string line;
            for (int n = 1; std::getline(in, line); ++n) {
                if (!line.empty() && line.back() == '\r') line.pop_back();
                if (line.empty()) continue;
                std::vector<std::string> f;
                std::istringstream parts(line);
                for (std::string part; std::getline(parts, part, ',');) f.push_back(part);
                if (!row(f)) {
                    error = file + " line " + std::to_string(n) + " is damaged";
                    return false;
                }
            }
            return true;
        };
        const bool ok =
            read("tiers.csv",
                 [&](const std::vector<std::string>& f) {
                     int percent = 0;
                     Money limit = 0;
                     return f.size() == 3 && number(f[1], percent) && parseLarge(f[2], limit) &&
                            next.setTier(f[0], percent, limit);
                 }) &&
            read("items.csv",
                 [&](const std::vector<std::string>& f) {
                     Money price = 0, cost = 0;
                     int stock = 0, reorder = 5;
                     return f.size() >= 4 && f.size() <= 7 && parseMoney(f[2], price) && number(f[3], stock) &&
                            (f.size() < 5 || number(f[4], reorder)) && (f.size() < 6 || parseLarge(f[5], cost)) &&
                            next.addItem({f[0], f[1], price, stock, reorder, cost, f.size() == 7 ? f[6] : ""});
                 }) &&
            read("suppliers.csv",
                 [&](const std::vector<std::string>& f) {
                     return f.size() == 2 && next.addSupplier({f[0], f[1]});
                 }) &&
            read("customers.csv",
                 [&](const std::vector<std::string>& f) {
                     return f.size() == 4 && next.addCustomer({f[0], f[1], f[2], f[3]});
                 }) &&
            read("sales.csv",
                 [&](std::vector<std::string> f) {
                     Sale s{};
                     if (f.size() < 8 || (f.size() - 5) % 3 != 0) return false;
                     if (!f[0].empty() && f[0][0] == 'x') {
                         s.cancelled = true;
                         f[0].erase(0, 1);
                     }
                     if (!number(f[0], s.id) || next.findSale(s.id) || !validDate(f[1]) ||
                         !next.customers.count(f[2]) || !number(f[3], s.discountPercent) || s.discountPercent > 100 ||
                         !parseLarge(f[4], s.paid))
                         return false;
                     s.date = f[1];
                     s.cnic = f[2];
                     Money gross = 0;
                     for (std::size_t k = 5; k < f.size(); k += 3) {
                         Line l{f[k], 0, 0};
                         if (!number(f[k + 1], l.quantity) || l.quantity == 0 || !parseMoney(f[k + 2], l.unitPrice) ||
                             (l.unitPrice > 0 && l.quantity > (kMaxSale - gross) / l.unitPrice))
                             return false;
                         gross += l.unitPrice * l.quantity;
                         s.lines.push_back(l);
                     }
                     if (s.paid > (s.cancelled ? 0 : s.total())) return false;
                     next.sales.push_back(s);
                     return true;
                 }) &&
            read("costs.csv",
                 [&](const std::vector<std::string>& f) {
                     int id = 0;
                     Money cost = 0;
                     if (f.size() != 3 || !number(f[0], id) || !parseLarge(f[2], cost)) return false;
                     Sale* s = next.findSale(id);
                     if (!s) return false;
                     for (Line& l : s->lines)
                         if (l.sku == f[1]) l.unitCost = cost;
                     return true;
                 }) &&
            read("returns.csv",
                 [&](const std::vector<std::string>& f) {
                     Return r{};
                     if (f.size() != 6 || !number(f[0], r.sale) || !validDate(f[1]) || !number(f[3], r.quantity) ||
                         !parseLarge(f[4], r.credit) || !parseLarge(f[5], r.refund))
                         return false;
                     Sale* s = next.findSale(r.sale);
                     if (!s || s->cancelled) return false;
                     for (Line& l : s->lines) {
                         if (l.sku != f[2]) continue;
                         if (r.quantity == 0 || r.quantity > l.kept()) return false;
                         l.returned += r.quantity;
                         if (s->paid > s->total()) return false;
                         r.date = f[1];
                         r.sku = f[2];
                         next.returns.push_back(r);
                         return true;
                     }
                     return false;
                 }) &&
            read("purchases.csv",
                 [&](const std::vector<std::string>& f) {
                     Purchase p{};
                     if (f.size() < 8 || (f.size() - 5) % 3 != 0 || !number(f[0], p.id) || next.findPurchase(p.id) ||
                         !validDate(f[1]) || !validField(f[2]) ||
                         (f[3] != "open" && f[3] != "received" && f[3] != "cancelled") ||
                         (f[4] != "-" && !validDate(f[4])))
                         return false;
                     p.date = f[1];
                     p.supplier = f[2];
                     p.status = f[3];
                     p.received = f[4] == "-" ? "" : f[4];
                     Money total = 0;
                     for (std::size_t k = 5; k < f.size(); k += 3) {
                         PurchaseLine l{f[k], 0, 0};
                         if (!number(f[k + 1], l.quantity) || l.quantity == 0 || !parseMoney(f[k + 2], l.unitCost) ||
                             (l.unitCost > 0 && l.quantity > (kMaxSale - total) / l.unitCost))
                             return false;
                         total += l.unitCost * l.quantity;
                         p.lines.push_back(l);
                     }
                     next.purchases.push_back(p);
                     return true;
                 }) &&
            read("expenses.csv",
                 [&](const std::vector<std::string>& f) {
                     int id = 0;
                     Money amount = 0;
                     if (f.size() != 4 || !number(f[0], id) || !validDate(f[1]) || !validField(f[2]) ||
                         !parseLarge(f[3], amount))
                         return false;
                     next.expenses.push_back({id, f[1], f[2], amount});
                     return true;
                 }) &&
            read("payments.csv", [&](const std::vector<std::string>& f) {
                Payment p{0, "", 0};
                if (f.size() != 3 || !number(f[0], p.sale) || !next.findSale(p.sale) || !validDate(f[1]) ||
                    !parseLarge(f[2], p.amount))
                    return false;
                p.date = f[1];
                next.payments.push_back(p);
                return true;
            });
        if (ok) *this = std::move(next);
        return ok;
    }

    // Each file is written beside the old one and then swapped in, so a failed save cannot
    // leave half a file.
    bool save(const std::string& dir) const {
        for (const auto& [name, content] : files()) {
            const std::string file = dir + "/" + name, temporary = file + ".tmp";
            {
                std::ofstream out(temporary, std::ios::binary);
                out << content;
                if (!out.flush()) return false;
            }
            if (std::rename(temporary.c_str(), file.c_str()) != 0) {
                std::remove(file.c_str());  // Windows will not rename over an existing file
                if (std::rename(temporary.c_str(), file.c_str()) != 0) return false;
            }
        }
        return true;
    }

    // Missing files mean an empty store.
    bool load(const std::string& dir, std::string& error) {
        std::map<std::string, std::string> content;
        for (const char* name : kDataFiles) {
            std::ifstream in(dir + "/" + name);
            if (!in) continue;
            std::ostringstream text;
            text << in.rdbuf();
            content[name] = text.str();
        }
        return parse(content, error);
    }

    static bool number(const std::string& s, int& out) {
        if (s.empty() || s.size() > 9 || s.find_first_not_of("0123456789") != std::string::npos) return false;
        out = std::atoi(s.c_str());
        return true;
    }

    // Like parseMoney, for totals that can be longer than a single price.
    static bool parseLarge(const std::string& s, Money& out) {
        const auto dot = s.find('.');
        const std::string whole = s.substr(0, dot);
        std::string frac = dot == std::string::npos ? "" : s.substr(dot + 1);
        const auto digits = [](const std::string& t) { return t.find_first_not_of("0123456789") == std::string::npos; };
        if (whole.empty() || whole.size() > 14 || frac.size() > 2 || !digits(whole) || !digits(frac)) return false;
        frac.resize(2, '0');
        out = std::atoll(whole.c_str()) * 100 + std::atoll(frac.c_str());
        return true;
    }

private:
    static int fail(std::string& error, const std::string& why) {
        error = why;
        return -1;
    }
};

}  // namespace sales
