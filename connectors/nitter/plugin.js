function parseSite(url) {
	// Extract the instance host and username from a Nitter-style URL, e.g.
	//   https://nitter.net/tim_cook/rss   → { host: "nitter.net", username: "tim_cook" }
	//   https://xcancel.com/tim_cook      → { host: "xcancel.com", username: "tim_cook" }
	const match = url.match(/^https?:\/\/([^\/]+)\/([^\/\?#]+)/);
	if (!match) return null;
	return { host: match[1], username: match[2] };
}

async function fetchChannel(host, username) {
	const response = await sendRequest(`https://${host}/${username}/rss`);
	const json = await xmlParse(response);
	return json["rss"]["channel"];
}

function parseTitle(title, fallback) {
	// Nitter titles are formatted as "Tim Cook / @tim_cook"
	const parts = title.split(" / ");
	return {
		displayName: parts[0] ?? fallback,
		handle: parts[1] ?? `@${fallback}`
	};
}

function extractImages(html) {
	const images = [];
	const regex = /<img[^>]+src="([^"]+)"/g;
	let match;
	while ((match = regex.exec(html)) !== null) {
		images.push(match[1]);
	}
	return images;
}

function parseRetweet(title) {
	// Retweets have titles starting with "RT by @username:"
	const match = title.match(/^RT by (@\S+):/);
	return match ? match[1] : null;
}

function parseReply(title) {
	// Replies have titles starting with "R to @username:"
	const match = title.match(/^R to (@\S+):/);
	return match ? match[1] : null;
}

function extractExternalLink(html, host) {
	// Find the first external link that is not an instance-internal link
	const regex = /<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>/g;
	let match;
	while ((match = regex.exec(html)) !== null) {
		const href = match[1];
		if (!href.includes(host)) {
			return href;
		}
	}
	return null;
}

async function fetchAvatarUrl(host, handle) {
	// Strip leading @ if present
	const username = handle.startsWith("@") ? handle.slice(1) : handle;
	const cacheKey = `avatar:${username}`;
	const cached = getItem(cacheKey);
	if (cached) return cached === "none" ? null : cached;

	try {
		const response = await sendRequest(`https://${host}/${username}/rss`);
		const json = await xmlParse(response);
		const avatarUrl = json["rss"]["channel"]["image"]?.["url"] ?? null;
		setItem(cacheKey, avatarUrl ?? "none");
		return avatarUrl;
	} catch (e) {
		setItem(cacheKey, "none");
		return null;
	}
}

async function verify() {
	const parsed = parseSite(site);
	if (!parsed) {
		processError("Could not extract a username from: " + site);
		return;
	}
	const { host, username } = parsed;

	const channel = await fetchChannel(host, username);
	const { displayName } = parseTitle(channel["title"] ?? username, username);
	const profileImageUrl = channel["image"]?.["url"] ?? null;

	processVerification({
		displayName: displayName,
		icon: profileImageUrl,
		baseUrl: `https://${host}/${username}`
	});
}

async function load() {
	const parsed = parseSite(site);
	if (!parsed) {
		processError("Could not extract a username from: " + site);
		return;
	}
	const { host, username } = parsed;

	const channel = await fetchChannel(host, username);
	const { displayName, handle } = parseTitle(channel["title"] ?? username, username);
	const profileImageUrl = channel["image"]?.["url"] ?? null;

	const raw = channel["item"];
	if (!raw) {
		processResults([]);
		return;
	}

	const results = [];
	for (const item of (Array.isArray(raw) ? raw : [raw])) {
		const instanceLink = item["link"] ?? "";
		// Rewrite the instance host to x.com so posts open on X
		const xLink = instanceLink.replace(`https://${host}`, "https://x.com");
		const body = item["description"] ?? "";
		const repostedBy = parseRetweet(item["title"] ?? "");
		const originalCreator = item["dc:creator"] ?? "";

		const result = Item.createWithUriDate(xLink, new Date(item["pubDate"] ?? Date.now()));
		result.body = body;

		// Attachment priority:
		// 1. Images → MediaAttachment
		// 2. External link → LinkAttachment (shows a preview card)
		// 3. Text only → empty array (no card)
		const imageUrls = extractImages(body);
		if (imageUrls.length > 0) {
			result.attachments = imageUrls.map(url => MediaAttachment.createWithUrl(url));
		} else {
			const externalLink = extractExternalLink(body, host);
			if (externalLink) {
				result.attachments = [LinkAttachment.createWithUrl(externalLink)];
			} else {
				result.attachments = [];
			}
		}

		// For reposts, fetch the original author's avatar and use them as the post author
		if (repostedBy) {
			const originalAvatar = await fetchAvatarUrl(host, originalCreator);
			const author = Identity.createWithName(originalCreator);
			author.username = originalCreator;
			author.avatar = originalAvatar;
			author.uri = `https://x.com/${originalCreator.slice(1)}`;
			result.author = author;

			const annotation = Annotation.createWithText(`Reposted by ${repostedBy}`);
			annotation.uri = `https://x.com/${repostedBy.slice(1)}`;
			result.annotations = [annotation];
		} else {
			const author = Identity.createWithName(displayName);
			author.username = handle;
			author.avatar = profileImageUrl;
			author.uri = `https://x.com/${username}`;
			result.author = author;

			// Add "Reply to" annotation for replies
			const replyTo = parseReply(item["title"] ?? "");
			if (replyTo) {
				const annotation = Annotation.createWithText(`Reply to ${replyTo}`);
				annotation.uri = `https://x.com/${replyTo.slice(1)}`;
				result.annotations = [annotation];
			}
		}

		results.push(result);
	}

	processResults(results);
}
