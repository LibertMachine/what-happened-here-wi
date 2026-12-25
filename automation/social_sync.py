"""Publish staged WHHW documentaries only when their YouTube upload is public."""
import copy
import json
import os
import re
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
CHANNEL_ID = re.compile(r"^UC[A-Za-z0-9_-]{22}$")
REQUIRED = ("title", "location", "year", "category", "summary", "source", "sourceUrl", "locationAccuracy")


def load(path):
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, list):
        raise ValueError(f"{path.name} must contain an array")
    return value


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def story_key(record, prefix=""):
    fields = ("Title", "Location", "Year") if prefix else ("title", "location", "year")
    return tuple(record[prefix + field] for field in fields)


def validate_draft(draft):
    if not isinstance(draft, dict) or not VIDEO_ID.fullmatch(str(draft.get("youtubeId", ""))):
        raise ValueError("Draft needs an exact 11-character youtubeId")
    if draft.get("format", "portrait") not in ("portrait", "landscape"):
        raise ValueError("Invalid documentary format")
    if ("event" in draft) == ("story" in draft):
        raise ValueError("Provide exactly one event (new pin) or story (existing pin)")
    record = draft.get("event", draft.get("story"))
    if not isinstance(record, dict):
        raise ValueError("Invalid story record")
    required = REQUIRED if "event" in draft else ("title", "location", "year")
    for field in required:
        if not isinstance(record.get(field), str) or not record[field].strip():
            raise ValueError(f"Missing story field: {field}")
    if "event" in draft:
        for name, lo, hi in (("lat", -90, 90), ("lng", -180, 180)):
            val = record.get(name)
            if type(val) not in (int, float) or not lo <= val <= hi:
                raise ValueError(f"Invalid {name}")
        if record["locationAccuracy"] not in ("exact", "approximate"):
            raise ValueError("locationAccuracy must be exact or approximate")
        url = urlsplit(record["sourceUrl"])
        if url.scheme != "https" or not url.hostname:
            raise ValueError("A sourced historical event needs an HTTPS sourceUrl")


def youtube_id(url):
    if not isinstance(url, str):
        return None
    p = urlsplit(url)
    host = p.hostname
    if host in ("youtube.com", "www.youtube.com", "m.youtube.com"):
        if p.path.startswith(("/shorts/", "/embed/")):
            return p.path.split("/")[2]
        if p.path == "/watch":
            from urllib.parse import parse_qs
            return parse_qs(p.query).get("v", [None])[0]
    if host == "youtu.be":
        return p.path.strip("/")
    return None


def apply_publications(events, docs, drafts, confirmed_ids):
    """Pure calculation: append only, never overwrite unrelated history."""
    events, docs = copy.deepcopy(events), copy.deepcopy(docs)
    seen = set()
    for draft in drafts:
        validate_draft(draft)
        vid = draft["youtubeId"]
        if vid in seen:
            raise ValueError("Duplicate youtubeId in pending queue")
        seen.add(vid)
        if vid not in confirmed_ids:
            continue
        record = draft.get("event", draft.get("story"))
        key = story_key(record)
        matches = [e for e in events if story_key(e) == key]
        if len(matches) > 1:
            raise ValueError("Ambiguous existing story; resolve before publishing")
        existing = [d for d in docs if youtube_id(d.get("links", {}).get("youtube")) == vid]
        if existing:
            if any(story_key(d, "story") != key for d in existing):
                raise ValueError("Video already assigned to a different story")
            continue
        if not matches:
            if "event" not in draft:
                raise ValueError("Existing story reference did not match a map record")
            events.append(copy.deepcopy(record))
        doc = dict(zip(("storyTitle", "storyLocation", "storyYear"), key))
        doc["title"] = draft.get("filmTitle") or record["title"]
        doc["format"] = draft.get("format", "portrait")
        doc["links"] = {"youtube": f"https://www.youtube.com/shorts/{vid}" if doc["format"] == "portrait" else f"https://www.youtube.com/watch?v={vid}"}
        docs.append(doc)
    return events, docs


def confirmed_youtube_ids(ids, key, channel):
    confirmed = set()
    for offset in range(0, len(ids), 50):
        query = urlencode({"part": "status,snippet", "id": ",".join(ids[offset:offset+50]), "key": key})
        try:
            with urlopen("https://www.googleapis.com/youtube/v3/videos?" + query, timeout=30) as response:
                result = json.load(response)
        except (HTTPError, URLError, TimeoutError):
            raise RuntimeError("YouTube API request failed; check key, quota and connectivity") from None
        for item in result.get("items", []):
            status = item.get("status", {})
            if status.get("privacyStatus") == "public" and status.get("uploadStatus") == "processed" and item.get("snippet", {}).get("channelId") == channel:
                confirmed.add(item["id"])
    return confirmed


def main():
    queue = ROOT / "automation/pending-stories.json"
    ep, dp = ROOT / "data/events.json", ROOT / "data/documentaries.json"
    drafts, events, docs = load(queue), load(ep), load(dp)
    for draft in drafts:
        validate_draft(draft)
    if len({d["youtubeId"] for d in drafts}) != len(drafts):
        raise ValueError("Duplicate youtubeId in pending queue")
    key, channel = os.getenv("YOUTUBE_API_KEY"), os.getenv("YOUTUBE_CHANNEL_ID")
    if not key or not channel:
        raise ValueError("Configure YOUTUBE_API_KEY secret and YOUTUBE_CHANNEL_ID variable")
    if not CHANNEL_ID.fullmatch(channel):
        raise ValueError("YOUTUBE_CHANNEL_ID must be the UC... channel ID")
    # Confirm only staged videos; never import unrelated uploads.
    pending = [d for d in drafts if not any(youtube_id(x.get("links", {}).get("youtube")) == d["youtubeId"] for x in docs)]
    if not pending:
        # Read-only connection test using a video already linked on the map.
        known = [youtube_id(d.get("links", {}).get("youtube")) for d in docs]
        known = [v for v in known if v and VIDEO_ID.fullmatch(v)]
        if known:
            if not confirmed_youtube_ids(known[:50], key, channel):
                raise RuntimeError("Could not confirm an existing public WHHW video; check channel ID and video visibility")
            print("YouTube connection verified: existing public WHHW video confirmed. No staged stories to publish.")
        else:
            query = urlencode({"part": "id", "id": channel, "key": key})
            try:
                with urlopen("https://www.googleapis.com/youtube/v3/channels?" + query, timeout=30) as response:
                    result = json.load(response)
            except (HTTPError, URLError, TimeoutError):
                raise RuntimeError("YouTube API request failed; check key, quota and connectivity") from None
            if not any(item.get("id") == channel for item in result.get("items", [])):
                raise RuntimeError("YouTube channel ID not found")
            print("YouTube channel verified. No staged stories to publish.")
        return
    confirmed = confirmed_youtube_ids([d["youtubeId"] for d in pending], key, channel)
    new_events, new_docs = apply_publications(events, docs, drafts, confirmed)
    if new_events != events:
        write(ep, new_events)
    if new_docs != docs:
        write(dp, new_docs)
    print(f"Added {len(new_events)-len(events)} pins and {len(new_docs)-len(docs)} documentary links.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, KeyError) as exc:
        print(f"Sync stopped: {exc}", file=sys.stderr)
        sys.exit(1)
