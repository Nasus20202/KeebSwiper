use std::time::Duration;
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
async fn reddit_listing(
    client: tauri::State<'_, reqwest::Client>,
    subreddit: String,
) -> Result<serde_json::Value, String> {
    if !(2..=21).contains(&subreddit.len())
        || !subreddit
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        return Err("Invalid subreddit name".into());
    }

    client
        .get(format!(
            "https://www.reddit.com/r/{subreddit}/hot.json?limit=12&raw_json=1"
        ))
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|err| err.without_url().to_string())?
        .json()
        .await
        .map_err(|_| "Reddit returned an unreadable listing".into())
}

#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|_| "Invalid URL")?;
    if parsed.scheme() != "https"
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
        || !matches!(
            parsed.host_str(),
            Some(
                "www.reddit.com"
                    | "www.youtube.com"
                    | "www.instagram.com"
                    | "www.tiktok.com"
                    | "modedesigns.com"
                    | "www.keychron.com"
                    | "wooting.io"
                    | "meletrix.com"
                    | "drop.com"
                    | "www.zsa.io"
                    | "happyhackingkb.com"
                    | "www.qwertykeys.com"
                    | "commons.wikimedia.org"
                    | "creativecommons.org"
            )
        )
    {
        return Err("Unsupported source URL".into());
    }
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|_| "Could not open the link".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("KeebSwiper/0.1 (github.com/Nasus20202/KeebSwiper)");
    #[cfg(target_os = "android")]
    let client = {
        let roots = rustls::RootCertStore {
            roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
        };
        let tls = rustls::ClientConfig::builder_with_provider(
            rustls::crypto::aws_lc_rs::default_provider().into(),
        )
        .with_safe_default_protocol_versions()
        .expect("default TLS versions")
        .with_root_certificates(roots)
        .with_no_client_auth();
        client.tls_backend_preconfigured(tls)
    };
    let client = client
        .build()
        .expect("failed to initialize the HTTP client");
    tauri::Builder::default()
        .manage(client)
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![reddit_listing, open_external])
        .run(tauri::generate_context!())
        .expect("error while running KeebSwiper");
}
