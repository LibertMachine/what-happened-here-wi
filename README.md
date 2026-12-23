# What Happened Here? Wisconsin

History in real time. There’s a story under your feet.

## Run locally

Open this repository folder in VS Code and launch index.html using Live Server,
or run `python -m http.server 5500` from the repository root. On Windows the
Python launcher may be `py -m http.server 5500`.

The map is a static website: no build step or server database is needed.
All runtime paths are relative to the repository root.

## Modern WHHW atlas

- Search titles, locations, years, categories and story summaries.
- Filter by story type, category, radius and documentaries.
- Use browser location to discover nearby stories.
- Click a numbered cluster to zoom in or select an individual story from the results.
- Documentary pins remain individually visible; story details include clickable
  YouTube previews and links to Facebook and TikTok when supplied.
- The map uses a side-by-side story reader on desktop and a stacked reader on phones.
- Maritime and Native American/Indigenous History categories retain their
  original blue and green marker types.

## Historical records and documentary catalog

The migration retained all 1,030 existing historical records and added the
1880 Eau Claire log tunnel, for 1,031 records at launch. The first documentary
is the supplied YouTube Short: https://www.youtube.com/shorts/gwih2MeJGrk.
The map pin represents the Half Moon Beach interpretive marker, not the exact
location of the underground passage.

- `data/events.json`: historical events. Do not replace this file with an old copy.
- `data/documentaries.json`: direct video links associated with exact stories.

### Add documentaries from VS Code

1. Start Live Server.
2. Open `tools/documentary-editor.html` through your local server (for example,
   http://localhost:5500/tools/documentary-editor.html).
3. Search for and select the correct existing story.
4. Paste one or more direct video links; select portrait or landscape.
5. Add to catalog, and download documentaries.json.
6. Replace your local data/documentaries.json with the downloaded file.
7. Reload the map, test the entry, commit and push.

If a film's story isn't in the database yet, add a sourced historical event to
data/events.json first. The catalog editor does not publish changes; it only
downloads a new JSON file. For a single documentary across multiple social
platforms, use one record with several links. For distinct films attached to
the same story, use several records.

## Basemap configuration

The earlier CARTO endpoint returned API-key-required tiles during testing.
The map defaults to the standard OpenStreetMap online tile service,
configured in js/map-config.js. No key is required for modest interactive
usage. Its service is best-effort; review the usage policy before deployment
and plan to use a dedicated provider for a high-traffic public site:
https://operations.osmfoundation.org/policies/tiles/

To switch providers, change tileUrl, attribution and maxNativeZoom in
js/map-config.js. Honor the new provider's terms and attribution.

Leaflet 1.9.4 is loaded from unpkg. Leaflet.markercluster 1.5.3 is included
locally in vendor/leaflet-markercluster with its MIT license.

## Verification and publishing

The migrated database was compared record-by-record with the existing main
branch; the 1,030 original records are unchanged. JavaScript syntax and
browser interaction tests passed using real Chromium and Leaflet with
mock map tiles and mocked YouTube playback. The owner confirmed that the
original modern preview's live map, search, clusters and video worked locally.
Verify the production URL after your hosting provider deploys the commit.

Publish from the repository root on the main branch, not from the older
nested what-happened-here directory.
