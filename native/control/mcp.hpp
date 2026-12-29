#pragma once
#include "core/model.hpp"
#include <optional>
namespace patch {
Json preset(const string& name,bool app);
std::optional<Json> mcpResponse(const Json& request);
int serveMcp();
}
