#include "mac/bridge.hpp"
#include "interface.hpp"

namespace {
NSString* asString(const std::string& text) {
    return [[NSString alloc] initWithBytes:text.data() length:text.size() encoding:NSUTF8StringEncoding];
}
}
@implementation PatchBridge {
    patch::Service* service;
    dispatch_queue_t controlQueue;
}
- (instancetype)initWithService:(patch::Service*)target {
    if ((self = [super init])) {
        service = target;
        controlQueue = dispatch_queue_create("io.patch-io.control",DISPATCH_QUEUE_SERIAL);
    }
    return self;
}
- (WKWebView*)createView:(NSRect)bounds {
    auto* config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    [config.userContentController addScriptMessageHandlerWithReply:self
        contentWorld:WKContentWorld.pageWorld name:@"patch"];
    WKWebView* view = [[WKWebView alloc] initWithFrame:bounds configuration:config];
    view.navigationDelegate = self;
    view.allowsBackForwardNavigationGestures = NO;
    [view loadHTMLString:asString(patch::document()) baseURL:nil];
    return view;
}
- (void)detach:(WKWebView*)view {
    view.navigationDelegate = nil;
    [view.configuration.userContentController removeScriptMessageHandlerForName:@"patch" contentWorld:WKContentWorld.pageWorld];
    if (controlQueue) dispatch_sync(controlQueue,^{});
    service = nullptr;
}
- (void)webView:(WKWebView*)webView decidePolicyForNavigationAction:(WKNavigationAction*)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    BOOL local = action.targetFrame.mainFrame && [action.request.URL.absoluteString isEqualToString:@"about:blank"];
    decisionHandler(local ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView*)webView {
    service->handle({{"op","stop"}});
    [webView loadHTMLString:asString(patch::document()) baseURL:nil];
}
- (void)userContentController:(WKUserContentController*)controller
      didReceiveScriptMessage:(WKScriptMessage*)message
                 replyHandler:(void (^)(id,NSString*))reply {
    if (!message.frameInfo.mainFrame || ![message.body isKindOfClass:NSString.class] || !service) {
        reply(nil,@"Invalid bridge request");
        return;
    }
    NSString* payload = (NSString*)message.body;
    dispatch_async(controlQueue,^{
        @autoreleasepool {
            NSString* result;
            try {
                auto request = patch::parseJson(payload.UTF8String);
                patch::Json response;
                if (request.at("op") == "integration") {
                    NSString* path = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"Contents/Helpers/patch-io"];
                    response = {{"ok",true},{"data",{{"cli",path.UTF8String}}}};
                } else response = self->service->handle(request);
                result = asString(response.dump(-1,' ',false,patch::Json::error_handler_t::replace));
            } catch (const std::exception& e) { result = asString(patch::errorResponse(e.what()).dump()); }
            dispatch_async(dispatch_get_main_queue(),^{ reply(result,nil); });
        }
    });
}
@end
