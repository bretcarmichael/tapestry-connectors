// Trump's Truth Social Connector for Tapestry
// Cache version - increment to force re-fetch of all media URLs
const CACHE_VERSION = "6";

const FEED_URL = "https://trumpstruth.org/feed";
const AUTHOR_NAME = "Donald J. Trump";
const AUTHOR_USERNAME = "@realDonaldTrump";
const AUTHOR_URI = "https://truthsocial.com/@realDonaldTrump";
const CONNECTOR_ICON = "https://trumpstruth.org/img/site-icons/apple-touch-icon.png";
const AUTHOR_AVATAR = "data:image/jpeg;base64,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";

// Clear stale cache if connector version has changed
if (getItem("cache_version") != CACHE_VERSION) {
	clearItems();
	setItem("cache_version", CACHE_VERSION);
}

function verify() {
	sendRequest(FEED_URL)
	.then((text) => {
		const accountIdentity = Identity.create(
			AUTHOR_NAME,
			AUTHOR_USERNAME,
			AUTHOR_AVATAR,
			AUTHOR_URI
		);
		processVerification({
			displayName: "Trump's Truth",
			icon: CONNECTOR_ICON,
			accountIdentity: accountIdentity
		});
	})
	.catch((requestError) => {
		processError(requestError);
	});
}

// Fetch post page and extract ALL media URLs (mp4 or images).
// Returns a Promise resolving to a JSON string of URLs, or "none".
// Results are cached so each page is only fetched once.
function fetchMediaUrls(statusId) {
	const cacheKey = "media:" + statusId;
	const cached = getItem(cacheKey);
	if (cached) {
		return Promise.resolve(cached);
	}
	return sendRequest("https://trumpstruth.org/statuses/" + statusId)
		.then((html) => {
			if (!html) {
				setItem(cacheKey, "none");
				return "none";
			}
			// Check for video first
			const mp4Match = html.match(/https:\/\/truth-archive[^"'\s]+\.mp4/);
			if (mp4Match) {
				const val = JSON.stringify([mp4Match[0]]);
				setItem(cacheKey, val);
				return val;
			}
			// Find all images (exclude social_previews thumbnails)
			const imgMatches = html.match(/https:\/\/truth-archive[^"'\s]+attachments[^"'\s]+\.(?:png|jpg)/g);
			if (imgMatches && imgMatches.length > 0) {
				// Deduplicate
				const unique = [...new Set(imgMatches)];
				const val = JSON.stringify(unique);
				setItem(cacheKey, val);
				return val;
			}
			setItem(cacheKey, "none");
			return "none";
		})
		.catch(() => {
			setItem(cacheKey, "none");
			return "none";
		});
}

// Build MediaAttachment array from cached media value
function buildAttachments(mediaValue, sid) {
	if (!mediaValue || mediaValue === "none") return null;
	try {
		const urls = JSON.parse(mediaValue);
		if (!urls || urls.length === 0) return null;
		return urls.map((url) => {
			const a = MediaAttachment.createWithUrl(url);
			if (url.endsWith(".mp4")) {
				a.mimeType = "video/mp4";
				a.thumbnail = "https://truth-archive.us-iad-1.linodeobjects.com/social_previews/" + sid + "/" + sid + ".jpg";
			} else {
				a.mimeType = url.endsWith(".png") ? "image/png" : "image/jpeg";
			}
			a.text = "Trump Truth Social media";
			return a;
		});
	} catch(e) {
		return null;
	}
}

// Clean Mastodon-style URL span formatting from description HTML
function cleanBody(html) {
	// Remove invisible URL prefix/suffix spans
	html = html.replace(/<span class="invisible">[^<]*<\/span>/g, "");
	// Unwrap ellipsis spans
	html = html.replace(/<span class="ellipsis">(.*?)<\/span>/g, "$1");
	// Remove remaining spans
	html = html.replace(/<span[^>]*>(.*?)<\/span>/g, "$1");
	return html.trim();
}

// Extract the first external href from description HTML
function extractLinkUrl(html) {
	const match = html.match(/<a\s+href="(https?:\/\/[^"]+)"/);
	return match ? match[1] : null;
}

// Check if a description is empty (just whitespace/empty tags)
function isEmptyDesc(desc) {
	return !desc || desc.replace(/<[^>]+>/g, "").trim() === "";
}

async function load() {
	let text;
	try {
		text = await sendConditionalRequest(FEED_URL);
	} catch(e) {
		processError(e);
		return;
	}
	if (text === null) {
		processResults([], true);
		return;
	}

	let xmlObject;
	try {
		xmlObject = await xmlParse(text);
	} catch(e) {
		processError(e);
		return;
	}

	const channel = xmlObject["rss"]["channel"];
	const rawItems = channel["item"];
	const items = rawItems instanceof Array ? rawItems : [rawItems];

	// Suppress empty items - they are always media shards from multi-attachment posts.
	// Each attachment in a multi-image/video post generates its own empty paired item.
	// The actual media is fetched from the parent post's page instead.
	const activeItems = items.filter((entry) => {
		const desc = entry["description"] || "";
		return !isEmptyDesc(desc);
	});

	// Fetch media URLs for any uncached active items
	const toFetch = activeItems
		.map((entry) => {
			const linkUrl = entry["link"];
			if (!linkUrl) return null;
			const m = linkUrl.match(/\/statuses\/(\d+)$/);
			if (!m) return null;
			const sid = m[1];
			return !getItem("media:" + sid) ? sid : null;
		})
		.filter(Boolean);

	if (toFetch.length > 0) {
		await Promise.all(toFetch.map(sid => fetchMediaUrls(sid)));
	}

	// Build results
	const results = [];
	for (const entry of activeItems) {
		const linkUrl = entry["link"];
		if (!linkUrl) continue;

		const pubDateStr = entry["pubDate"];
		const date = pubDateStr ? new Date(pubDateStr) : new Date();

		let body = entry["description"] || "";

		// Detect RT formats
		// Format 1: <span class="quote-inline">RT: url</span>
		// Format 2: RT <span class="h-card">@mention</span>text
		const isReTruth = body.includes("quote-inline") || body.includes("h-card");

		// Strip RT markers
		body = body.replace(/<span class="quote-inline">[\s\S]*?<\/span>/g, "").trim();
		body = body.replace(/RT\s+<span[^>]*>.*?<\/span><\/a><\/span>/g, "").trim();

		// Clean up Mastodon URL formatting
		body = cleanBody(body);

		// Fall back to title if body is empty
		const strippedBody = body.replace(/<[^>]+>/g, "").trim();
		if (!strippedBody) {
			const title = entry["title"] || "";
			const cleanTitle = title.replace(/^\[No Title\].*$/, "").trim()
				.replace(/^RT @\w+/, "").trim();
			if (cleanTitle) body = "<p>" + cleanTitle + "</p>";
		}

		// Get cached media and build attachments
		const statusIdMatch = linkUrl.match(/\/statuses\/(\d+)$/);
		let attachments = null;
		if (statusIdMatch) {
			const sid = statusIdMatch[1];
			const mediaValue = getItem("media:" + sid);
			attachments = buildAttachments(mediaValue, sid);
		}

		// If no media, check for a link preview
		if (!attachments) {
			const externalUrl = extractLinkUrl(body);
			if (externalUrl) {
				attachments = [LinkAttachment.createWithUrl(externalUrl)];
			}
		}

		// Skip if truly nothing to show
		if (!body.replace(/<[^>]+>/g, "").trim() && !attachments) continue;

		const item = Item.createWithUriDate(linkUrl, date);
		if (body.replace(/<[^>]+>/g, "").trim()) item.body = body;
		if (attachments) item.attachments = attachments;

		item.author = Identity.create(
			AUTHOR_NAME,
			AUTHOR_USERNAME,
			AUTHOR_AVATAR,
			AUTHOR_URI
		);

		if (isReTruth) {
			const annotation = Annotation.createWithText("Re-Truthed");
			annotation.icon = AUTHOR_AVATAR;
			annotation.uri = AUTHOR_URI;
			item.annotations = [annotation];
		}

		results.push(item);
	}

	processResults(results, true);
}
