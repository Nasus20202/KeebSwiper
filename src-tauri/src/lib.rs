use std::time::Duration;
use tauri_plugin_opener::OpenerExt;

// Public WEB client context for anonymous YouTube search.
const YOUTUBE_WEB_CLIENT: (&str, &str) = ("WEB", "2.20261215.00.00");

#[tauri::command]
async fn youtube_shorts_search(
    client: tauri::State<'_, reqwest::Client>,
    query: String,
    continuation: Option<String>,
) -> Result<String, String> {
    let mut body = serde_json::json!({
        "context": { "client": { "clientName": YOUTUBE_WEB_CLIENT.0, "clientVersion": YOUTUBE_WEB_CLIENT.1, "hl": "en" } }
    });
    match continuation {
        Some(token)
            if !token.is_empty()
                && token.len() <= 8192
                && token
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_=+/%".contains(&b)) =>
        {
            body["continuation"] = token.into();
        }
        None if !query.trim().is_empty() && query.chars().count() <= 256 => {
            body["query"] = query.into();
            body["params"] = "EgQQCRAM".into();
        }
        _ => return Err("Invalid YouTube Shorts search".into()),
    }
    let response = client
        .post("https://www.youtube.com/youtubei/v1/search")
        .json(&body)
        .send()
        .await
        .map_err(|_| "Could not connect to YouTube search")?;
    source_body(response).await
}

#[tauri::command]
async fn reddit_access_token(
    client: tauri::State<'_, reqwest::Client>,
    client_id: String,
    device_id: String,
) -> Result<serde_json::Value, String> {
    if !slug(&client_id, 64) {
        return Err("Invalid Reddit client ID".into());
    }
    if !(20..=50).contains(&device_id.len()) || !slug(&device_id, 50) {
        return Err("Invalid Reddit device ID".into());
    }
    let response = client
        .post("https://www.reddit.com/api/v1/access_token")
        .basic_auth(client_id, Some(""))
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(format!("grant_type=https%3A%2F%2Foauth.reddit.com%2Fgrants%2Finstalled_client&device_id={device_id}&scope=read"))
        .send()
        .await
        .map_err(|_| "Could not connect to Reddit OAuth")?;
    let body = source_body(response).await?;
    let data: serde_json::Value =
        serde_json::from_str(&body).map_err(|_| "Invalid Reddit OAuth response")?;
    if data["access_token"].as_str().is_none() {
        return Err("Reddit did not issue an access token".into());
    }
    Ok(data)
}

fn slug(value: &str, max: usize) -> bool {
    !value.is_empty()
        && value.len() <= max
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b))
}

fn keyboardb_page(url: &reqwest::Url, path: &[&str]) -> bool {
    url.host_str() == Some("keyboardb.com")
        && url.query().is_none()
        && (path == ["", "keyboards"]
            || matches!(path, ["", "keyboards", name] if slug(name, 100) && name.split('-').all(|part| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit()))))
}

fn source_url(url: &reqwest::Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url.fragment().is_none()
}

fn subreddit(name: &str) -> bool {
    (2..=21).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

fn public_reddit(url: &reqwest::Url) -> bool {
    if !source_url(url) || !matches!(url.host_str(), Some("www.reddit.com" | "old.reddit.com")) {
        return false;
    }
    let path: Vec<_> = url.path().split('/').collect();
    matches!(path.as_slice(), ["", "r", name, "hot.json" | "search.json" | ".rss"] if subreddit(name))
        || matches!(path.as_slice(), ["", "r", name, "hot" | "search", ".rss"] if subreddit(name))
}

fn keylabdb_request(url: &reqwest::Url, path: &[&str]) -> bool {
    if url.host_str() != Some("www.keylabdb.com")
        || !matches!(path, ["", "api", "keyboards" | "switches"])
    {
        return false;
    }
    let mut query = url.query_pairs();
    matches!(query.next(), Some((key, value)) if key == "page" && value.parse::<u16>().is_ok_and(|page| (1..=500).contains(&page)))
        && matches!(query.next(), Some((key, value)) if key == "limit" && value == "20")
        && matches!(query.next(), Some((key, value)) if key == "sortBy" && value == "created_at")
        && matches!(query.next(), Some((key, value)) if key == "sortOrder" && value == "desc")
        && query.next().is_none()
}

#[tauri::command]
async fn source_request(
    client: tauri::State<'_, reqwest::Client>,
    url: String,
    bearer: Option<String>,
    with_status: Option<bool>,
) -> Result<serde_json::Value, String> {
    let url = reqwest::Url::parse(&url).map_err(|_| "Invalid source URL")?;
    if !source_url(&url) {
        return Err("Unsupported source URL".into());
    }

    let path: Vec<_> = url.path().split('/').collect();
    match (url.host_str(), path.as_slice(), bearer.is_some()) {
        (_, _, false) if public_reddit(&url) => {}
        (Some("oauth.reddit.com"), ["", "r", name, "hot" | "search"], true) if subreddit(name) => {}
        (Some("www.youtube.com"), ["", "results"], false)
        | (Some("www.youtube.com"), ["", "feeds", "videos.xml"], false)
        | (Some("www.googleapis.com"), ["", "youtube", "v3", "search"], false) => {}
        (Some("www.youtube.com"), ["", handle, "shorts"], false)
            if handle.strip_prefix('@').is_some_and(|name| slug(name, 64)) => {}
        (Some("www.youtube.com"), ["", "channel", id, "shorts"], false) if slug(id, 64) => {}
        (_, _, false) if keyboardb_page(&url, &path) => {}
        (_, _, false) if keylabdb_request(&url, &path) => {}
        _ => return Err("Unsupported source URL".into()),
    }

    let mut request = client.get(url.clone());
    if public_reddit(&url) || url.host_str() == Some("oauth.reddit.com") {
        let accept = if url.path().ends_with("/.rss") {
            "application/atom+xml, application/rss+xml;q=0.9, application/xml;q=0.8"
        } else {
            "application/json"
        };
        request = request
            .header("Accept", accept)
            .header("Accept-Language", "en");
    }
    if let Some(token) = bearer {
        request = request.bearer_auth(token);
    }
    let response = request
        .send()
        .await
        .map_err(|_| "Could not connect to the source")?;
    let status = response.status().as_u16();
    let body = source_body(response).await?;
    if with_status.unwrap_or(false) {
        Ok(serde_json::json!({ "status": status, "body": body }))
    } else {
        Ok(serde_json::Value::String(body))
    }
}

async fn source_body(mut response: reqwest::Response) -> Result<String, String> {
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status().as_u16()));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Could not read source response")?
    {
        if body.len() + chunk.len() > 6_000_000 {
            return Err("Source response exceeded size limit".into());
        }
        body.extend_from_slice(&chunk);
    }
    String::from_utf8(body).map_err(|_| "Source returned invalid text".into())
}

#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|_| "Invalid URL")?;
    if parsed.scheme() != "https"
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
        || (!matches!(
            parsed.host_str(),
            Some("www.reddit.com" | "www.youtube.com")
        ) && !keyboardb_page(&parsed, &parsed.path().split('/').collect::<Vec<_>>())
            && !(parsed.host_str() == Some("www.keylabdb.com")
                && matches!(parsed.path(), "/en/keyboards" | "/en/switches")
                && parsed.query().is_none()))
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
        .cookie_store(true)
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() <= 2
                && attempt.previous().iter().all(public_reddit)
                && public_reddit(attempt.url())
            {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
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
        .invoke_handler(tauri::generate_handler![
            source_request,
            youtube_shorts_search,
            reddit_access_token,
            open_external
        ])
        .run(tauri::generate_context!())
        .expect("error while running KeebSwiper");
}
