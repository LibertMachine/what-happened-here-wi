/* Shared helpers for the map and the local documentary catalog editor. */
(function (root) {
  "use strict";

  const platforms = {
    youtube: "YouTube",
    facebook: "Facebook",
    tiktok: "TikTok"
  };

  function youtubeId(url) {
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split("/").filter(Boolean);
    let id = "";
    if (host === "youtu.be") id = parts[0];
    else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      if (parts[0] === "watch") id = url.searchParams.get("v");
      else if (["shorts", "embed", "live"].includes(parts[0])) id = parts[1];
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id || "") ? id : null;
  }

  function parseLink(platform, input) {
    if (typeof input !== "string" || !input.trim()) return null;
    let url;
    try { url = new URL(input.trim()); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    const path = url.pathname;
    if (platform === "youtube") {
      const id = youtubeId(url);
      return id ? {
        url: url.pathname.startsWith("/shorts/")
          ? "https://www.youtube.com/shorts/" + id
          : "https://www.youtube.com/watch?v=" + id,
        embed: "https://www.youtube-nocookie.com/embed/" + id
      } : null;
    }
    if (platform === "facebook") {
      const facebookHost = ["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com"].includes(host);
      const video = host === "fb.watch" && /^\/[^/]+\/?$/.test(path);
      const reel = facebookHost && (
        /^\/reels?\/[^/]+\/?$/.test(path) ||
        /^\/watch\/?$/.test(path) && url.searchParams.has("v") ||
        /\/videos\/[^/]+/.test(path) ||
        /^\/share\/(?:v|r)\/[^/]+\/?$/.test(path)
      );
      return video || reel ? { url: url.href } : null;
    }
    if (platform === "tiktok") {
      const tiktokHost = ["tiktok.com", "www.tiktok.com", "m.tiktok.com"].includes(host);
      const video = tiktokHost && /^\/@[^/]+\/video\/\d+\/?$/.test(path);
      const short = ["vm.tiktok.com", "vt.tiktok.com"].includes(host) && /^\/[^/]+\/?$/.test(path)
        || tiktokHost && /^\/t\/[^/]+\/?$/.test(path);
      return video || short ? { url: url.href } : null;
    }
    return null;
  }

  // Match a specific story, not just a town/geographic coordinate.
  function storyKey(story) {
    return JSON.stringify([story.title, story.location, String(story.year)]);
  }

  function parseEntry(entry) {
    if (!entry || typeof entry !== "object" ||
        typeof entry.storyTitle !== "string" ||
        typeof entry.storyLocation !== "string" ||
        entry.storyYear === undefined ||
        entry.title !== undefined && typeof entry.title !== "string") return null;
    const links = {};
    for (const platform of Object.keys(platforms)) {
      const parsed = parseLink(platform, entry.links?.[platform]);
      if (parsed) links[platform] = parsed;
    }
    if (!Object.keys(links).length) return null;
    return {
      key: storyKey({title: entry.storyTitle, location: entry.storyLocation, year: entry.storyYear}),
      title: entry.title?.trim() || entry.storyTitle,
      format: entry.format === "landscape" ? "landscape" : "portrait",
      links
    };
  }

  function attach(stories, catalog) {
    if (!Array.isArray(catalog)) throw new Error("Documentary catalog must be an array.");
    const byStory = new Map();
    for (const story of stories) {
      const key = storyKey(story);
      if (!byStory.has(key)) byStory.set(key, []);
      byStory.get(key).push(story);
      story.documentaries = [];
    }
    const warnings = [];
    catalog.forEach((entry, index) => {
      const film = parseEntry(entry);
      if (!film) {
        warnings.push("Entry " + (index + 1) + " has invalid fields or no valid video link.");
        return;
      }
      const matches = byStory.get(film.key) || [];
      if (matches.length !== 1) {
        warnings.push("Entry " + (index + 1) + " does not match exactly one story: " + entry.storyTitle);
        return;
      }
      matches[0].documentaries.push(film);
    });
    return warnings;
  }

  function hasFilm(story) {
    return Array.isArray(story.documentaries) && story.documentaries.length > 0;
  }

  root.WHHWDocumentaries = {platforms, parseLink, parseEntry, storyKey, attach, hasFilm};
})(typeof window !== "undefined" ? window : globalThis);
