fn main() {
    if std::env::var_os("CARGO_CFG_WINDOWS").is_some() {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("icons/app.ico");
        res.set("ProductName", "Amphoreus Universe");
        res.set("FileDescription", "Amphoreus Universe Community Portal");
        res.set("CompanyName", "Amphoreus Universe");
        res.set("LegalCopyright", "Amphoreus Universe");
        if let Err(err) = res.compile() {
            panic!("Failed to compile Windows resources: {err}");
        }
    }
}
