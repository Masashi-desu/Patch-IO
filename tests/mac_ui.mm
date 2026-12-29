// Exercise the production WKScriptMessageHandler and the embedded HTML. No window,
// system output, microphone, user profile, or external web server is needed.
#include "mac/bridge.hpp"
#import <AppKit/AppKit.h>
#include <iostream>

namespace {
void tick() {
    [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:.04]];
}
id evaluate(WKWebView* view, NSString* script) {
    __block bool done=false;
    __block id result;
    __block NSError* failure;
    [view evaluateJavaScript:script completionHandler:^(id value,NSError* error) {
        result=value;failure=error;done=true;
    }];
    NSDate* end = [NSDate dateWithTimeIntervalSinceNow:5];
    while (!done && end.timeIntervalSinceNow>0) tick();
    patch::require(done,"no WebKit response");
    if (failure) throw std::runtime_error(failure.description.UTF8String);
    return result;
}
void until(WKWebView* view,NSString* expression) {
    NSDate* end = [NSDate dateWithTimeIntervalSinceNow:6];
    while (end.timeIntervalSinceNow>0) {
        if ([evaluate(view,expression) boolValue]) return;
        tick();
    }
    id content=evaluate(view,@"document.body?.innerText.slice(0,250)");
    throw std::runtime_error(std::string(expression.UTF8String) + " timed out: " + [[NSString stringWithFormat:@"%@",content] UTF8String]);
}
}
int main() {
    @autoreleasepool {
        [NSApplication.sharedApplication setActivationPolicy:NSApplicationActivationPolicyProhibited];
        auto tmp=patch::fs::temp_directory_path()/patch::newId();
        int result = 0;
        try {
            patch::Store store(tmp);
            patch::Service service(store,true);
            patch::require(service.handle({{"op","edit"},{"changes",patch::Json::array({
                {{"op","patch.select"},{"id","check"}},
                {{"op","patch.duplicate"},{"id","silent"},{"name","Silent"}},
                {{"op","patch.select"},{"id","check"}}
            })}})["ok"] == true,"test fixture failed");
            auto* bridge=[[PatchBridge alloc] initWithService:&service];
            WKWebView* view=[bridge createView:NSMakeRect(0,0,1260,760)];
            try {
                until(view,@"!!document.querySelector('#app')?.shadowRoot?.querySelector('.node')");
                evaluate(view,@"window.findInApp = s=>document.querySelector('#app').shadowRoot.querySelector(s); true");
                until(view,@"findInApp('.title span').textContent==='サウンドチェック'");
                // Offscreen WebKit can suspend requestAnimationFrame until displayed.
                evaluate(view,@"findInApp('.transport').click()");
                until(view,@"findInApp('.transport').textContent==='停止'");
                until(view,@"findInApp('[data-id=meter]').shadowRoot.querySelector('.reading').textContent==='−26'");
                evaluate(view,@"findInApp('.transport').click()");
                until(view,@"findInApp('.transport').textContent==='開始'");
                // Both patches are internal tone -> meter. A queued patch switch
                // stops the engine and must never turn a Stop click into Start.
                evaluate(view,@"findInApp('.transport').click()");
                until(view,@"findInApp('.transport').textContent==='停止'");
                evaluate(view,@"window.stopButton=findInApp('.transport');findInApp('.patch[data-id=silent]').click();stopButton.click()");
                until(view,@"findInApp('.title span').textContent==='Silent' && !stopButton.disabled");
                patch::require(service.handle({{"op","status"}})["data"]["running"]==false,"Stop started another patch");
                evaluate(view,@"findInApp('.patch[data-id=check]').click()");
                until(view,@"findInApp('.title span').textContent==='サウンドチェック'");
                evaluate(view,@"findInApp('[data-act=design]').click()");
                until(view,@"document.querySelector('dialog').open");
                evaluate(view,@"const pick=document.querySelector('[name=targetId]'); pick.value='mix'; pick.onchange(); true");
                evaluate(view,@"const preset=document.querySelector('[name=preset]'); preset.value='rack'; preset.onchange(); true");
                evaluate(view,@"document.querySelector('dialog [type=submit]').click()");
                until(view,@"!!findInApp('[data-id=mix]').shadowRoot.querySelector('.rail')");
                auto stored=store.load();
                patch::require(stored.has_value() && patch::byId(patch::active(*stored)["nodes"],"mix").contains("skin"),
                               "native persistence did not receive the skin");
                evaluate(view,@"findInApp('[data-act=undo]').click()");
                until(view,@"!findInApp('[data-id=mix]').shadowRoot.querySelector('.rail')");
                evaluate(view,@"findInApp('[data-act=design]').click()");
                until(view,@"document.querySelector('dialog').open");
                evaluate(view,@"document.querySelector('[name=css]').value='.workspace {--brand: green;}'");
                auto update = [&](patch::Json operation) {
                    patch::require(service.handle({{"op","edit"},{"changes",patch::Json::array({operation})}})["ok"] == true,
                                   "external change failed");
                };
                update({{"op","node.set"},{"id","mix"},{"gainDb",-9}});
                until(view,@"findInApp('[data-id=mix]').shadowRoot.querySelector('.gain').value==='-9'");
                until(view,@"document.querySelector('dialog').open && !document.querySelector('dialog [type=submit]').disabled");
                update({{"op","skin"},{"css",".workspace {--brand: blue;}"}});
                until(view,@"document.querySelector('dialog [type=submit]').disabled && document.querySelector('[name=css]').value.includes('green')");
                evaluate(view,@"document.querySelector('dialog').close()");
                until(view,@"!document.querySelector('dialog').firstChild");
                // Unplugging a device or quitting a source app must not reset
                // routing when the user only edits a label or gain.
                update({{"op","node.add"},{"id","offline"},{"kind","input"},{"name","Offline"},
                        {"device","hw:patch-io-offline-test"},{"pair",3}});
                update({{"op","node.add"},{"id","closed"},{"kind","input"},{"name","Closed"},
                        {"device","app:io.patch-io.closed-test"},{"muteOriginal",true}});
                for (auto id : {"offline","closed"}) {
                    NSString* selector = [NSString stringWithFormat:@"findInApp('[data-id=%s]')",id];
                    until(view,[selector stringByAppendingString:@" != null"]);
                    evaluate(view,[selector stringByAppendingString:@".shadowRoot.querySelector('[data-act=node-edit]').click()"]);
                    until(view,@"document.querySelector('dialog').open");
                    evaluate(view,@"document.querySelector('dialog [name=name]').value='Edited';document.querySelector('dialog [type=submit]').click()");
                    until(view,@"!document.querySelector('dialog').firstChild");
                    auto saved = store.load();
                    auto& edited = patch::byId(patch::active(*saved)["nodes"],id);
                    patch::require(edited.at("name")=="Edited","name not updated");
                    if (edited.at("id")=="offline") patch::require(edited.at("pair")==3,"offline channel pair reset");
                    else patch::require(edited.at("muteOriginal")==true,"closed app muteOriginal reset");
                }
                evaluate(view,@"findInApp('[data-act=agents]').click()");
                until(view,@"document.querySelector('dialog pre')?.textContent.startsWith('[mcp_servers.patch-io]') === true");
                evaluate(view,@"const format=document.querySelector('#config-format'); format.value='json'; format.dispatchEvent(new Event('change')); true");
                until(view,@"JSON.parse(document.querySelector('dialog pre').textContent).mcpServers['patch-io'].command.endsWith('/Contents/Helpers/patch-io')");
                std::cout << "WKWebView: transport, metering, skin editor, persistence, undo and MCP setup passed\n";
            } catch (...) {
                [bridge detach:view];
                throw;
            }
            [bridge detach:view];
        } catch (const std::exception& e) {
            std::cerr<<e.what()<<'\n';
            result = 1;
        }
        std::error_code error;
        patch::fs::remove_all(tmp,error);
        return result;
    }
}
