## Decisions

- Keep the existing Tauri Back listener and navigation priority; route physical Back keys to the activity dispatcher before delivering them to WebView.
- Rank matches to a catalog model in the title ahead of keyboard terminology. Use weaker signals only for a short deck, without restoring explicit off-topic cards.
- Start run-based APK version codes above the historical code while keeping the release signing and display version unchanged.
- Keep resumable KeyLabDB cursors, pace requests, retain partial results, and cache larger catalogs on-device.
