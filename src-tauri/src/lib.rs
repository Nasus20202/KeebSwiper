use std::{
    net::{IpAddr, ToSocketAddrs},
    sync::Arc,
    time::Duration,
};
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

struct MirrorClient(reqwest::Client);

fn mirror_hostname(host: &str) -> bool {
    let Some((_, tld)) = host.rsplit_once('.') else {
        return false;
    };
    host.len() <= 253
        && tld.len() >= 2
        && tld.starts_with(|c: char| c.is_ascii_lowercase())
        && host.split('.').all(|label| {
            slug(label, 63)
                && label
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
                && !label.starts_with('-')
                && !label.ends_with('-')
        })
}

fn public_mirror_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            a != 0
                && a < 224
                && !ip.is_private()
                && !ip.is_loopback()
                && !ip.is_link_local()
                && !ip.is_documentation()
                && !matches!(
                    (a, b, c),
                    (100, 64..=127, _) | (192, 0, 0) | (198, 18..=19, _)
                )
        }
        IpAddr::V6(ip) => {
            let [a, b, ..] = ip.segments();
            (0x2000..=0x3fff).contains(&a)
                && !(a == 0x2001 && (b < 0x0200 || b == 0x0db8))
                && a != 0x2002
                && a != 0x3fff
        }
    }
}

#[cfg(test)]
mod mirror_tests {
    use super::*;

    #[test]
    fn mirror_targets_require_public_dns_names_and_addresses() {
        assert!(mirror_hostname("redlib.hbubli.cc"));
        for host in [
            "127.0.0.1",
            "[::1]",
            "localhost",
            "user@mirror.example",
            "mirror.example:444",
            "mirror.example/a",
            "mirror..example",
        ] {
            assert!(!mirror_hostname(host), "{host}");
        }
        for ip in [
            "127.0.0.1",
            "10.0.0.1",
            "100.64.0.1",
            "169.254.169.254",
            "::1",
            "::ffff:127.0.0.1",
            "fd00::1",
            "fe80::1",
            "2002:7f00:1::",
        ] {
            assert!(!public_mirror_ip(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["8.8.8.8", "2606:4700:4700::1111"] {
            assert!(public_mirror_ip(ip.parse().unwrap()), "{ip}");
        }
    }
}

struct PublicMirrorDns;

impl reqwest::dns::Resolve for PublicMirrorDns {
    fn resolve(&self, name: reqwest::dns::Name) -> reqwest::dns::Resolving {
        Box::pin(async move {
            let addrs = tauri::async_runtime::spawn_blocking(move || {
                (name.as_str(), 0).to_socket_addrs().map(|addrs| {
                    addrs
                        .filter(|addr| public_mirror_ip(addr.ip()))
                        .collect::<Vec<_>>()
                })
            })
            .await??;
            if addrs.is_empty() {
                return Err(std::io::Error::other("Mirror has no public address").into());
            }
            Ok(Box::new(addrs.into_iter()) as reqwest::dns::Addrs)
        })
    }
}

#[tauri::command]
async fn reddit_mirror_request(
    client: tauri::State<'_, MirrorClient>,
    host: String,
    mirror_hosts: Vec<String>,
    subreddit: String,
    rss: bool,
) -> Result<serde_json::Value, String> {
    if !mirror_hostname(&host)
        || mirror_hosts.len() > 8
        || !mirror_hosts.contains(&host)
        || !self::subreddit(&subreddit)
    {
        return Err("Unsupported Reddit mirror listing".into());
    }
    let action = if rss { "hot.rss" } else { "hot" };
    let accept = if rss {
        "application/rss+xml, application/atom+xml, application/xml;q=0.8"
    } else {
        "text/html"
    };
    let response = client
        .0
        .get(format!("https://{host}/r/{subreddit}/{action}"))
        .header("Accept", accept)
        .send()
        .await
        .map_err(|_| "Could not connect to the Reddit mirror")?;
    let status = response.status().as_u16();
    let body = source_body(response).await?;
    Ok(serde_json::json!({ "status": status, "body": body }))
}

fn keylabdb_request(url: &reqwest::Url, path: &[&str]) -> bool {
    if url.host_str() != Some("www.keylabdb.com")
        || !matches!(path, ["", "api", "keyboards" | "switches"])
    {
        return false;
    }
    let mut query = url.query_pairs();
    matches!(query.next(), Some((key, value)) if key == "page" && value.parse::<u32>().is_ok_and(|page| page > 0))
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

    let keylab = keylabdb_request(&url, &path);
    let mut request = client.get(url.clone());
    if keylab {
        request = request.header(reqwest::header::ACCEPT, "application/json");
    }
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
    if with_status.unwrap_or(false) && (keylab || keyboardb_page(&url, &path)) {
        let retry_after = response
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|value| value.to_str().ok())
            .map(str::to_owned);
        let body = if response.status().is_success() {
            source_body(response).await?
        } else {
            String::new()
        };
        return Ok(
            serde_json::json!({ "status": status, "body": body, "retryAfter": retry_after }),
        );
    }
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

fn http_client() -> reqwest::ClientBuilder {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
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
    client
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let client = http_client()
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
        .build()
        .expect("failed to initialize the HTTP client");
    let mirror_client = http_client()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .dns_resolver(Arc::new(PublicMirrorDns))
        .build()
        .expect("failed to initialize the Reddit mirror HTTP client");
    tauri::Builder::default()
        .manage(client)
        .manage(MirrorClient(mirror_client))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            source_request,
            youtube_shorts_search,
            reddit_access_token,
            reddit_mirror_request,
            open_external
        ])
        .run(tauri::generate_context!())
        .expect("error while running KeebSwiper");
}
