CXX ?= g++
CXXFLAGS = -std=c++17 -O2 -Wall -Wextra -Wpedantic -Wshadow -Wconversion

all: sales

sales: src/main.cpp src/store.hpp
	$(CXX) $(CXXFLAGS) src/main.cpp -o $@

test: tests/test_store.cpp src/store.hpp
	$(CXX) $(CXXFLAGS) tests/test_store.cpp -o test_store
	./test_store

clean:
	rm -f sales sales.exe test_store test_store.exe

.PHONY: all test clean
