#include <cstdlib>
#include <ctime>
#include <iostream>
#include <string>

#include "store.hpp"

using namespace sales;

namespace {

std::string ask(const std::string& prompt) {
    std::cout << prompt << std::flush;
    std::string line;
    if (!std::getline(std::cin, line)) {
        std::cout << '\n';
        std::exit(0);  // every change is already on disk
    }
    const auto first = line.find_first_not_of(" \t\r");
    return first == std::string::npos ? "" : line.substr(first, line.find_last_not_of(" \t\r") - first + 1);
}

// Re-asks until a whole number is entered.
int askNumber(const std::string& prompt) {
    for (int value = 0;;) {
        if (Store::number(ask(prompt), value)) return value;
        std::cout << "  Please enter a whole number.\n";
    }
}

Money askMoney(const std::string& prompt) {
    for (Money value = 0;;) {
        if (parseMoney(ask(prompt), value)) return value;
        std::cout << "  Please enter an amount such as 650 or 650.50.\n";
    }
}

std::string today() {
    const std::time_t now = std::time(nullptr);
    char text[11] = "";
    std::strftime(text, sizeof(text), "%Y-%m-%d", std::localtime(&now));
    return text;
}

void printSale(const Store& store, const Sale& s) {
    std::cout << "\n  Sale #" << s.id << (s.cancelled ? " (cancelled)" : "") << "  " << s.date << "  "
              << store.customers.at(s.cnic).name << '\n';
    for (const Line& l : s.lines)
        std::cout << "    " << l.sku << " x" << l.quantity << " @ " << format(l.unitPrice)
                  << (l.returned ? "  (" + std::to_string(l.returned) + " returned)" : "") << '\n';
    std::cout << "    Discount " << s.discountPercent << "%   Total " << format(s.total()) << "   Paid "
              << format(s.paid) << "   Due " << format(s.due()) << '\n';
}

bool itemsMenu(Store& store) {
    const std::string c = ask("\nItems: 1) List  2) Add  3) Update price/stock  4) Remove\n> ");
    if (c == "1") {
        for (const auto& [sku, i] : store.items)
            std::cout << "  " << sku << "  " << i.description << "  " << format(i.price) << "  stock " << i.stock << '\n';
    } else if (c == "2") {
        Item item;
        item.sku = ask("SKU: ");
        item.description = ask("Description: ");
        item.price = askMoney("Price: ");
        item.stock = askNumber("Stock: ");
        const bool ok = store.addItem(item);
        std::cout << (ok ? "  Item added.\n" : "  Rejected: SKU in use, empty field, comma, or zero price.\n");
        return ok;
    } else if (c == "3" || c == "4") {
        const auto found = store.items.find(ask("SKU: "));
        if (found == store.items.end()) {
            std::cout << "  Item not found.\n";
            return false;
        }
        if (c == "4") {
            store.removeItem(found->first);
            std::cout << "  Removed.\n";
        } else {
            const Money price = askMoney("New price: ");
            if (price == 0) {
                std::cout << "  Price must be above zero.\n";
                return false;
            }
            Item next = found->second;
            next.price = price;
            next.stock = askNumber("New stock: ");
            if (!store.updateItem(next)) {
                std::cout << "  Stock is out of range.\n";
                return false;
            }
            std::cout << "  Updated.\n";
        }
        return true;
    }
    return false;
}

bool customersMenu(Store& store) {
    const std::string c = ask("\nCustomers: 1) List  2) Add  3) Change status  4) Remove\n> ");
    if (c == "1") {
        for (const auto& [cnic, x] : store.customers)
            std::cout << "  " << cnic << "  " << x.name << "  " << x.status << "  owes " << format(store.owedBy(cnic))
                      << '\n';
    } else if (c == "2") {
        Customer x;
        x.cnic = ask("CNIC: ");
        x.name = ask("Name: ");
        x.phone = ask("Phone: ");
        x.status = ask("Status (Silver/Gold/Platinum): ");
        const bool ok = store.addCustomer(x);
        std::cout << (ok ? "  Customer added.\n" : "  Rejected: CNIC in use, empty field, comma, or unknown status.\n");
        return ok;
    } else if (c == "3" || c == "4") {
        const std::string cnic = ask("CNIC: ");
        const auto found = store.customers.find(cnic);
        if (found == store.customers.end()) {
            std::cout << "  Customer not found.\n";
            return false;
        }
        if (c == "3") {
            Customer next = found->second;
            next.status = ask("New status: ");
            if (!store.updateCustomer(next)) {
                std::cout << "  Unknown status.\n";
                return false;
            }
        } else if (!store.removeCustomer(cnic)) {
            std::cout << "  Cannot remove a customer who has sales on record.\n";
            return false;
        }
        std::cout << "  Done.\n";
        return true;
    }
    return false;
}

bool newSale(Store& store) {
    const std::string cnic = ask("Customer CNIC: ");
    if (!store.customers.count(cnic)) {
        std::cout << "  Customer not found.\n";
        return false;
    }
    std::vector<std::pair<std::string, int>> lines;
    for (;;) {
        const std::string sku = ask("SKU (empty to finish): ");
        if (sku.empty()) break;
        if (!store.items.count(sku)) {
            std::cout << "  Item not found.\n";
            continue;
        }
        lines.emplace_back(sku, askNumber("Quantity: "));
    }
    std::string error;
    const Money paid = askMoney("Paid now (0 for credit): ");
    const int id = store.sell(cnic, lines, today(), error, paid);
    if (id < 0) {
        std::cout << "  Sale not made: " << error << ".\n";
        return false;
    }
    printSale(store, *store.findSale(id));
    return true;
}

}  // namespace

int main(int argc, char** argv) {
    const std::string dir = argc > 1 ? argv[1] : "data";
    Store store;
    std::string error;
    if (!store.load(dir, error)) {
        std::cerr << "Cannot start: " << error << '\n';
        return 1;  // never overwrite files we could not read
    }
    std::cout << "=== Sales Management System ===\n";
    for (;;) {
        const std::string c = ask(
            "\n1) Items  2) Customers  3) New sale  4) Payment  5) Cancel sale  6) Report  0) Exit\n> ");
        bool changed = false;
        if (c == "0") break;
        if (c == "1") changed = itemsMenu(store);
        else if (c == "2") changed = customersMenu(store);
        else if (c == "3") changed = newSale(store);
        else if (c == "4" || c == "5") {
            const int id = askNumber("Sale number: ");
            const Sale* s = store.findSale(id);
            if (!s) {
                std::cout << "  No such sale.\n";
            } else if (c == "4") {
                printSale(store, *s);
                changed = store.pay(id, askMoney("Amount: "), today());
                if (changed) std::cout << "  Payment recorded. Due " << format(store.findSale(id)->due()) << '\n';
                else std::cout << "  Rejected: must be above zero and no more than the amount due.\n";
            } else {
                changed = store.cancel(id);
                std::cout << (changed ? "  Cancelled, stock restored.\n"
                                      : "  Already cancelled, or it has payments or returns.\n");
            }
        } else if (c == "6") {
            std::cout << '\n' << store.report();
        } else {
            std::cout << "  Please choose 0-6.\n";
        }
        if (changed && !store.save(dir)) std::cout << "  Warning: could not save to '" << dir << "'.\n";
    }
    std::cout << "Bye!\n";
}
