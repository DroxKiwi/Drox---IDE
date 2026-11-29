//! Jobs arrière-plan (`task`, éventuellement `bash` persist timeout).

use std::collections::VecDeque;
use std::sync::Mutex;

use tokio::sync::Notify;

/// Résultat livré au parent une fois le job idle.
#[derive(Debug, Clone)]
pub struct CompletedBackground {
	pub kind: String,
	pub session_id: String,
	pub body: String,
}

#[derive(Default)]
struct Inner {
	running: usize,
	done: VecDeque<CompletedBackground>,
}

/// File partagée par le run parent.
pub struct BackgroundJobHub {
	inner: Mutex<Inner>,
	notify: Notify,
}

impl BackgroundJobHub {
	#[must_use]
	pub fn new() -> Self {
		Self {
			inner: Mutex::new(Inner::default()),
			notify: Notify::new(),
		}
	}

	pub fn start(&self) {
		let mut g = self.inner.lock().expect("background hub");
		g.running = g.running.saturating_add(1);
	}

	pub fn finish(&self, job: CompletedBackground) {
		let mut g = self.inner.lock().expect("background hub");
		g.running = g.running.saturating_sub(1);
		g.done.push_back(job);
		drop(g);
		self.notify.notify_waiters();
	}

	#[must_use]
	pub fn has_running(&self) -> bool {
		self.inner.lock().expect("background hub").running > 0
	}

	pub fn pop(&self) -> Option<CompletedBackground> {
		self.inner.lock().expect("background hub").done.pop_front()
	}

	pub async fn wait_pop(&self) -> Option<CompletedBackground> {
		loop {
			if let Some(job) = self.pop() {
				return Some(job);
			}
			if !self.has_running() {
				return None;
			}
			self.notify.notified().await;
		}
	}
}

impl Default for BackgroundJobHub {
	fn default() -> Self {
		Self::new()
	}
}
