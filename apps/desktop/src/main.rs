#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;

use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::platform::windows::{EventLoopBuilderExtWindows, WindowBuilderExtWindows};
use tao::window::{Icon, Theme as TaoTheme, WindowBuilder};
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    IDYES, MB_ICONWARNING, MB_OK, MB_YESNO, MessageBoxW, SW_SHOWNORMAL,
};
use wry::{
    NewWindowResponse, PageLoadEvent, PermissionKind, PermissionResponse, Theme as WryTheme,
    WebContext, WebViewBuilder, WebViewBuilderExtWindows, webview_version,
};

const PORTAL_URL: &str = "https://amphoreus-site.vercel.app/";
const WEBVIEW2_DOWNLOAD_URL: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
const APP_ICON_PNG: &[u8] = include_bytes!("../icons/icon.png");

const OFFLINE_FALLBACK_HTML: &str = r#"<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Koneksi Terputus - Amphoreus Universe</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    background: #0d1017;
    color: #f3f5fa;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px;
  }
  .card {
    max-width: 420px;
    text-align: center;
    background: #141923;
    border: 1px solid #262f40;
    border-radius: 16px;
    padding: 32px 28px;
  }
  h1 {
    font-family: Georgia, serif;
    font-size: 22px;
    margin-bottom: 10px;
  }
  p {
    color: #9aa6b8;
    font-size: 14px;
    line-height: 1.55;
    margin-bottom: 22px;
  }
  a.btn {
    display: inline-block;
    background: #e49f6e;
    color: #0d1017;
    font-weight: 700;
    font-size: 14px;
    text-decoration: none;
    padding: 10px 24px;
    border-radius: 999px;
  }
</style>
</head>
<body>
  <div class="card">
    <h1>Koneksi Terputus</h1>
    <p>Tidak dapat menjangkau server Amphoreus Universe. Pastikan perangkat terhubung ke internet lalu muat ulang.</p>
    <a class="btn" href="https://amphoreus-site.vercel.app/">Muat Ulang Portal</a>
  </div>
</body>
</html>"#;

#[derive(Debug)]
enum UserEvent {
    LoadOfflinePage,
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn open_external_url(url: &str) {
    let op = to_wide_null("open");
    let target = to_wide_null(url);
    unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            op.as_ptr(),
            target.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        );
    }
}

fn show_webview2_missing_prompt() {
    let title = to_wide_null("Amphoreus Universe");
    let message = to_wide_null(
        "Microsoft Edge WebView2 Runtime belum ditemukan di perangkat ini.\n\n\
         Amphoreus Universe memerlukan Microsoft Edge WebView2 Runtime untuk berjalan.\n\n\
         Buka halaman resmi Microsoft untuk mengunduh WebView2 Runtime sekarang?",
    );
    let choice = unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            message.as_ptr(),
            title.as_ptr(),
            MB_YESNO | MB_ICONWARNING,
        )
    };
    if choice == IDYES {
        open_external_url(WEBVIEW2_DOWNLOAD_URL);
    }
}

fn show_fatal_error(detail: &str) {
    let title = to_wide_null("Amphoreus Universe - Gagal Memulai");
    let message = to_wide_null(&format!(
        "Tidak dapat menjalankan Amphoreus Universe:\n\n{detail}"
    ));
    unsafe {
        MessageBoxW(std::ptr::null_mut(), message.as_ptr(), title.as_ptr(), MB_OK | MB_ICONWARNING);
    }
}

fn load_app_icon() -> Option<Icon> {
    let decoded = image::load_from_memory(APP_ICON_PNG).ok()?.into_rgba8();
    let (width, height) = decoded.dimensions();
    Icon::from_rgba(decoded.into_raw(), width, height).ok()
}

fn resolve_data_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("AmphoreusUniverse").join("WebView2");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn extract_host(url: &str) -> Option<String> {
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))?;
    let authority = rest.split(['/', '?', '#']).next()?;
    let host = authority.split(':').next()?.trim();
    if host.is_empty() {
        None
    } else {
        Some(host.to_ascii_lowercase())
    }
}

fn extract_path(url: &str) -> &str {
    let after_scheme = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
        .unwrap_or(url);
    match after_scheme.find('/') {
        Some(idx) => &after_scheme[idx..],
        None => "/",
    }
}

fn is_internal_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    if lower == "about:blank"
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("chrome-error:")
    {
        return true;
    }

    let Some(host) = extract_host(&lower) else {
        return false;
    };

    if host == "discord.gg" || host.ends_with(".discord.gg") {
        return false;
    }
    if host == "discord.com" && extract_path(&lower).starts_with("/invite/") {
        return false;
    }

    const ALLOWED_SUFFIXES: &[&str] = &[
        "amphoreus-site.vercel.app",
        "discord.com",
        "discordapp.com",
        "accounts.google.com",
        "gstatic.com",
        "appleid.apple.com",
        "challenges.cloudflare.com",
        "hcaptcha.com",
    ];

    ALLOWED_SUFFIXES
        .iter()
        .any(|suffix| host == *suffix || host.ends_with(&format!(".{suffix}")))
}

fn main() {
    if webview_version().is_err() {
        show_webview2_missing_prompt();
        return;
    }

    let mut event_loop_builder = EventLoopBuilder::<UserEvent>::with_user_event();
    event_loop_builder.with_theme(Some(TaoTheme::Dark));
    let event_loop = event_loop_builder.build();
    let proxy = event_loop.create_proxy();

    let app_icon = load_app_icon();
    let window = WindowBuilder::new()
        .with_title("Amphoreus Universe")
        .with_inner_size(LogicalSize::new(1280.0, 820.0))
        .with_min_inner_size(LogicalSize::new(420.0, 560.0))
        .with_theme(Some(TaoTheme::Dark))
        .with_window_icon(app_icon.clone())
        .with_taskbar_icon(app_icon)
        .build(&event_loop);

    let window = match window {
        Ok(w) => w,
        Err(err) => {
            show_fatal_error(&err.to_string());
            return;
        }
    };

    let mut web_context = WebContext::new(Some(resolve_data_dir()));
    let nav_proxy = proxy.clone();

    let webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_url(PORTAL_URL)
        .with_theme(WryTheme::Dark)
        .with_background_color((13, 16, 23, 255))
        .with_autoplay(true)
        .with_clipboard(true)
        .with_back_forward_navigation_gestures(true)
        .with_devtools(cfg!(debug_assertions))
        .with_permission_handler(|kind| match kind {
            PermissionKind::ClipboardRead
            | PermissionKind::Notifications
            | PermissionKind::LocalFonts => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .with_navigation_handler(|url| {
            if is_internal_url(&url) {
                true
            } else {
                open_external_url(&url);
                false
            }
        })
        .with_new_window_req_handler(|url, _features| {
            if is_internal_url(&url) {
                NewWindowResponse::Allow
            } else {
                open_external_url(&url);
                NewWindowResponse::Deny
            }
        })
        .with_on_page_load_handler(move |event, url| {
            if matches!(event, PageLoadEvent::Finished) && url.starts_with("chrome-error://") {
                let _ = nav_proxy.send_event(UserEvent::LoadOfflinePage);
            }
        })
        .build(&window);

    let webview = match webview {
        Ok(wv) => wv,
        Err(err) => {
            if webview_version().is_err() {
                show_webview2_missing_prompt();
            } else {
                show_fatal_error(&err.to_string());
            }
            return;
        }
    };

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::LoadOfflinePage) => {
                let _ = webview.load_html(OFFLINE_FALLBACK_HTML);
            }
            _ => {}
        }
    });
}
