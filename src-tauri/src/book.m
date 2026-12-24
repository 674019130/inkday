#import <AppKit/AppKit.h>
#import <PDFKit/PDFKit.h>
#import <WebKit/WebKit.h>

// Pages laid out by ui/paper/press.ts, bound into one PDF. The html carries its own styles and pictures and has
// every page one under another, each `width` by `height`.
@interface InkdayPress : NSObject <WKNavigationDelegate>
@property(nonatomic, strong) WKWebView *web;
@property(nonatomic, strong) PDFDocument *book;
@property(nonatomic) NSInteger pages;
@property(nonatomic) CGFloat width, height;
@property(nonatomic, strong) NSArray<NSDictionary *> *outline, *links;
@property(nonatomic, copy) NSString *title;
@property(nonatomic, copy) void (^done)(PDFDocument *book, NSString *error);
@end

@implementation InkdayPress
- (void)finish:(NSString *)error {
    if (!self.done) return;
    void (^done)(PDFDocument *, NSString *)=self.done;
    self.done=nil;
    self.web.navigationDelegate=nil;
    done(error ? nil : self.book, error);
    self.web=nil;
}
- (void)webView:(WKWebView *)web didFinishNavigation:(WKNavigation *)navigation {
    (void)navigation;
    // Pictures decode and local faces load after the document is in; a page printed before that has holes in it.
    NSString *ready=@"await Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode().catch(() => {}))]);"
        "await Promise.allSettled([...document.fonts].map(f => f.load())); return document.documentElement.scrollHeight;";
    [web callAsyncJavaScript:ready arguments:nil inFrame:nil inContentWorld:WKContentWorld.defaultClientWorld completionHandler:^(id result, NSError *error) {
        (void)result;
        if (error) [self finish:error.localizedDescription]; else [self lay:0];
    }];
}
- (void)webView:(WKWebView *)web didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    (void)web; (void)navigation;
    [self finish:error.localizedDescription];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)web {
    (void)web;
    [self finish:@"The page could not be drawn"];
}
// Every page is drawn by going through the whole document, so a thick booklet is put down a few sheets at a time.
static const NSInteger SHEETS=24;
- (void)lay:(NSInteger)from {
    NSString *only=@"[...document.body.children].forEach((p, i) => { p.style.display = i >= from && i < until ? '' : 'none'; });";
    [self.web callAsyncJavaScript:only arguments:@{@"from": @(from), @"until": @(from+SHEETS)} inFrame:nil inContentWorld:WKContentWorld.defaultClientWorld completionHandler:^(id result, NSError *error) {
        (void)result;
        if (error) [self finish:error.localizedDescription]; else [self print:from];
    }];
}
- (void)print:(NSInteger)n {
    WKPDFConfiguration *config=[WKPDFConfiguration new];
    config.rect=CGRectMake(0, n%SHEETS*self.height, self.width, self.height);
    [self.web createPDFWithConfiguration:config completionHandler:^(NSData *data, NSError *error) {
        PDFPage *page=data ? [[[PDFDocument alloc] initWithData:data] pageAtIndex:0] : nil;
        if (!page) { [self finish:error.localizedDescription ?: @"A page could not be drawn"]; return; }
        [self.book insertPage:page atIndex:self.book.pageCount];
        if (n+1==self.pages) { [self bind]; [self finish:nil]; }
        else if ((n+1)%SHEETS) [self print:n+1];
        else [self lay:n+1];
    }];
}
- (PDFDestination *)to:(NSNumber *)page {
    PDFPage *at=[self.book pageAtIndex:MIN(page.unsignedIntegerValue, self.book.pageCount-1)];
    return [[PDFDestination alloc] initWithPage:at atPoint:NSMakePoint(0, self.height)];
}
- (void)bind {
    if (self.outline.count) {
        PDFOutline *root=[PDFOutline new], *part=nil;
        for (NSDictionary *item in self.outline) {
            PDFOutline *line=[PDFOutline new];
            line.label=item[@"label"];
            line.destination=[self to:item[@"page"]];
            bool inner=[item[@"deep"] boolValue] && part;
            [(inner ? part : root) insertChild:line atIndex:(inner ? part : root).numberOfChildren];
            if (!inner) { line.isOpen=YES; part=line; }
        }
        self.book.outlineRoot=root;
    }
    for (NSDictionary *link in self.links) {
        PDFPage *page=[self.book pageAtIndex:[link[@"page"] unsignedIntegerValue]];
        CGFloat x=[link[@"x"] doubleValue], y=[link[@"y"] doubleValue], w=[link[@"w"] doubleValue], h=[link[@"h"] doubleValue];
        PDFAnnotation *spot=[[PDFAnnotation alloc] initWithBounds:NSMakeRect(x, self.height-y-h, w, h) forType:PDFAnnotationSubtypeLink withProperties:nil];
        spot.border=nil;
        spot.action=[[PDFActionGoTo alloc] initWithDestination:[self to:link[@"to"]]];
        [page addAnnotation:spot];
    }
    self.book.documentAttributes=@{PDFDocumentTitleAttribute: self.title ?: @"Inkday", PDFDocumentCreatorAttribute: @"Inkday"};
}
@end

static char *copied(NSString *s) { return strdup(s.UTF8String ?: "unknown"); }

// Called on a blocking worker. `spec` is JSON: {title, pages, width, height, outline: [{label, page, deep}],
// links: [{page, x, y, w, h, to}]}. Fills in `bytes` and answers with NULL, or answers with what went wrong; the caller
// frees whichever it gets.
char *ink_book(const char *html, const char *spec, unsigned char **bytes, unsigned long *len) {
    @autoreleasepool {
        NSString *page=@(html);
        NSDictionary *plan=[NSJSONSerialization JSONObjectWithData:[@(spec) dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
        if (![plan isKindOfClass:NSDictionary.class] || [plan[@"pages"] integerValue]<1) return copied(@"Nothing to print");
        dispatch_semaphore_t finished=dispatch_semaphore_create(0);
        __block NSString *problem=nil;
        __block PDFDocument *bound=nil;
        __block InkdayPress *press=nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            press=[InkdayPress new];
            press.title=plan[@"title"];
            press.pages=[plan[@"pages"] integerValue];
            press.width=[plan[@"width"] doubleValue];
            press.height=[plan[@"height"] doubleValue];
            press.outline=plan[@"outline"];
            press.links=plan[@"links"];
            press.book=[PDFDocument new];
            press.done=^(PDFDocument *book, NSString *error) {
                problem=error;
                bound=book;
                dispatch_semaphore_signal(finished);
            };
            WKWebViewConfiguration *config=[WKWebViewConfiguration new];
            config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
            // The journal's own words are data here: nothing in them may run.
            config.defaultWebpagePreferences.allowsContentJavaScript=NO;
            press.web=[[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, press.width, press.height) configuration:config];
            press.web.appearance=[NSAppearance appearanceNamed:NSAppearanceNameAqua];
            press.web.navigationDelegate=press;
            [press.web loadHTMLString:page baseURL:nil];
        });
        bool late=dispatch_semaphore_wait(finished, dispatch_time(DISPATCH_TIME_NOW, 180*NSEC_PER_SEC))!=0;
        dispatch_async(dispatch_get_main_queue(), ^{ press.done=nil; press=nil; });
        if (late) return copied(@"Printing took too long");
        NSData *made=nil;
        // Pictures go in as they came; without this each one is unpacked and the file grows tenfold.
        if (@available(macOS 13.4, *)) made=[bound dataRepresentationWithOptions:@{PDFDocumentSaveImagesAsJPEGOption: @YES}];
        else made=[bound dataRepresentation];
        if (problem || !made.length) return copied(problem ?: @"The booklet could not be made");
        *bytes=malloc(made.length);
        *len=made.length;
        memcpy(*bytes, made.bytes, made.length);
        return NULL;
    }
}
