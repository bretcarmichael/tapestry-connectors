# Trump's Truth — Tapestry Connector

A custom Tapestry connector for Donald J. Trump's Truth Social posts, sourced from the [trumpstruth.org](https://trumpstruth.org) archive feed.

## Features

- Posts appear as social posts with Trump's profile avatar
- Videos play inline in your timeline
- Multiple images display as a gallery
- Link posts include Open Graph preview cards
- Re-Truths are labeled with a "Re-Truthed" annotation
- Purple accent color

## Installation

1. Save `TrumpsTruth.tapestry` to iCloud Drive
2. In Tapestry → Settings → Connectors → **Add a Connector**
3. Navigate to the file and tap it
4. No configuration needed — just add a feed and it starts loading immediately

## Release History

### 1.1.0 (April 2026)
- Inline video playback with thumbnail preview
- Image attachments (single and multi-image posts)
- Link preview cards with Open Graph data
- Re-Truth detection for both quote-inline and h-card RT formats
- Profile avatar embedded as base64 (bypasses CDN hotlink restrictions)
- Media URL caching for fast subsequent loads
- Empty media shard items correctly suppressed
- Purple default feed color

