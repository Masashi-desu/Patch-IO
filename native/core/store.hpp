#pragma once
#include "core/model.hpp"
#include <filesystem>
#include <optional>

namespace patch {
namespace fs = std::filesystem;
fs::path storageRoot();
string readText(const fs::path& path, size_t limit);
class Store {
    fs::path root_;
    intptr_t lock_ = -1;
public:
    explicit Store(fs::path root = storageRoot());
    ~Store();
    Store(const Store&) = delete;
    Store& operator=(const Store&) = delete;
    const fs::path& root() const { return root_; }
    bool ownsLock() const { return lock_ != -1; }
    bool tryLock();
    bool waitForOwnership();
    std::optional<Json> load() const;
    void save(const Json& document) const;
};
}
