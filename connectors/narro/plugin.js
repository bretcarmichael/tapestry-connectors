// Narro RSS → Tapestry social feed connector
// Turns a Narro RSS feed into a Bluesky/Mastodon-style timeline.
//
// Narro supplies the list of posts. Because Narro drops videos (and many
// photos), each post is enriched from the free FxTwitter API
// (api.fxtwitter.com), which returns full media, real display names,
// avatars, and quoted posts. If FxTwitter is unreachable, the connector
// falls back to whatever Narro provides.

var FX_API = "https://api.fxtwitter.com/status/";
var FX_CACHE_KEY = "fx_cache_v1";
var FX_BATCH = 6; // parallel requests per round
var FX_CACHE_MAX = 80000; // characters; Tapestry's local store holds 100,000
var FX_USER_AGENT = "Tapestry-Narro-Connector/2.0";

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function decodeEntities(text) {
	if (!text) return "";
	return text
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, "&");
}

function stripHtml(text) {
	if (!text) return "";
	return text.replace(/<[^>]*>/g, "").replace(/[ \t]+/g, " ").trim();
}

function escapeHtml(text) {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Plain text → Tapestry body HTML: paragraphs, line breaks, live links. */
function textToHtml(text) {
	if (!text) return "";
	var html = escapeHtml(text.trim());
	// URLs
	html = html.replace(/https?:\/\/[^\s<]+/g, function (url) {
		var shown = url.replace(/^https?:\/\/(www\.)?/, "");
		if (shown.length > 40) shown = shown.substring(0, 39) + "…";
		return '<a href="' + url + '">' + shown + "</a>";
	});
	// @mentions and #hashtags (not inside a URL we just built)
	html = html.replace(/(^|[^\w\/"=])@(\w{1,15})/g, function (m, pre, h) {
		return pre + '<a href="https://x.com/' + h + '">@' + h + "</a>";
	});
	html = html.replace(/(^|[^\w\/"=&])#(\w+)/g, function (m, pre, tag) {
		return pre + '<a href="https://x.com/hashtag/' + tag + '">#' + tag + "</a>";
	});
	var paras = html.split(/\n\s*\n+/);
	return paras.map(function (p) {
		return "<p>" + p.trim().replace(/\n/g, "<br>") + "</p>";
	}).join("");
}

/** Remove the run of @mentions X prepends to replies. */
function stripLeadingMentions(text) {
	return (text || "").replace(/^(\s*@\w+)+\s*/, "");
}

// ---------------------------------------------------------------------------
// Handles, IDs, avatars
// ---------------------------------------------------------------------------

/** Extract the @handle from a Narro title like "@handle: post text..." */
function handleFromTitle(title) {
	if (!title) return null;
	var m = title.match(/^@(\w+)\s*:/);
	return m ? m[1].toLowerCase() : null;
}

/** Fallback: pull the handle from an x.com status URL */
function handleFromUrl(url) {
	if (!url) return null;
	var m = url.match(/(?:x|twitter)\.com\/(\w+)\/status/i);
	return m ? m[1].toLowerCase() : null;
}

function statusIdFromUrl(url) {
	if (!url) return null;
	var m = url.match(/\/status(?:es)?\/(\d+)/);
	return m ? m[1] : null;
}

/** Fallback avatar when FxTwitter has none. */
function fallbackAvatar(handle) {
	return handle ? "https://unavatar.io/x/" + handle : null;
}

/** First https://t.co/… link in text. */
function firstTcoLink(text) {
	if (!text) return null;
	var m = text.match(/https?:\/\/t\.co\/[A-Za-z0-9]+/);
	return m ? m[0] : null;
}

/** First link in expanded text that isn't back to X/Twitter. */
function firstExternalLink(text) {
	if (!text) return null;
	var urls = text.match(/https?:\/\/[^\s<>"]+/g) || [];
	for (var i = 0; i < urls.length; i++) {
		if (!/^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\//i.test(urls[i]) &&
			!/^https?:\/\/t\.co\//i.test(urls[i])) {
			return urls[i];
		}
	}
	return null;
}

/** Narro-text heuristic: starts with @someone who isn't the poster. */
function isReplyToOther(bodyText, posterHandle) {
	if (!bodyText || !posterHandle) return false;
	var m = bodyText.match(/^@(\w+)/);
	if (!m) return false;
	return m[1].toLowerCase() !== posterHandle.toLowerCase();
}

// ---------------------------------------------------------------------------
// FxTwitter enrichment (with a small cache across refreshes)
// ---------------------------------------------------------------------------

/** Keep only the fields we use, so the cache stays small. */
function compactTweet(t, withQuote) {
	if (!t) return null;
	var a = t.author || {};
	var media = [];
	var all = (t.media && t.media.all) || [];
	for (var i = 0; i < all.length; i++) {
		var m = all[i];
		media.push({ t: m.type, u: m.url, th: m.thumbnail_url || null, w: m.width || 0, h: m.height || 0 });
	}
	return {
		u: t.url || null,
		ts: t.created_timestamp || 0,
		n: a.name || null,
		h: a.screen_name || null,
		a: a.avatar_url || null,
		x: t.text || "",
		r: t.replying_to || null,
		rs: t.replying_to_status || null,
		m: media,
		q: withQuote && t.quote ? compactTweet(t.quote, false) : null
	};
}

var fxErrors = [];

async function fetchFx(id) {
	try {
		// FxTwitter rejects requests with no User-Agent, so always send one.
		var d = await fetch(FX_API + id, { headers: { "User-Agent": FX_USER_AGENT, "Accept": "application/json" } }).json();
		if (!d || !d.tweet) {
			fxErrors.push(id + ": no tweet in response");
			return null;
		}
		return compactTweet(d.tweet, true);
	} catch (e) {
		fxErrors.push(id + ": " + (e && e.message ? e.message : e));
		return null;
	}
}

function loadFxCache() {
	try {
		var raw = getItem(FX_CACHE_KEY);
		return raw ? JSON.parse(raw) : {};
	} catch (e) {
		return {};
	}
}

/** Fill cache entries for any ids not already cached, a few at a time. */
async function enrich(ids, cache) {
	var todo = [];
	for (var i = 0; i < ids.length; i++) {
		if (ids[i] && !cache[ids[i]] && todo.indexOf(ids[i]) < 0) todo.push(ids[i]);
	}
	fxErrors = [];
	var ok = 0;
	for (var j = 0; j < todo.length; j += FX_BATCH) {
		var batch = todo.slice(j, j + FX_BATCH);
		var res = await Promise.all(batch.map(fetchFx));
		for (var k = 0; k < batch.length; k++) {
			if (res[k]) { cache[batch[k]] = res[k]; ok++; }
		}
	}
	// Visible in Tapestry when debugging is turned on for the feed
	console.log("FxTwitter: " + (ids.length - todo.length) + " cached, " + ok + "/" + todo.length + " fetched");
	for (var e = 0; e < fxErrors.length && e < 5; e++) {
		console.log("FxTwitter error " + fxErrors[e]);
	}
}

/**
 * Save only entries for posts still in the feed, so storage doesn't grow.
 * Tapestry caps local storage at 100,000 characters, so stay well under it.
 */
function saveFxCache(cache, ids) {
	var keep = {};
	var size = 2;
	for (var i = 0; i < ids.length; i++) {
		var id = ids[i];
		if (!id || !cache[id] || keep[id]) continue;
		var entry = JSON.stringify(cache[id]);
		if (size + entry.length + id.length + 4 > FX_CACHE_MAX) break;
		keep[id] = cache[id];
		size += entry.length + id.length + 4;
	}
	try { setItem(FX_CACHE_KEY, JSON.stringify(keep)); } catch (e) { }
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

/** FxTwitter media list → Tapestry MediaAttachments. */
function fxMedia(list) {
	var out = [];
	for (var i = 0; i < (list || []).length; i++) {
		var m = list[i];
		if (!m.u) continue;
		var att = MediaAttachment.createWithUrl(m.u);
		if (m.t === "video") {
			att.mediaType = "video";
		} else if (m.t === "gif") {
			att.mediaType = "animation"; // X "GIFs" are silent looping mp4s
		} else {
			att.mediaType = "image";
		}
		if (m.th) att.thumbnail = m.th;
		if (m.w && m.h) att.aspectSize = { width: m.w, height: m.h };
		out.push(att);
	}
	return out;
}

/**
 * Fallback: media straight from Narro's <enclosure> elements.
 * xmlParse puts a node's attributes in a sibling "<name>$attrs" key —
 * one object, or an array when there are several enclosures.
 */
function narroMedia(item) {
	var out = [];
	var enc = item["enclosure$attrs"];
	if (!enc) return out;
	var list = Array.isArray(enc) ? enc : [enc];
	for (var i = 0; i < list.length; i++) {
		var e = list[i] || {};
		if (!e.url) continue;
		var att = MediaAttachment.createWithUrl(e.url);
		var type = (e.type || "").toLowerCase();
		att.mediaType = type.indexOf("video") === 0 ? "video" : type.indexOf("audio") === 0 ? "audio" : "image";
		out.push(att);
	}
	return out;
}

// ---------------------------------------------------------------------------
// Post-type parser (Narro's span markup)
// ---------------------------------------------------------------------------

/**
 * Returns { type: "rt"|"quote"|"reply"|"original", text, ... }
 *   rt:    originalHandle
 *   quote: quotedHandle, quotedText
 *   reply: parentHandle (whose post is being replied to)
 */
function parsePost(raw) {
	var desc = decodeEntities(raw || "");

	// --- Retweet ---
	var rtHead = desc.match(/<span[^>]+narro-rt-header[^>]*>\s*RT\s+@(\w+)\s*<\/span>/i);
	if (rtHead) {
		var rtBody = desc.match(/<span[^>]+narro-rt-text[^>]*>([\s\S]*?)<\/span>\s*$/i);
		return {
			type: "rt",
			originalHandle: rtHead[1],
			text: rtBody ? stripHtml(rtBody[1]) : stripHtml(desc)
		};
	}

	// --- Reply: parent post in spans first, then the poster's own text ---
	var repHead = desc.match(/<span[^>]+narro-reply-header[^>]*>\s*@(\w+)\s*<\/span>/i);
	if (repHead) {
		var after = desc.replace(/^[\s\S]*<span[^>]+narro-reply-text[^>]*>[\s\S]*?<\/span>/i, "");
		return {
			type: "reply",
			parentHandle: repHead[1],
			text: stripHtml(after)
		};
	}

	// --- Quote: poster's text first, then the quoted post in spans ---
	var qHead = desc.match(/<span[^>]+narro-quote-header[^>]*>\s*@(\w+)\s*<\/span>/i);
	if (qHead) {
		var qBody = desc.match(/<span[^>]+narro-quote-text[^>]*>([\s\S]*?)<\/span>\s*$/i);
		var splitIdx = desc.search(/<span[^>]+narro-quote-header/i);
		return {
			type: "quote",
			quotedHandle: qHead[1],
			quotedText: qBody ? stripHtml(qBody[1]) : "",
			text: splitIdx > 0 ? stripHtml(desc.substring(0, splitIdx)) : ""
		};
	}

	// --- Original ---
	return { type: "original", text: stripHtml(desc) };
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

function makeIdentity(name, handle, avatar) {
	var who = Identity.createWithName(name || ("@" + handle));
	who.username = "@" + handle;
	who.avatar = avatar || fallbackAvatar(handle);
	who.uri = "https://x.com/" + handle;
	return who;
}

/** Quoted post → nested Item, which Tapestry draws as an embedded card. */
function makeQuoteItem(fxq, fallbackHandle, fallbackText, parentLink, parentDate) {
	if (fxq && fxq.h) {
		var qi = Item.createWithUriDate(fxq.u || ("https://x.com/" + fxq.h),
			fxq.ts ? new Date(fxq.ts * 1000) : parentDate);
		qi.author = makeIdentity(fxq.n, fxq.h, fxq.a);
		qi.body = textToHtml(fxq.x);
		qi.attachments = fxMedia(fxq.m);
		return qi;
	}
	if (!fallbackText) return null;
	// No FxTwitter data: use Narro's handle + text. Tapping opens the quoting post.
	var q = Item.createWithUriDate(parentLink + "#quote", parentDate);
	q.author = makeIdentity(null, fallbackHandle, null);
	q.body = textToHtml(fallbackText);
	q.attachments = [];
	return q;
}

// ---------------------------------------------------------------------------
// Tapestry entry points
// ---------------------------------------------------------------------------

/** Fetch and parse the Narro RSS feed; returns the <channel> object. */
async function loadChannel() {
	var xml = await fetch(site).text();
	var feed = await xmlParse(xml);
	if (!feed || !feed["rss"] || !feed["rss"]["channel"]) {
		throw new Error("That URL doesn't look like a Narro RSS feed.");
	}
	return feed["rss"]["channel"];
}

async function verify() {
	var channel = await loadChannel();
	return {
		displayName: channel["title"] || "Narro Feed",
		icon: "https://narro.info/favicon.ico",
		baseUrl: site
	};
}

async function load() {
	// Errors thrown here (bad URL, feed down) are shown by Tapestry as the feed's error.
	var channel = await loadChannel();
	var items = channel["item"];

	if (!items) {
		return [];
	}
	if (!Array.isArray(items)) {
		items = [items];
	}

	// Look up every post on FxTwitter (cached posts are skipped)
	var ids = items.map(function (it) { return statusIdFromUrl(it["link"] || ""); });
	var cache = loadFxCache();
	await enrich(ids, cache);
	saveFxCache(cache, ids);

	var results = [];

	for (var i = 0; i < items.length; i++) {
		var item = items[i];

		var link    = item["link"] || "";
		var pubDate = new Date(item["pubDate"] || "");
		var creator = item["dc:creator"] || "";
		var desc    = item["description"] || "";
		var title   = item["title"] || "";

		var handle = handleFromTitle(title) || handleFromUrl(link) || "";
		var parsed = parsePost(desc);
		var fx = ids[i] ? cache[ids[i]] : null;

		// ----- Filter: drop replies to other people; keep self-replies (threads) -----
		if (parsed.type === "reply" && parsed.parentHandle.toLowerCase() !== handle.toLowerCase()) continue;
		if (parsed.type === "original" && isReplyToOther(parsed.text, handle)) continue;
		if (parsed.type !== "rt" && fx && fx.r && fx.r.toLowerCase() !== handle.toLowerCase()) continue;

		var result = Item.createWithUriDate(link, pubDate);
		var text = (fx && fx.x) ? fx.x : parsed.text;
		var quoteItem = null;

		if (parsed.type === "rt") {
			// Original author up top, "Reposted by" label above
			var origHandle = (fx && fx.h) || parsed.originalHandle;
			result.author = makeIdentity(fx && fx.n, origHandle, fx && fx.a);

			var rtAnn = Annotation.createWithText("Reposted by " + (creator || "@" + handle));
			rtAnn.uri = "https://x.com/" + handle;
			result.annotations = [rtAnn];

			// A retweeted post can itself be a quote post
			if (fx && fx.q) quoteItem = makeQuoteItem(fx.q, null, null, link, pubDate);

		} else {
			result.author = makeIdentity(creator || (fx && fx.n), (fx && fx.h) || handle, fx && fx.a);

			if (parsed.type === "quote") {
				quoteItem = makeQuoteItem(fx && fx.q, parsed.quotedHandle, parsed.quotedText, link, pubDate);
			} else if (parsed.type === "reply") {
				// Self-reply in a thread: show only the new text, label it
				text = stripLeadingMentions(text);
				var repAnn = Annotation.createWithText("Reply to " + (creator || "@" + handle));
				repAnn.uri = (fx && fx.rs) ? ("https://x.com/" + handle + "/status/" + fx.rs) : ("https://x.com/" + handle);
				result.annotations = [repAnn];
			}
		}

		result.body = textToHtml(text);

		// ----- Attachments: media, then quote card, else a link card if meaningful -----
		var media = fx ? fxMedia(fx.m) : narroMedia(item);
		var attachments = media;

		if (quoteItem) {
			attachments = attachments.concat([quoteItem]);
		} else if (media.length === 0) {
			var ext = fx ? firstExternalLink(fx.x) : firstTcoLink(decodeEntities(desc));
			if (ext) attachments = [LinkAttachment.createWithUrl(ext)];
		}

		result.attachments = attachments; // [] suppresses the auto card
		results.push(result);
	}

	return results;
}
