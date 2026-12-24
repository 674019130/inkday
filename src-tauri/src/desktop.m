#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>
#import <LocalAuthentication/LocalAuthentication.h>
#import <UserNotifications/UserNotifications.h>

static EventHotKeyRef hotKey;
static void (*capture)(bool);
static OSStatus quick(EventHandlerCallRef handler, EventRef event, void *data) {
    (void)handler; (void)data;
    EventHotKeyID key;
    if (GetEventParameter(event,kEventParamDirectObject,typeEventHotKeyID,NULL,sizeof(key),NULL,&key)!=noErr || key.signature!='InkD') return eventNotHandledErr;
    capture(!NSApp.active);
    return noErr;
}
// Called on the main thread.
int ink_shortcut(bool enabled, void (*callback)(bool)) {
    if (!enabled) {
        if (hotKey) UnregisterEventHotKey(hotKey);
        hotKey=NULL;
        return 0;
    }
    if (hotKey) return 0;
    if (!capture) {
        EventTypeSpec type={kEventClassKeyboard,kEventHotKeyPressed};
        OSStatus result=InstallApplicationEventHandler(quick,1,&type,NULL,NULL);
        if (result) return result;
        capture=callback;
    }
    return RegisterEventHotKey(kVK_ANSI_I,cmdKey|optionKey,(EventHotKeyID){'InkD',1},GetApplicationEventTarget(),0,&hotKey);
}
// Called on the main thread. macOS drops it when there is no such trackpad or haptic feedback is turned off.
void ink_tap(bool strong) {
    id<NSHapticFeedbackPerformer> performer=NSHapticFeedbackManager.defaultPerformer;
    [performer performFeedbackPattern:NSHapticFeedbackPatternLevelChange performanceTime:NSHapticFeedbackPerformanceTimeNow];
    if (!strong) return;
    for (int i=1; i<=2; i++) dispatch_after(dispatch_time(DISPATCH_TIME_NOW,i*110*NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        [performer performFeedbackPattern:NSHapticFeedbackPatternLevelChange performanceTime:NSHapticFeedbackPerformanceTimeNow];
    });
}
void ink_hide(void) {
    dispatch_async(dispatch_get_main_queue(), ^{ [NSApp hide:nil]; });
}
static bool paste(NSArray<NSPasteboardType> *types, bool (^fill)(NSPasteboard *board)) {
    __block bool ok=false;
    void (^work)(void)=^{
        NSPasteboard *board=NSPasteboard.generalPasteboard;
        [board clearContents];
        [board declareTypes:types owner:nil];
        ok=fill(board);
    };
    if (NSThread.isMainThread) work(); else dispatch_sync(dispatch_get_main_queue(), work);
    return ok;
}
// Editors take the HTML, chat boxes that only know plain text take the other one.
bool ink_copy_rich(const char *html, const char *text) {
    @autoreleasepool {
        NSString *rich=@(html), *plain=@(text);
        return paste(@[NSPasteboardTypeHTML,NSPasteboardTypeString], ^bool(NSPasteboard *board) {
            return [board setString:rich forType:NSPasteboardTypeHTML] && [board setString:plain forType:NSPasteboardTypeString];
        });
    }
}
// PNG and TIFF both: some chat apps still only accept a pasted TIFF.
bool ink_copy_png(const unsigned char *bytes, unsigned long len) {
    @autoreleasepool {
        NSData *png=[NSData dataWithBytes:bytes length:len];
        NSData *tiff=[NSBitmapImageRep imageRepWithData:png].TIFFRepresentation;
        if (!tiff) return false;
        return paste(@[NSPasteboardTypePNG,NSPasteboardTypeTIFF], ^bool(NSPasteboard *board) {
            return [board setData:png forType:NSPasteboardTypePNG] && [board setData:tiff forType:NSPasteboardTypeTIFF];
        });
    }
}
// Only called on a blocking worker. The OS owns credentials and fallback UI.
bool ink_unlock(void) {
    @autoreleasepool {
        LAContext *ctx=[LAContext new];
        dispatch_semaphore_t done=dispatch_semaphore_create(0);
        __block BOOL ok=NO;
        [ctx evaluatePolicy:LAPolicyDeviceOwnerAuthentication localizedReason:@"Unlock Inkday" reply:^(BOOL success,NSError *error){
            (void)error; ok=success;
            dispatch_semaphore_signal(done);
        }];
        dispatch_semaphore_wait(done,DISPATCH_TIME_FOREVER);
        return ok;
    }
}
@interface InkdayAlerts : NSObject <UNUserNotificationCenterDelegate>
@end
@implementation InkdayAlerts
- (void)userNotificationCenter:(UNUserNotificationCenter *)center willPresentNotification:(UNNotification *)notification withCompletionHandler:(void (^)(UNNotificationPresentationOptions))handler {
    (void)center; (void)notification;
    handler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionSound);
}
@end
int ink_alerts(const char *json) {
    @autoreleasepool {
        if (![NSBundle mainBundle].bundleIdentifier) return 1;
        NSArray *times=[NSJSONSerialization JSONObjectWithData:[@(json) dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
        UNUserNotificationCenter *center=UNUserNotificationCenter.currentNotificationCenter;
        static InkdayAlerts *delegate;
        static dispatch_once_t once;
        dispatch_once(&once, ^{ delegate=[InkdayAlerts new]; center.delegate=delegate; });
        if (!times.count) { [center removeAllPendingNotificationRequests]; return 0; }
        dispatch_semaphore_t finished=dispatch_semaphore_create(0);
        __block BOOL allowed=NO;
        [center requestAuthorizationWithOptions:UNAuthorizationOptionAlert|UNAuthorizationOptionSound completionHandler:^(BOOL granted,NSError *err){
            (void)err; allowed=granted;
            dispatch_semaphore_signal(finished);
        }];
        dispatch_semaphore_wait(finished,DISPATCH_TIME_FOREVER);
        if (!allowed) return 2;
        [center removeAllPendingNotificationRequests];
        for (NSNumber *timestamp in times) {
            NSTimeInterval secs=timestamp.doubleValue-NSDate.date.timeIntervalSince1970;
            if (secs<=0) continue;
            UNMutableNotificationContent *content=[UNMutableNotificationContent new];
            content.title=@"Inkday";
            content.body=[NSLocale.preferredLanguages.firstObject hasPrefix:@"zh"] ? @"有待办事项到时间了" : @"A task is due";
            content.sound=UNNotificationSound.defaultSound;
            UNNotificationRequest *request=[UNNotificationRequest requestWithIdentifier:timestamp.stringValue content:content trigger:[UNTimeIntervalNotificationTrigger triggerWithTimeInterval:MAX(1,secs) repeats:NO]];
            __block BOOL saved=NO;
            [center addNotificationRequest:request withCompletionHandler:^(NSError *error){
                saved=error==nil;
                dispatch_semaphore_signal(finished);
            }];
            dispatch_semaphore_wait(finished,DISPATCH_TIME_FOREVER);
            if (!saved) return 3;
        }
        return 0;
    }
}
