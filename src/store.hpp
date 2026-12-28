// Items, customers, sales and payments, saved to CSV files. Money is held in paisa
// (1/100 rupee) as integers so that totals never drift.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <vector>

namespace sales {

using Money = long long;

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

// Commas and line breaks would corrupt the data files.
inline bool validField(const std::string& s) {
    return !s.empty() && s.size() <= 60 && s.find_first_of(",\r\n") == std::string::npos;
}

struct Item {
    std::string sku, description;
    Money price;
    int stock;
};

struct Tier {
    const char* status;
    int discountPercent;
    Money creditLimit;  // most a customer may owe at once
};

inline const Tier* tierFor(const std::string& status) {
    static const Tier tiers[] = {{"Silver", 0, 4000000}, {"Gold", 30, 10000000}, {"Platinum", 50, 25000000}};
    for (const Tier& t : tiers)
        if (status == t.status) return &t;
    return nullptr;
}

struct Customer {
    std::string cnic, name, phone, status;
};

struct Line {
    std::string sku;
    int quantity;
    Money unitPrice;
};

struct Sale {
    int id;
    std::string date, cnic;
    int discountPercent;
    Money paid;
    std::vector<Line> lines;

    Money gross() const {
        Money g = 0;
        for (const Line& l : lines) g += l.unitPrice * l.quantity;
        return g;
    }
    Money total() const { return gross() - (gross() * discountPercent + 50) / 100; }
    Money due() const { return total() - paid; }
};

class Store {
public:
    std::map<std::string, Item> items;
    std::map<std::string, Customer> customers;
    std::vector<Sale> sales;

    bool addItem(const Item& i) {
        if (!validField(i.sku) || !validField(i.description) || i.price <= 0 || i.stock < 0) return false;
        return items.emplace(i.sku, i).second;
    }

    bool addCustomer(const Customer& c) {
        if (!validField(c.cnic) || !validField(c.name) || !validField(c.phone) || !tierFor(c.status)) return false;
        return customers.emplace(c.cnic, c).second;
    }

    Money owedBy(const std::string& cnic) const {
        Money owed = 0;
        for (const Sale& s : sales)
            if (s.cnic == cnic) owed += s.due();
        return owed;
    }

    // Records a whole sale or nothing. Returns the sale id, or -1 with the reason in 'error'.
    int sell(const std::string& cnic, const std::vector<std::pair<std::string, int>>& wanted,
             const std::string& date, std::string& error) {
        const auto customer = customers.find(cnic);
        if (customer == customers.end()) return fail(error, "Unknown customer");
        if (wanted.empty()) return fail(error, "The sale has no items");
        const Tier& tier = *tierFor(customer->second.status);
        Sale sale{sales.empty() ? 1 : sales.back().id + 1, date, cnic, tier.discountPercent, 0, {}};
        std::map<std::string, long long> quantities;
        for (const auto& [sku, quantity] : wanted) {
            if (!items.count(sku)) return fail(error, "Unknown item " + sku);
            if (quantity <= 0 || quantity > 1000000) return fail(error, "Quantity must be 1 to 1000000");
            quantities[sku] += quantity;
        }
        for (const auto& [sku, quantity] : quantities) {
            const Item& item = items.at(sku);
            if (quantity > item.stock)
                return fail(error, "Only " + std::to_string(item.stock) + " of " + sku + " in stock");
            sale.lines.push_back({sku, static_cast<int>(quantity), item.price});
        }
        if (owedBy(cnic) + sale.total() > tier.creditLimit)
            return fail(error, "Credit limit of " + format(tier.creditLimit) + " for " + tier.status +
                                   " customers would be exceeded");
        for (const Line& l : sale.lines) items.at(l.sku).stock -= l.quantity;
        sales.push_back(sale);
        return sale.id;
    }

    Sale* findSale(int id) {
        for (Sale& s : sales)
            if (s.id == id) return &s;
        return nullptr;
    }

    bool pay(int id, Money amount) {
        Sale* s = findSale(id);
        if (!s || amount <= 0 || amount > s->due()) return false;
        s->paid += amount;
        return true;
    }

    // Puts the stock back. Sales with money already paid cannot be cancelled.
    bool cancel(int id) {
        for (auto it = sales.begin(); it != sales.end(); ++it) {
            if (it->id != id) continue;
            if (it->paid > 0) return false;
            for (const Line& l : it->lines) {
                const auto item = items.find(l.sku);
                if (item != items.end()) item->second.stock += l.quantity;
            }
            sales.erase(it);
            return true;
        }
        return false;
    }

    std::string report(int lowStock = 5) const {
        Money revenue = 0, collected = 0;
        std::map<std::string, long long> units;
        std::map<std::string, Money> owed;
        for (const Sale& s : sales) {
            revenue += s.total();
            collected += s.paid;
            if (s.due() > 0) owed[s.cnic] += s.due();
            for (const Line& l : s.lines) units[l.sku] += l.quantity;
        }
        std::ostringstream out;
        out << "Sales: " << sales.size() << "   Revenue: " << format(revenue) << "   Collected: " << format(collected)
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
        out << "\nLow stock (" << lowStock << " or fewer)\n";
        bool any = false;
        for (const auto& [sku, item] : items)
            if (item.stock <= lowStock) {
                out << "  " << sku << "  " << item.description << "  " << item.stock << " left\n";
                any = true;
            }
        if (!any) out << "  (none)\n";
        return out.str();
    }

    bool save(const std::string& dir) const {
        std::ofstream i(dir + "/items.csv"), c(dir + "/customers.csv"), s(dir + "/sales.csv");
        for (const auto& [sku, x] : items)
            i << sku << ',' << x.description << ',' << format(x.price) << ',' << x.stock << '\n';
        for (const auto& [cnic, x] : customers)
            c << cnic << ',' << x.name << ',' << x.phone << ',' << x.status << '\n';
        for (const Sale& x : sales) {
            s << x.id << ',' << x.date << ',' << x.cnic << ',' << x.discountPercent << ',' << format(x.paid);
            for (const Line& l : x.lines) s << ',' << l.sku << ',' << l.quantity << ',' << format(l.unitPrice);
            s << '\n';
        }
        return static_cast<bool>(i.flush()) && static_cast<bool>(c.flush()) && static_cast<bool>(s.flush());
    }

    // Missing files mean an empty store. A damaged row gives false with its location.
    bool load(const std::string& dir, std::string& error) {
        Store next;
        const auto read = [&](const std::string& file, const auto& row) {
            std::ifstream in(dir + "/" + file);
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
            read("items.csv",
                 [&](const std::vector<std::string>& f) {
                     Money price = 0;
                     int stock = 0;
                     return f.size() == 4 && parseMoney(f[2], price) && number(f[3], stock) &&
                            next.addItem({f[0], f[1], price, stock});
                 }) &&
            read("customers.csv",
                 [&](const std::vector<std::string>& f) {
                     return f.size() == 4 && next.addCustomer({f[0], f[1], f[2], f[3]});
                 }) &&
            read("sales.csv", [&](const std::vector<std::string>& f) {
                Sale s{};
                if (f.size() < 8 || (f.size() - 5) % 3 != 0 || !number(f[0], s.id) || !number(f[3], s.discountPercent) ||
                    s.discountPercent > 100 || !parseMoney(f[4], s.paid) || !next.customers.count(f[2]))
                    return false;
                s.date = f[1];
                s.cnic = f[2];
                for (std::size_t k = 5; k < f.size(); k += 3) {
                    Line l{f[k], 0, 0};
                    if (!number(f[k + 1], l.quantity) || !parseMoney(f[k + 2], l.unitPrice)) return false;
                    s.lines.push_back(l);
                }
                next.sales.push_back(s);
                return true;
            });
        if (ok) *this = std::move(next);
        return ok;
    }

    static bool number(const std::string& s, int& out) {
        if (s.empty() || s.size() > 9 || s.find_first_not_of("0123456789") != std::string::npos) return false;
        out = std::atoi(s.c_str());
        return true;
    }

private:
    static int fail(std::string& error, const std::string& why) {
        error = why;
        return -1;
    }
};

}  // namespace sales
