fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/desktop.m");
        println!("cargo:rerun-if-changed=src/book.m");
        cc::Build::new()
            .file("src/desktop.m")
            .file("src/book.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("desktop");
        for framework in [
            "LocalAuthentication",
            "UserNotifications",
            "Carbon",
            "AppKit",
            "WebKit",
            "PDFKit",
        ] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
    tauri_build::build()
}
