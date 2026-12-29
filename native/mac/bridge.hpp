#pragma once
#import <WebKit/WebKit.h>
#include "core/service.hpp"

@interface PatchBridge : NSObject <WKNavigationDelegate,WKScriptMessageHandlerWithReply>
- (instancetype)initWithService:(patch::Service*)service;
- (WKWebView*)createView:(NSRect)bounds;
- (void)detach:(WKWebView*)view;
@end
