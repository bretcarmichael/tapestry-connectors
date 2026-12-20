# Trump's Truth — Tapestry Connector

A custom Tapestry connector for Donald J. Trump's Truth Social posts, sourced from the [trumpstruth.org](https://www.trumpstruth.org) archive feed.

## Features

- Posts appear as social posts with Trump's profile avatar
- Images and videos attached directly from the feed (multi-image posts show every image)
- Quote posts show the quoted post as an embedded card, including its media
- Re-Truths show the original author and are labeled "Re-Truthed"
- Link posts include Open Graph preview cards
- Posts later deleted from Truth Social are labeled "Deleted from Truth Social"
- Purple accent color

## Installation

1. Save `TrumpsTruth.tapestry` to iCloud Drive
2. In Tapestry → Settings → Connectors → **Add a Connector**
3. Navigate to the file and tap it
4. No configuration needed — just add a feed and it starts loading immediately

## Release History

### 1.2.0 (December 2026)
- Updated for the redesigned trumpstruth.org feed and its move to www.trumpstruth.org
- Fixed image posts showing only a "View image" link
- Media now comes straight from the feed, so the connector no longer fetches each post page (faster refreshes, no cache)
- Quote posts embed the quoted post as a card
- Re-Truths of other accounts show the original author
- Deleted posts are labeled

### 1.1.0 (April 2026)
- Inline video playback with thumbnail preview
- Image attachments (single and multi-image posts)
- Link preview cards with Open Graph data
- Re-Truth detection for both quote-inline and h-card RT formats
- Profile avatar embedded as base64 (bypasses CDN hotlink restrictions)
- Media URL caching for fast subsequent loads
- Empty media shard items correctly suppressed
- Purple default feed color
