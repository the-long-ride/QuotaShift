use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use tokio::sync::oneshot;

use super::ClaudeUsageScheduler;

type Receipt = oneshot::Sender<Result<(), String>>;

#[derive(Default)]
pub(super) struct ManualReceipts {
    pending: HashMap<String, Vec<Receipt>>,
    running: HashMap<String, Vec<Receipt>>,
}

impl ManualReceipts {
    pub(super) fn begin(&mut self, key: &str) {
        if let Some(receipts) = self.pending.remove(key) {
            self.running.insert(key.to_owned(), receipts);
        }
    }

    pub(super) fn finish(&mut self, key: &str, result: Result<(), String>) {
        for receipt in self.running.remove(key).into_iter().flatten() {
            let _ = receipt.send(result.clone());
        }
    }

    pub(super) fn cancel_pending(&mut self) {
        self.pending.clear();
    }
}

impl ClaudeUsageScheduler {
    pub async fn request_manual_profile(
        &self,
        config_dir: PathBuf,
        max_age_secs: u64,
    ) -> Result<(), String> {
        let (send, receive) = oneshot::channel();
        {
            let mut state = self
                .state
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if !self.is_enabled() {
                return Err("Claude monitoring is unavailable".to_string());
            }
            let key = state.request_profile(
                config_dir,
                Duration::from_secs(max_age_secs),
                true,
                Instant::now(),
            );
            state
                .manual_receipts
                .pending
                .entry(key)
                .or_default()
                .push(send);
        }
        self.wake.notify_one();
        tokio::time::timeout(Duration::from_secs(120), receive)
            .await
            .map_err(|_| "Claude quota refresh timed out".to_string())?
            .map_err(|_| "Claude quota refresh was cancelled".to_string())?
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_request_during_a_probe_waits_for_the_queued_probe() {
        let mut receipts = ManualReceipts::default();
        receipts.begin("profile");
        let (send, mut receive) = oneshot::channel();
        receipts
            .pending
            .entry("profile".into())
            .or_default()
            .push(send);

        receipts.finish("profile", Ok(()));
        assert!(matches!(
            receive.try_recv(),
            Err(oneshot::error::TryRecvError::Empty)
        ));

        let error = Err("new probe failed".to_string());
        receipts.begin("profile");
        receipts.finish("profile", error.clone());
        assert_eq!(receive.try_recv(), Ok(error));
    }
}
