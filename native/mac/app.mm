#include "core/service.hpp"
#include "control/ipc.hpp"
#include "mac/bridge.hpp"
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>

namespace {
NSString* asString(const std::string& text) {
    return [[NSString alloc] initWithBytes:text.data() length:text.size() encoding:NSUTF8StringEncoding];
}
void menuBar() {
    NSMenu* menu = [NSMenu new];
    auto submenu = ^NSMenu*(NSString* name) {
        auto* child = [[NSMenu alloc] initWithTitle:name];
        auto* item = [menu addItemWithTitle:name action:nil keyEquivalent:@""];
        item.submenu = child;
        return child;
    };
    auto app = submenu(@"Patch-I/O");
    [app addItemWithTitle:@"Patch-I/O について" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
    [app addItem:[NSMenuItem separatorItem]];
    [app addItemWithTitle:@"Patch-I/O を隠す" action:@selector(hide:) keyEquivalent:@"h"];
    [app addItemWithTitle:@"Patch-I/O を終了" action:@selector(terminate:) keyEquivalent:@"q"];
    auto edit = submenu(@"編集");
    [edit addItemWithTitle:@"取り消す" action:@selector(undo:) keyEquivalent:@"z"];
    [edit addItemWithTitle:@"やり直す" action:@selector(redo:) keyEquivalent:@"Z"];
    [edit addItem:[NSMenuItem separatorItem]];
    [edit addItemWithTitle:@"カット" action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:@"コピー" action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:@"ペースト" action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:@"すべてを選択" action:@selector(selectAll:) keyEquivalent:@"a"];
    auto window = submenu(@"ウィンドウ");
    [window addItemWithTitle:@"閉じる" action:@selector(performClose:) keyEquivalent:@"w"];
    [window addItemWithTitle:@"しまう" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    NSApp.windowsMenu = window;
    NSApp.mainMenu = menu;
}
}

@interface PatchDelegate : NSObject <NSApplicationDelegate> {
    std::unique_ptr<patch::Store> store;
    std::unique_ptr<patch::Service> service;
    std::unique_ptr<patch::IpcServer> server;
    PatchBridge* bridge;
    NSWindow* window;
    WKWebView* view;
}
@end

@implementation PatchDelegate
- (void)applicationDidFinishLaunching:(NSNotification*)notification {
    try {
        store = std::make_unique<patch::Store>();
        patch::require(store->waitForOwnership(),"別の Patch-I/O または patch-io serve が起動中です。終了後に開いてください。");
        service = std::make_unique<patch::Service>(*store,true);
        server = std::make_unique<patch::IpcServer>(store->root(),*service);
    } catch (const std::exception& e) {
        auto* alert = [NSAlert new];
        alert.messageText = @"Patch-I/O を開始できません";
        alert.informativeText = asString(e.what());
        [alert runModal];
        [NSApp terminate:nil];
        return;
    }
    menuBar();
    auto screen = NSScreen.mainScreen.visibleFrame;
    NSRect bounds = NSMakeRect(0,0,MIN(screen.size.width-48,1340),MIN(screen.size.height-72,810));
    bridge = [[PatchBridge alloc] initWithService:service.get()];
    view = [bridge createView:bounds];
    window = [[NSWindow alloc] initWithContentRect:bounds
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    window.title = @"Patch-I/O";
    window.contentMinSize = NSMakeSize(840,535);
    window.releasedWhenClosed = NO;
    window.contentView = view;
    [window center];
    [window setFrameAutosaveName:@"PatchIO.workspace"];
    [window makeKeyAndOrderFront:nil];
    [NSApp activate];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication*)application { return YES; }
- (void)applicationWillTerminate:(NSNotification*)notification {
    [bridge detach:view];
    server.reset();
    service.reset();
    store.reset();
}
@end

int main() {
    @autoreleasepool {
        NSApplication* app = NSApplication.sharedApplication;
        __attribute__((objc_precise_lifetime)) PatchDelegate* delegate = [PatchDelegate new];
        app.delegate = delegate;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app run];
        (void)delegate;
    }
    return 0;
}
