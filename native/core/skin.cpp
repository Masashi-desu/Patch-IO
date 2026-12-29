#include "core/model.hpp"
#include <algorithm>
#include <cctype>
#include <set>
#include <string_view>

namespace patch {
namespace {
using View = std::string_view;

bool whitespace(char c) { return std::isspace(static_cast<unsigned char>(c)) != 0; }
string lower(View v) {
    string s(v);
    for (auto& c : s) c = char(std::tolower(static_cast<unsigned char>(c)));
    return s;
}

// A deliberately small fragment language, not a general HTML parser. Reject
// unsupported input at the CLI boundary too. The WebView independently rebuilds
// the allowed DOM in an inert template, never activating the submitted string.
class Fragment {
    View src;
    std::set<string> slots;
    std::vector<string> open;
    size_t pos = 0;
    int count = 0;
    void spaces() {
        while (pos < src.size() && whitespace(src[pos])) ++pos;
    }
    bool take(char c) {
        if (pos < src.size() && src[pos] == c) {++pos;return true;}
        return false;
    }
    string token() {
        const size_t begin = pos;
        while (pos < src.size() && std::isalnum(static_cast<unsigned char>(src[pos]))) ++pos;
        require(pos != begin,"HTML のタグまたは属性を確認してください");
        return lower(src.substr(begin,pos-begin));
    }
    void element() {
        static const std::set<string> allowed{"div","section","article","header","footer","main","aside",
            "strong","small","span","p","i","b","em","code","h1","h2","h3","hr","br","slot"};
        if (src.substr(pos,4) == "<!--") {
            size_t end = src.find("-->",pos+4);
            require(end != View::npos,"HTML コメントが閉じていません");
            pos = end+3;
            return;
        }
        ++pos;
        bool closing = take('/');
        auto tag = token();
        require(allowed.contains(tag),"使用できない HTML 要素です: " + tag);
        spaces();
        if (closing) {
            require(take('>') && !open.empty() && open.back() == tag,"HTML の終了タグを確認してください");
            open.pop_back();
            return;
        }
        require(open.empty() || open.back() != "slot","slot の中には要素を配置できません");
        std::set<string> attrs;
        while (pos < src.size() && src[pos] != '>' && src[pos] != '/') {
            auto attr = token();
            require((attr == "class" || (tag == "slot" && attr == "name")) && attrs.insert(attr).second,
                    "使用できない HTML 属性です: " + attr);
            spaces();
            require(take('='),"HTML 属性には値が必要です");
            spaces();
            require(pos < src.size() && (src[pos]=='"' || src[pos]=='\''),"HTML 属性の値を引用符で囲んでください");
            char quote = src[pos++];
            size_t end = src.find(quote,pos);
            require(end != View::npos,"HTML 属性が閉じていません");
            if (attr == "name") {
                string name(src.substr(pos,end-pos));
                require(slots.erase(name)==1,"不明または重複するスロットです: " + name);
            }
            pos = end+1;
            spaces();
        }
        bool empty = tag == "br" || tag == "hr";
        if (empty) take('/');
        require(take('>'),"HTML タグは > で閉じてください");
        if (!empty) {
            open.push_back(tag);
            require(open.size()<=16,"HTML の入れ子は 16 階層までです");
        }
        if (tag == "slot") require(attrs.contains("name"),"slot に name が必要です");
    }
public:
    Fragment(View src,bool app) : src(src) {
        if (app) slots={"sidebar","toolbar","canvas","status"};
        else slots={"header","channels","controls"};
    }
    void validate() {
        if (std::all_of(src.begin(),src.end(),whitespace)) return;
        while (pos < src.size()) {
            require(++count<=512,"HTML の要素数が多すぎます");
            if (src[pos]=='<') element();
            else {
                auto end=src.find('<',pos);
                pos=end==View::npos?src.size():end;
            }
        }
        require(open.empty(),"HTML に終了タグがありません");
        if (!slots.empty()) throw std::invalid_argument("必須スロットがありません: " + *slots.begin());
    }
};

void validateCss(View css) {
    string normalized;
    int braces=0;
    char quote=0;
    for (size_t i=0;i<css.size();++i) {
        char c=css[i];
        require(c!='\\' && c!='\0',"CSS エスケープは使用できません");
        if (quote) {
            if (c==quote) quote=0;
        } else if (c=='\'' || c=='"') quote=c;
        else if (css.substr(i,2)=="/*") {
            size_t end=css.find("*/",i+2);
            require(end!=View::npos,"CSS コメントが閉じていません");
            i=end+1;
            continue;
        } else if (c=='{') require(++braces<=32,"CSS の階層が深すぎます");
        else if (c=='}') require(--braces>=0,"CSS の括弧が一致しません");
        if (!whitespace(c)) normalized+=c;
    }
    require(braces==0 && !quote,"CSS の括弧または引用符が閉じていません");
    auto value=lower(normalized);
    for (auto token : {"@import","@namespace","@font-face","url(","image-set("})
        require(value.find(token)==string::npos,"デザインから外部リソースは参照できません");
}
}
void validateSkin(const Json& skin,bool app) {
    require(skin.is_object(),"デザインに HTML と CSS を指定してください");
    for (const auto& [key,value] : skin.items())
        require((key=="html" || key=="css") && value.is_string(),"HTML または CSS は文字列で指定してください");
    auto html=skin.value("html",""),css=skin.value("css","");
    require(html.size()+css.size()<=maxSkinBytes,"デザインは HTML と CSS 合計で 64 KiB までです");
    require(html.find('\0')==string::npos,"HTML にヌル文字は使用できません");
    Fragment(html,app).validate();
    validateCss(css);
}
}
