# WHHW automatic documentary publishing

The first trigger is YouTube: GitHub Actions checks staged video IDs approximately
every ten minutes, and only adds a pin/documentary when the YouTube Data API
confirms the video is processed, public, and belongs to the configured channel.
GitHub can delay scheduled runs; Cloudflare deployment adds additional delay.
No changes are made to the current map when no publication is confirmed.

## One-time setup

1. In Google Cloud Console, enable YouTube Data API v3 for your project and create
   an API key restricted to that API.
2. In repository Settings > Secrets and variables > Actions, add a repository
   **secret** named `YOUTUBE_API_KEY`. Do not commit the key or share it in chat.
3. Add repository **variable** `YOUTUBE_CHANNEL_ID` with the channel's UC... ID,
   not its @handle. YouTube Studio / account advanced settings can show the ID.
4. Ensure Actions can write repository contents and Cloudflare Pages deploys
   changes to the main branch of this repository. Run WHHW social pin sync
   manually once to verify. The workflow's schedule is active on main only.

## Stage a future story

While scheduling the YouTube upload, copy its 11-character video ID from the
video URL. Add one object to `automation/pending-stories.json`; the queue starts
empty. Example (placeholder data, do not publish):

```json
{
  "youtubeId": "abcdefghijk",
  "filmTitle": "Documentary title",
  "format": "portrait",
  "event": {
    "title": "Historical story title",
    "location": "Exact site, Wisconsin",
    "year": "1900",
    "category": "Local History",
    "summary": "Sourced historical summary",
    "source": "Historical source name",
    "sourceUrl": "https://example.org",
    "lat": 44.0,
    "lng": -89.0,
    "locationAccuracy": "approximate"
  }
}
```

For a story already on the map, use `"story": {"title": "...", "location": "...",
"year": "..."}` instead of `event`; copy the three fields exactly from
`data/events.json`. Never manufacture a location from the social caption.
No existing history is overwritten. Multiple films on the same historical
record share one map location; retrying a video ID does not duplicate it.

This is a public repository: pending metadata is not displayed on the map but
is public in GitHub and might be served by the static host. Do not store secret
or embargoed content here. Remove published drafts from the queue when desired.

Facebook/Instagram/TikTok are not connected in this version. The existing catalog
retains their links when previously supplied; each additional platform needs a
verified publication adapter and account authorization. A Facebook post alone
does not trigger this version. Do not treat the YouTube trigger as instant.
