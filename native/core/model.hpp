#pragma once
#include <json.hpp>
#include <stdexcept>
#include <string>
#include <vector>

namespace patch {
using Json = nlohmann::json;
using std::string;
constexpr int maxNodes = 36;
constexpr int maxLinks = 256;
constexpr int maxPatches = 32;
constexpr size_t maxSkinBytes = 64 * 1024;
constexpr size_t maxDocumentBytes = 1024 * 1024;
constexpr size_t maxMessageBytes = 2 * 1024 * 1024;

struct Device {
    string id, name, kind, role;
    int channels = 2;
    bool isDefault = false;
};
using Devices = std::vector<Device>;
void to_json(Json&, const Device&);
const Device* findDevice(const Devices&, const string& kind, const string& id);
void require(bool ok, const string& message);
Json parseJson(const string& data);
Json initialState(const Devices& devices);
Json& active(Json& state);
const Json& active(const Json& state);
Json& byId(Json& list, const string& id);
void validate(const Json& state);
void validateSkin(const Json& skin,bool app);
void edit(Json& state, const Json& op);
string newId();
}
