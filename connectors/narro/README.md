**Narro RSS for Tapestry**

This connector turns a Narro RSS feed into a social-media-style timeline in Tapestry, with display names, handles, avatars, inline images, and repost/quote annotations.

**How to install**

1. Download the .tapestry file and open it in Tapestry, or tap the install link if one was provided.
2. When prompted, paste your Narro RSS feed URL. It looks like: https://rss.narro.info/your-feed-id
3. Tapestry will verify the feed and show the feed's title. Tap Done to finish setup.

**Where to find your Narro RSS URL**

Open your Narro feed at narro.info and look for the RSS link — it will be in the format https://rss.narro.info/ followed by your feed's unique ID.

**What you'll see**

Each post appears with the author's display name in bold and their @handle underneath, just like Bluesky or Mastodon. Retweets show the original author's post with a "Reposted by..." label above it. Quote tweets show the quoted post as an embedded card. Photos and videos appear inline, and article links get a preview card. Replies to other people are hidden; an account's replies to its own posts (threads) are kept and labeled.

**Media, names and avatars**

Narro's feed leaves out videos and many photos, so the connector looks up each post on FxTwitter (api.fxtwitter.com), a free public service, to get full media, real display names, profile pictures and quoted posts. Results are cached, so each post is only looked up once. If FxTwitter is unavailable, posts still appear using Narro's own data, and avatars fall back to unavatar.io.

**Troubleshooting**

If the feed fails to load, double-check that your RSS URL is correct and accessible in a browser. The URL should return XML, not a webpage. If videos or avatars are missing, FxTwitter may be temporarily unavailable — they will appear on a later refresh.
