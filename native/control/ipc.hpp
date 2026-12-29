#pragma once
#include "core/store.hpp"
#include <memory>

namespace patch {
class Service;
class IpcServer {
    struct Impl;
    std::unique_ptr<Impl> impl;
public:
    IpcServer(const fs::path& root, Service&);
    ~IpcServer();
    IpcServer(const IpcServer&) = delete;
};
std::optional<Json> tryRequest(const fs::path& root, const Json& request);
}
