
// com.fxtwitter.account
//
// Follows a single public X (Twitter) account using the FxTwitter API (https://docs.fxembed.com).
// The API base URL comes from `site` in plugin-config.json — if FxTwitter ever goes away, point that at a
// self-hosted FxEmbed instance (same API) or rewrite the two fetch helpers below for a new source.

const webPrefix = "https://x.com";
const pageSize = 40;

// ---------------------------------------------------------------------------------------------------------
// Interface functions
// ---------------------------------------------------------------------------------------------------------

async function verify() {
    const handle = normalizeHandle(account);
    const user = await fetchProfile(handle);

    // Remember the numeric id so the feed survives the account renaming its handle.
    setItem("userId", user.id ?? null);

    const displayName = (user.name != null && user.name.length > 0) ? user.name : "@" + user.screen_name;
    const avatar = largeAvatar(user.avatar_url);
    if (avatar != null) {
        return { displayName: displayName, icon: avatar };
    }
    return displayName;
}

async function load() {
    const userId = getItem("userId");
    const target = (userId != null) ? `id:${userId}` : normalizeHandle(account);

    // X's default timeline already includes threads (replies to self); replies to others need with_replies.
    const params = { count: String(pageSize) };
    if (includeReplies == "on") {
        params.with_replies = "1";
    }
    const json = await fetchJson(`${site}/2/profile/${encodeURIComponent(target)}/statuses`, { params: params }, normalizeHandle(account));

    const statuses = (json.results ?? []).filter((status) => status?.type == "status" && shouldInclude(status));
    await fillArticleCovers(statuses);

    let results = [];
    for (const status of statuses) {
        const item = itemForStatus(status);
        if (item != null) {
            results.push(item);
        }
    }
    return results;
}

async function performAction(actionId, item, actionValue) {
    const statusId = item.metadata?.id;
    if (statusId == null) {
        throw new Error("This post is missing its ID. Try refreshing the feed.");
    }

    if (actionId == "refresh") {
        const json = await fetchJson(`${site}/2/status/${statusId}`);
        const refreshed = (json.status?.type == "status") ? itemForStatus(json.status, json.status.reposted_by ?? null) : null;
        if (refreshed == null) {
            return [Item.delete(item.uri)];
        }
        return refreshed;
    }

    if (actionId == "thread" || actionId == "replies") {
        // /conversation returns the ancestors (`thread`), the focal post, and the first page of replies.
        const json = await fetchJson(`${site}/2/conversation/${statusId}`);
        await fillArticleCovers([...(json.thread ?? []), json.status, ...(json.replies ?? [])]);
        let seen = new Set();
        let results = [];
        const add = (status) => {
            if (status?.type != "status" || seen.has(status.id)) {
                return;
            }
            seen.add(status.id);
            const threadItem = itemForStatus(status);
            if (threadItem != null) {
                results.push(threadItem);
            }
        };

        for (const status of json.thread ?? []) {
            add(status);
        }
        if (!seen.has(statusId)) {
            // The focal post must be in the result or Tapestry leaves it out of the thread view.
            if (json.status?.type == "status") {
                add(json.status);
            }
            else {
                results.push(item);
            }
        }
        for (const status of json.replies ?? []) {
            add(status);
        }
        return results;
    }

    throw new Error(`Unknown action: ${actionId}`);
}

// ---------------------------------------------------------------------------------------------------------
// Networking
// ---------------------------------------------------------------------------------------------------------

async function fetchProfile(handle) {
    const json = await fetchJson(`${site}/2/profile/${encodeURIComponent(handle)}`, {}, handle);
    if (json.user == null) {
        throw new Error(`Couldn't find @${handle} on X.`);
    }
    if (json.user.protected === true) {
        throw new Error(`@${handle} is a protected account. Only public accounts can be followed.`);
    }
    return json.user;
}

// Timeline and conversation responses include X Articles without their cover image; only the single-post endpoint
// has it. Fetch those posts individually (in parallel, capped) so article cards get their picture — including
// articles inside quoted posts. Failures are ignored: the card just shows without an image.
async function fillArticleCovers(statuses) {
    let targets = [];
    let seen = new Set();
    for (const status of statuses) {
        for (const candidate of [status, status?.quote]) {
            if (candidate?.type == "status" && candidate.article != null && articleCover(candidate.article) == null && !seen.has(candidate.id)) {
                seen.add(candidate.id);
                targets.push(candidate);
            }
        }
    }
    await Promise.all(targets.slice(0, 8).map(async (target) => {
        try {
            const json = await fetchJson(`${site}/2/status/${target.id}`);
            const cover = json.status?.article?.cover_media;
            if (cover != null) {
                target.article.cover_media = cover;
            }
        }
        catch (error) {
            console.log(`Couldn't load article cover for ${target.id}: ${error.message}`);
        }
    }));
}

function articleCover(article) {
    const info = article?.cover_media?.media_info;
    if (info?.original_img_url == null) {
        return null;
    }
    return { url: info.original_img_url, width: info.original_img_width, height: info.original_img_height };
}

// FxTwitter sometimes answers a valid request with a spurious 404 (or a brief 5xx) when its upstream request to X
// fails, so those are retried a couple of times before they're reported as errors.
async function fetchJson(url, options = {}, handle = null) {
    const attempts = 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        const response = await fetch(url, options).response();
        if (attempt < attempts && (response.status == 404 || response.status >= 500)) {
            await sleep(1000 * attempt);
            continue;
        }
        return await checkedJson(response, handle);
    }
}

// Turns FxTwitter's status codes (which also appear in the JSON `code` field) into readable errors.
async function checkedJson(response, handle = null) {
    let json = null;
    try {
        json = await response.json();
    }
    catch (error) {
        json = null;
    }
    const code = json?.code ?? response.status;
    if (response.ok && code == 200 && json != null) {
        return json;
    }

    const who = (handle != null) ? `@${handle}` : "This post";
    if (code == 404) {
        const reason = json?.reason ?? json?.user?.reason;
        if (reason == "suspended") {
            throw new Error(`${who} is suspended.`);
        }
        throw new Error(`Couldn't find ${who} on X. Check the spelling of the handle.`);
    }
    if (code == 401 || code == 403) {
        throw new Error(`${who} is private or unavailable.`);
    }
    if (code == 429) {
        throw new Error("FxTwitter is rate limiting requests. Try again in a few minutes.");
    }
    if (code >= 500) {
        throw new Error(`FxTwitter is having trouble right now (error ${code}). Try again later.`);
    }
    throw new Error(json?.message ?? `FxTwitter returned an unexpected response (${code}).`);
}

// ---------------------------------------------------------------------------------------------------------
// Converting FxTwitter statuses into Tapestry items
// ---------------------------------------------------------------------------------------------------------

function shouldInclude(status) {
    const isRepost = status.reposted_by != null;
    if (isRepost && includeReposts != "on") {
        return false;
    }
    if (status.quote != null && includeQuotes != "on") {
        return false;
    }
    // Reply filters apply to the account's own posts; a reply it chose to repost is shown with the reposts.
    if (!isRepost) {
        if (isSelfReply(status) && includeSelfReplies != "on") {
            return false;
        }
        if (isReplyToOthers(status) && includeReplies != "on") {
            return false;
        }
    }
    return true;
}

function isSelfReply(status) {
    const parent = status.replying_to?.screen_name;
    const author = status.author?.screen_name;
    return parent != null && author != null && parent.toLowerCase() == author.toLowerCase();
}

function isReplyToOthers(status) {
    const parent = status.replying_to?.screen_name;
    const author = status.author?.screen_name;
    return parent != null && author != null && parent.toLowerCase() != author.toLowerCase();
}

function itemForStatus(status, repostedBy = status.reposted_by ?? null, isQuote = false) {
    if (status == null || status.url == null) {
        return null;
    }

    const date = dateForStatus(status);
    const item = Item.createWithUriDate(status.url, date);

    const author = identityForUser(status.author);
    if (author != null) {
        item.author = author;
    }

    const body = bodyForStatus(status);
    if (body.length > 0) {
        item.body = body;
    }

    if (status.possibly_sensitive === true) {
        item.contentWarning = "Sensitive content";
    }

    let attachments = attachmentsForStatus(status, isQuote);
    if (attachments.length > 0) {
        item.attachments = attachments;
    }

    if (!isQuote) {
        let annotations = [];
        if (repostedBy != null) {
            const name = repostedBy.name ?? ("@" + repostedBy.screen_name);
            const annotation = Annotation.createWithText(`Reposted by ${name}`);
            annotation.uri = repostedBy.url ?? `${webPrefix}/${repostedBy.screen_name}`;
            annotations.push(annotation);
        }
        const replyAnnotation = annotationForReply(status);
        if (replyAnnotation != null) {
            annotations.push(replyAnnotation);
        }
        if (annotations.length > 0) {
            item.annotations = annotations;
        }
    }

    item.metadata = { id: String(status.id) };
    item.actions.add((status.replies ?? 0) > 0 ? "replies" : "thread");
    if (status.poll != null) {
        item.actions.add("refresh");
    }

    return item;
}

function dateForStatus(status) {
    if (status.created_timestamp != null) {
        return new Date(status.created_timestamp * 1000);
    }
    if (status.created_at != null) {
        const parsed = new Date(status.created_at);
        if (!isNaN(parsed.getTime())) {
            return parsed;
        }
    }
    return new Date();
}

function identityForUser(user) {
    if (user == null || user.screen_name == null) {
        return null;
    }
    const name = (user.name != null && user.name.length > 0) ? user.name : user.screen_name;
    const identity = Identity.createWithName(name);
    identity.username = "@" + user.screen_name;
    identity.uri = user.url ?? `${webPrefix}/${user.screen_name}`;
    const avatar = mediumAvatar(user.avatar_url);
    if (avatar != null) {
        identity.avatar = avatar;
    }
    return identity;
}

function annotationForReply(status) {
    const parent = status.replying_to;
    if (parent == null || parent.screen_name == null) {
        return null;
    }
    const isSelf = parent.screen_name.toLowerCase() == (status.author?.screen_name ?? "").toLowerCase();
    const annotation = Annotation.createWithText(isSelf ? "Replying to self" : `In reply to @${parent.screen_name}`);
    annotation.uri = parent.url ?? parent.profile_url ?? `${webPrefix}/${parent.screen_name}`;
    return annotation;
}

// ---------------------------------------------------------------------------------------------------------
// Attachments: photos, videos, GIFs, link cards, polls, and quoted posts
// ---------------------------------------------------------------------------------------------------------

function attachmentsForStatus(status, isQuote) {
    let attachments = [];
    const media = status.media ?? {};

    for (const entry of media.all ?? []) {
        const attachment = mediaAttachmentFor(entry);
        if (attachment != null) {
            attachments.push(attachment);
        }
    }

    const hasMedia = attachments.length > 0;

    if (!hasMedia && media.external?.url != null) {
        const link = LinkAttachment.createWithUrl(media.external.url);
        if (media.external.thumbnail_url != null) {
            link.image = media.external.thumbnail_url;
        }
        attachments.push(link);
    }

    if (status.poll != null && Array.isArray(status.poll.choices)) {
        const options = status.poll.choices.map((choice, index) => PollOption.create(choice.label, choice.count ?? 0, String(index)));
        const poll = PollAttachment.create(options);
        if (status.poll.ends_at != null) {
            const ends = new Date(status.poll.ends_at);
            if (!isNaN(ends.getTime())) {
                poll.endDate = ends;
            }
        }
        attachments.push(poll);
    }

    if (!hasMedia && status.card?.url != null) {
        attachments.push(linkAttachmentForCard(status.card));
    }

    if (!hasMedia && status.article != null) {
        const link = LinkAttachment.createWithUrl(status.url);
        link.type = "article";
        if (status.article.title) { link.title = status.article.title; }
        if (status.article.preview_text) { link.subtitle = status.article.preview_text; }
        link.siteName = "X";
        const cover = articleCover(status.article);
        if (cover != null) {
            link.image = cover.url;
            if (cover.width > 0 && cover.height > 0) {
                link.aspectSize = { width: cover.width, height: cover.height };
            }
        }
        attachments.push(link);
    }

    // Quoted post — only one level deep, like the Bluesky and Mastodon connectors.
    if (!isQuote && status.quote != null) {
        if (status.quote.type == "status") {
            const quoted = itemForStatus(status.quote, null, true);
            if (quoted != null) {
                attachments.push(quoted);
            }
        }
        else if (status.quote.url != null) {
            const tombstone = LinkAttachment.createWithUrl(status.quote.url);
            tombstone.title = status.quote.message ?? "This post is unavailable.";
            attachments.push(tombstone);
        }
    }

    return attachments;
}

function mediaAttachmentFor(entry) {
    if (entry == null || entry.url == null) {
        return null;
    }

    if (entry.type == "photo") {
        const attachment = MediaAttachment.createWithUrl(photoUrl(entry.url, "large"));
        attachment.mediaType = "image";
        attachment.thumbnail = photoUrl(entry.url, "small");
        setAspect(attachment, entry);
        if (entry.altText) {
            attachment.text = entry.altText;
        }
        return attachment;
    }

    if (entry.type == "video" || entry.type == "gif") {
        const attachment = MediaAttachment.createWithUrl(bestVideoUrl(entry));
        // X "GIFs" are silent looping MP4s — the same thing Tapestry calls an animation.
        attachment.mediaType = (entry.type == "gif") ? "animation" : "video";
        if (entry.thumbnail_url) {
            attachment.thumbnail = entry.thumbnail_url;
        }
        setAspect(attachment, entry);
        if (entry.altText) {
            attachment.text = entry.altText;
        }
        return attachment;
    }

    return null;
}

// Picks a progressive MP4 around 720p: sharp on a phone without pulling a 10 Mbps 1080p file into the timeline.
function bestVideoUrl(entry) {
    const mp4s = (entry.formats ?? []).filter((format) => format.container == "mp4" && format.url != null);
    if (mp4s.length == 0) {
        return entry.url;
    }
    mp4s.sort((a, b) => (a.bitrate ?? 0) - (b.bitrate ?? 0));
    let choice = mp4s[0];
    for (const format of mp4s) {
        if ((format.bitrate ?? 0) <= 2500000) {
            choice = format;
        }
    }
    return choice.url;
}

function photoUrl(url, size) {
    // pbs.twimg.com photos take a ?name= size: small (680px), medium (1200px), large (2048px), orig.
    if (url.indexOf("pbs.twimg.com/media/") == -1) {
        return url;
    }
    if (/[?&]name=[^&]*/.test(url)) {
        return url.replace(/([?&]name=)[^&]*/, `$1${size}`);
    }
    return url + (url.indexOf("?") == -1 ? "?" : "&") + `name=${size}`;
}

function setAspect(attachment, entry) {
    if (entry.width > 0 && entry.height > 0) {
        attachment.aspectSize = { width: entry.width, height: entry.height };
    }
}

function linkAttachmentForCard(card) {
    const link = LinkAttachment.createWithUrl(card.url);
    if (card.title) { link.title = card.title; }
    if (card.description) { link.subtitle = card.description; }
    if (card.domain) { link.siteName = card.domain; }
    if (card.image?.url) {
        link.image = card.image.url;
        if (card.image.width > 0 && card.image.height > 0) {
            link.aspectSize = { width: card.image.width, height: card.image.height };
        }
    }
    return link;
}

// ---------------------------------------------------------------------------------------------------------
// Post text → HTML (links for URLs, @mentions, #hashtags and $cashtags)
// ---------------------------------------------------------------------------------------------------------

function bodyForStatus(status) {
    const raw = status.raw_text;
    let html = (raw != null && typeof raw.text == "string")
        ? htmlForRawText(raw, status.quote?.id ?? null, status.article != null)
        : paragraphs(escapeHtml(decodeEntities(status.text ?? "")));

    const note = status.community_note;
    if (note?.text) {
        html += `<blockquote><p><b>Readers added context:</b> ${escapeHtml(note.text)}</p></blockquote>`;
    }
    return html;
}

function htmlForRawText(raw, quotedId, hasArticle = false) {
    // X entity-encodes &, < and > in the text, but its offsets count the *decoded* text — in Unicode code
    // points, not the UTF-16 units JavaScript uses, so every emoji shifts them by one.
    const text = decodeEntities(raw.text);
    const range = Array.isArray(raw.display_text_range) ? raw.display_text_range : null;
    const start = (range != null) ? utf16Offset(text, range[0]) : 0;
    const end = (range != null) ? utf16Offset(text, range[1]) : text.length;

    const spans = (raw.facets ?? [])
        .filter((facet) => Array.isArray(facet.indices))
        .map((facet) => ({ facet: facet, from: utf16Offset(text, facet.indices[0]), to: utf16Offset(text, facet.indices[1]) }))
        .sort((a, b) => a.from - b.from);

    let html = "";
    let cursor = start;
    for (const span of spans) {
        const located = locateFacet(text, span, cursor, end);
        if (located == null) {
            continue;   // outside the visible text (leading reply @mentions, trailing media link) or unverifiable
        }
        html += escapeHtml(text.slice(cursor, located.from));
        html += htmlForFacet(span.facet, text.slice(located.from, located.to), quotedId, hasArticle);
        cursor = located.to;
    }
    html += escapeHtml(text.slice(cursor, end));

    return paragraphs(html.trim());
}

// Offsets from the API are occasionally off (long posts, unusual characters), so a facet whose literal text is
// known (@mention, #hashtag, t.co link) is anchored to where that text actually appears. If it can't be found,
// the facet is skipped and the words are shown as plain text rather than mangled.
function locateFacet(text, span, cursor, end) {
    const literal = literalForFacet(span.facet);
    if (literal == null) {
        return (span.from >= cursor && span.to <= end && span.from < span.to) ? { from: span.from, to: span.to } : null;
    }
    const lowerText = text.toLowerCase();
    const lowerLiteral = literal.toLowerCase();
    if (span.from >= cursor && lowerText.substr(span.from, literal.length) == lowerLiteral) {
        return (span.from + literal.length <= end) ? { from: span.from, to: span.from + literal.length } : null;
    }
    const found = lowerText.indexOf(lowerLiteral, cursor);
    if (found == -1 || found + literal.length > end) {
        return null;
    }
    return { from: found, to: found + literal.length };
}

function literalForFacet(facet) {
    if (facet.original == null) {
        return null;
    }
    switch (facet.type) {
        case "mention": return "@" + facet.original.replace(/^@/, "");
        case "hashtag": return "#" + facet.original.replace(/^#/, "");
        case "cashtag":
        case "symbol": return "$" + facet.original.replace(/^\$/, "");
        case "url":
        case "media": return facet.original;
        default: return null;
    }
}

function htmlForFacet(facet, original, quotedId, hasArticle) {
    switch (facet.type) {
        case "url": {
            const href = facet.replacement ?? facet.original ?? original;
            // The trailing link to a quoted post is redundant once the quote is shown as an attachment.
            if (quotedId != null && href.indexOf(`/status/${quotedId}`) != -1) {
                return "";
            }
            // Same for the link to the post's own X Article, which is shown as an article card.
            if (hasArticle && /\/i\/article\//.test(href)) {
                return "";
            }
            const label = facet.display ?? href.replace(/^https?:\/\/(www\.)?/, "");
            return `<a href="${escapeAttribute(href)}">${escapeHtml(label)}</a>`;
        }
        case "media":
            return "";   // the t.co link to the post's own photos/videos
        case "mention": {
            const name = (facet.original ?? original).replace(/^@/, "");
            return `<a href="${webPrefix}/${encodeURIComponent(name)}">${escapeHtml(original)}</a>`;
        }
        case "hashtag": {
            const tag = original.replace(/^[#＃]/, "");
            return `<a href="${webPrefix}/hashtag/${encodeURIComponent(tag)}">${escapeHtml(original)}</a>`;
        }
        case "cashtag":
        case "symbol": {
            return `<a href="${webPrefix}/search?q=${encodeURIComponent(original)}">${escapeHtml(original)}</a>`;
        }
        case "bold":
            return `<b>${escapeHtml(original)}</b>`;
        case "italic":
            return `<i>${escapeHtml(original)}</i>`;
        default:
            return escapeHtml(original);
    }
}

// Converts a code point offset into a UTF-16 offset (how JavaScript indexes strings).
function utf16Offset(text, codePoints) {
    let offset = 0;
    let count = 0;
    while (offset < text.length && count < codePoints) {
        const code = text.charCodeAt(offset);
        offset += (code >= 0xD800 && code <= 0xDBFF && offset + 1 < text.length) ? 2 : 1;
        count++;
    }
    return offset;
}

function paragraphs(html) {
    if (html.length == 0) {
        return "";
    }
    return html
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter((block) => block.length > 0)
        .map((block) => `<p>${block.replace(/\n/g, "<br/>")}</p>`)
        .join("");
}

function decodeEntities(text) {
    return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function escapeHtml(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttribute(text) {
    return escapeHtml(text).replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------------------------------------
// Handles and avatars
// ---------------------------------------------------------------------------------------------------------

// Accepts "NASA", "@NASA", or a pasted profile link like "https://x.com/NASA".
function normalizeHandle(value) {
    let handle = String(value ?? "").trim();
    const linkMatch = /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|fixupx)\.com\/([^/?#]+)/i.exec(handle);
    if (linkMatch != null) {
        handle = linkMatch[1];
    }
    handle = handle.replace(/^@+/, "");
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) {
        throw new Error("Enter an X handle like NASA or @NASA (letters, numbers, and underscores, up to 15 characters).");
    }
    return handle;
}

// X serves avatars at _normal (48px), _bigger (73px), _200x200 and _400x400 sizes.
function resizedAvatar(url, suffix) {
    if (url == null) {
        return null;
    }
    return url.replace(/_(normal|bigger|mini|\d+x\d+)(\.[A-Za-z0-9]+)$/, `_${suffix}$2`);
}

function mediumAvatar(url) {
    return resizedAvatar(url, "200x200");
}

function largeAvatar(url) {
    return resizedAvatar(url, "400x400");
}
