use std::sync::OnceLock;
use std::time::Duration;

static SHARED_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static SHARED_STREAMING_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn build_base_client(total_timeout: Option<Duration>) -> reqwest::Client {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .pool_idle_timeout(Duration::from_secs(90))
        .pool_max_idle_per_host(8)
        .tcp_keepalive(Duration::from_secs(60));
    if let Some(timeout) = total_timeout {
        builder = builder.timeout(timeout);
    }
    builder.build().expect("shared reqwest client should build")
}

pub fn shared_client() -> &'static reqwest::Client {
    SHARED_CLIENT.get_or_init(|| build_base_client(Some(Duration::from_secs(30))))
}

/// Shared pooled client without a total request timeout, safe for long-lived SSE streams.
pub fn shared_streaming_client() -> &'static reqwest::Client {
    SHARED_STREAMING_CLIENT.get_or_init(|| build_base_client(None))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{extract::ConnectInfo, routing::get, Router};
    use std::net::SocketAddr;
    use tokio::net::TcpListener;

    #[test]
    fn shared_client_returns_singleton_instance() {
        assert!(std::ptr::eq(shared_client(), shared_client()));
        assert!(std::ptr::eq(
            shared_streaming_client(),
            shared_streaming_client()
        ));
        assert!(!std::ptr::eq(shared_client(), shared_streaming_client()));
    }

    async fn request_peer(client: &reqwest::Client, url: &str) -> SocketAddr {
        let response = client.get(url).send().await.expect("get loopback peer");
        assert_eq!(response.status(), reqwest::StatusCode::OK);
        // Drain the full HTTP/1.1 body so the connection can return to the pool.
        response
            .text()
            .await
            .expect("read loopback response")
            .parse()
            .expect("loopback peer address")
    }

    #[tokio::test]
    async fn shared_clients_reuse_their_http_connections() {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind loopback");
        let url = format!("http://{}/", listener.local_addr().expect("local addr"));
        let app = Router::new().route(
            "/",
            get(|ConnectInfo(peer): ConnectInfo<SocketAddr>| async move { peer.to_string() }),
        );
        let server = tokio::spawn(async move {
            axum::serve(
                listener,
                app.into_make_service_with_connect_info::<SocketAddr>(),
            )
            .await
            .expect("serve loopback");
        });

        let result = tokio::time::timeout(Duration::from_secs(15), async {
            for (name, client) in [
                ("standard", shared_client()),
                ("streaming", shared_streaming_client()),
            ] {
                let first_peer = request_peer(client, &url).await;
                for _ in 0..3 {
                    assert_eq!(
                        request_peer(client, &url).await,
                        first_peer,
                        "{name} client opened a new TCP connection instead of reusing its pool"
                    );
                }
            }
        })
        .await;
        server.abort();
        result.expect("loopback requests did not finish");
    }
}
