"use strict";

const $ = (id) => document.getElementById(id);
const { hasFilm, attach, platforms } = WHHWDocumentaries;
const STATE_CENTER = [44.5, -89.5];
const STORY_TYPES = new Set(["history", "water", "outdoors", "sports", "maritime", "native"]);
const RESULTS_PAGE = 20;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const mobileLayout = window.matchMedia("(max-width: 900px)");

let events = [];
let visibleStories = [];
const eventMarkers = [];
let currentStory = null;
let selectedRadius = "all";
let selectedCategory = "All";
let selectedMarkerType = "All";
let documentariesOnly = false;
let searchQuery = "";
let resultLimit = RESULTS_PAGE;
let userLat = null;
let userLng = null;
let userMarker = null;
let radiusCircle = null;
let dataLoaded = false;

const map = L.map("map", { zoomControl: true, maxZoom: 20 }).setView(STATE_CENTER, 7);
const mapConfig = window.WHHWMapConfig || {
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  maxNativeZoom: 19
};
const baseLayer = L.tileLayer(mapConfig.tileUrl, {
  maxZoom: 20,
  maxNativeZoom: mapConfig.maxNativeZoom,
  attribution: mapConfig.attribution
}).addTo(map);
baseLayer.on("tileerror", () => $("mapNotice").classList.remove("hidden"));
baseLayer.on("load", () => {
  if (baseLayer.getContainer()?.querySelector(".leaflet-tile-loaded")) $("mapNotice").classList.add("hidden");
});
function syncPinScale() {
  $("map").classList.toggle("map-far", map.getZoom() < 9);
}
map.on("zoomend", syncPinScale);
syncPinScale();

// Keep documentary pins individually discoverable, while grouping nearby
// historical pins at statewide zoom so the map is easier to read on phones.
const storyClusters = typeof L.markerClusterGroup === "function"
  ? L.markerClusterGroup({
      maxClusterRadius: 42,
      disableClusteringAtZoom: 11,
      showCoverageOnHover: false,
      animate: !reducedMotion.matches,
      iconCreateFunction(cluster) {
        const count = cluster.getAllChildMarkers().reduce((n, marker) =>
          n + marker.storiesHere.filter((story) => story.isVisible).length, 0);
        const size = count >= 100 ? 44 : count >= 25 ? 38 : 32;
        return L.divIcon({
          className: "atlas-cluster-wrapper",
          html: '<div class="atlas-cluster">' + count + '</div>',
          iconSize: [size, size]
        });
      }
    }).addTo(map)
  : L.layerGroup().addTo(map);
const documentaryPins = L.layerGroup().addTo(map);

function storyType(story) {
  if (["Native American History", "Indigenous History"].includes(story.category)) return "native";
  return STORY_TYPES.has(story.markerType) ? story.markerType : "history";
}

function makeStoryIcon(markerType, hasDocumentary = false) {
  return L.divIcon({
    className: "story-marker-wrapper",
    html: '<div class="story-marker story-marker-' + markerType +
      (hasDocumentary ? ' story-marker-video' : '') + '"><span class="story-marker-question">' +
      (hasDocumentary ? "▶" : "?") + '</span></div>',
    iconSize: [28, 33], iconAnchor: [14, 28], popupAnchor: [0, -29]
  });
}

function normalized(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function searchTerms() {
  return normalized(searchQuery).split(/\s+/).filter(Boolean);
}

function prepareSearch(story) {
  story.searchTitle = normalized(story.title);
  story.searchLocation = normalized(story.location);
  story.searchText = normalized([story.title, story.location, story.year, story.category, story.summary,
    Array.isArray(story.tags) ? story.tags.join(" ") : "", (story.documentaries || []).map((film) => film.title).join(" ")].join(" "));
}

function displayCount(n) {
  return n.toLocaleString("en-US");
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createStoryPopup(stories) {
  const popup = element("div", "multi-story-popup");
  popup.append(element("p", "multi-story-eyebrow", stories.length + (stories.length === 1 ? " story here" : " stories here")));
  const list = element("div", "multi-story-list");
  stories.forEach((story) => {
    const button = element("button", "story-popup-link");
    button.type = "button";
    const year = element("span", "popup-story-year", story.year);
    const title = element("span", "popup-story-title", story.title);
    if (hasFilm(story)) title.append(element("span", "popup-documentary-label", "▶ Documentary"));
    button.append(year, title, element("span", "popup-story-arrow", "→"));
    button.addEventListener("click", () => showStory(story));
    list.append(button);
  });
  popup.append(list);
  return popup;
}

function createMarkers() {
  const groups = new Map();
  for (const story of events) {
    prepareSearch(story);
    const lat = Number(story.lat);
    const lng = Number(story.lng);
    if (story.lat === null || story.lng === null || story.lat === "" || story.lng === "" ||
        !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const key = lat + "," + lng;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(story);
  }
  for (const stories of groups.values()) {
    const first = stories[0];
    const marker = L.marker([Number(first.lat), Number(first.lng)], {
      icon: makeStoryIcon(storyType(first), stories.some(hasFilm)),
      title: stories.length === 1 ? first.title : stories.length + " historical stories",
      keyboard: true
    });
    marker.storiesHere = stories;
    marker.on("click", () => {
      const matching = stories.filter((story) => story.isVisible);
      if (matching.length === 1) showStory(matching[0]);
    });
    stories.forEach((story) => { story.marker = marker; });
    eventMarkers.push(marker);
  }
}

async function loadEvents() {
  try {
    const response = await fetch("data/events.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load events.json (" + response.status + ")");
    events = await response.json();
    if (!Array.isArray(events)) throw new Error("events.json must contain an array.");

    // A missing or malformed documentary catalog must not break the history map.
    try {
      const videoResponse = await fetch("data/documentaries.json", { cache: "no-store" });
      if (!videoResponse.ok) throw new Error("Video catalog unavailable");
      attach(events, await videoResponse.json()).forEach((warning) => console.warn("Documentary catalog:", warning));
    } catch (error) {
      console.warn("Could not load documentary catalog:", error);
    }
    createMarkers();
    dataLoaded = true;
    updateVisibleEvents();
    fitStatewide();
  } catch (error) {
    console.error("Error loading historical events:", error);
    $("mapStatus").textContent = "Could not load the story database.";
    $("storyCount").textContent = "Unable to load stories";
    $("storyResults").replaceChildren(element("p", "empty-results", "Open the project with Live Server and confirm data/events.json is present."));
    $("documentaryCount").textContent = "Video catalog unavailable";
    $("fitResultsBtn").disabled = true;
    $("exploreBtn").disabled = true;
    $("surpriseBtn").disabled = true;
  }
}

function milesBetween(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function setActive(buttons, match) {
  buttons.forEach((button) => {
    const active = match(button);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function updateFilterLabels() {
  const active = Number(selectedMarkerType !== "All") + Number(selectedCategory !== "All") +
    Number(selectedRadius !== "all") + Number(documentariesOnly);
  $("activeFiltersLabel").textContent = active ? active + " active" : "All stories";
  $("clearSearchBtn").classList.toggle("hidden", !searchQuery);
}

function ranking(story, terms) {
  return terms.reduce((score, term) => score +
    (story.searchTitle.includes(term) ? 6 : 0) + (story.searchLocation.includes(term) ? 3 : 0), 0);
}

function updateVisibleEvents({ preserveLimit = false } = {}) {
  updateFilterLabels();
  if (!dataLoaded) return;
  map.closePopup();
  const terms = searchTerms();
  for (const story of events) {
    if (userLat !== null && story.marker) story.distance = milesBetween(userLat, userLng, Number(story.lat), Number(story.lng));
    const within = selectedRadius === "all" || (story.distance !== undefined && story.distance <= selectedRadius);
    story.isVisible = Boolean(story.marker && within &&
      (selectedCategory === "All" || story.category === selectedCategory ||
        (selectedCategory === "Native American History" && story.category === "Indigenous History")) &&
      (selectedMarkerType === "All" || storyType(story) === selectedMarkerType ||
        (selectedMarkerType === "history" && storyType(story) === "native")) &&
      (!documentariesOnly || hasFilm(story)) &&
      terms.every((term) => story.searchText.includes(term)));
  }

  for (const marker of eventMarkers) {
    const matches = marker.storiesHere.filter((story) => story.isVisible);
    if (!matches.length) {
      if (marker.activeGroup) marker.activeGroup.removeLayer(marker);
      marker.activeGroup = null;
      continue;
    }
    if (matches.length > 1 && !marker.getPopup()) {
      marker.bindPopup(() => createStoryPopup(marker.storiesHere.filter((story) => story.isVisible)));
    } else if (matches.length === 1 && marker.getPopup()) {
      marker.unbindPopup();
    }
    const type = storyType(matches[0]);
    const video = matches.some(hasFilm);
    if (marker.visibleStoryType !== type || marker.visibleDocumentary !== video) {
      marker.setIcon(makeStoryIcon(type, video));
      marker.visibleStoryType = type;
      marker.visibleDocumentary = video;
    }
    const group = video ? documentaryPins : storyClusters;
    if (marker.activeGroup !== group) {
      if (marker.activeGroup) marker.activeGroup.removeLayer(marker);
      marker.setZIndexOffset(video ? 1500 : 0);
      group.addLayer(marker);
      marker.activeGroup = group;
    }
  }
  if (typeof storyClusters.refreshClusters === "function") storyClusters.refreshClusters();

  visibleStories = events.filter((story) => story.isVisible);
  visibleStories.sort((a, b) => {
    if (terms.length) {
      const relevance = ranking(b, terms) - ranking(a, terms);
      if (relevance) return relevance;
    }
    if (userLat !== null) return a.distance - b.distance;
    return Number(hasFilm(b)) - Number(hasFilm(a));
  });

  if (currentStory && !currentStory.isVisible) closeStory(false);
  else if (currentStory) showStoryDistance(currentStory);

  const count = visibleStories.length;
  const films = visibleStories.filter(hasFilm).length;
  const totalFilms = events.filter(hasFilm).length;
  $("documentaryCount").textContent = totalFilms ? displayCount(films) + (films === 1 ? " matching story with video" : " matching stories with video") : "No documentaries linked yet";
  $("storyCount").textContent = count
    ? displayCount(count) + (count === 1 ? " matching story" : " matching stories")
    : "No matching stories";
  $("resultCountBadge").textContent = displayCount(count);
  $("mapStatus").textContent = count
    ? displayCount(count) + (count === 1 ? " story" : " stories") + (selectedRadius === "all" ? " across Wisconsin" : " within " + selectedRadius + " mi")
    : "Try a different search or reset the filters.";
  $("fitResultsBtn").disabled = count === 0;
  $("surpriseBtn").disabled = count === 0;
  $("exploreBtn").disabled = count === 0;

  if (!preserveLimit) resultLimit = RESULTS_PAGE;
  renderResults();
  updateClosestStory();
}

function renderResults() {
  const list = $("storyResults");
  list.replaceChildren();
  if (!visibleStories.length) {
    list.append(element("p", "empty-results", "No stories match your filters. Search a different place or use Reset to see all Wisconsin stories."));
  }
  for (const story of visibleStories.slice(0, resultLimit)) {
    const button = element("button", "result-card");
    button.type = "button";
    button.setAttribute("aria-current", String(story === currentStory));

    const symbol = element("span", "result-symbol " + storyType(story) + (hasFilm(story) ? " video" : ""), hasFilm(story) ? "▶" : "?");
    symbol.setAttribute("aria-hidden", "true");
    const text = element("span", "result-text");
    text.append(element("span", "result-title", story.title));
    const details = [story.year, story.location];
    if (story.distance !== undefined) details.push(story.distance.toFixed(1) + " mi away");
    text.append(element("span", "result-meta", details.filter(Boolean).join(" · ")));
    if (hasFilm(story)) text.append(element("span", "result-video", "WHHW documentary"));
    button.append(symbol, text);
    if (story.image) {
      const img = element("img", "result-image");
      img.src = story.image;
      img.alt = "";
      img.loading = "lazy";
      img.addEventListener("error", () => img.remove());
      button.append(img);
    } else {
      const arrow = element("span", "result-arrow", "›");
      arrow.setAttribute("aria-hidden", "true");
      button.append(arrow);
    }
    button.addEventListener("click", () => selectStory(story, 14));
    list.append(button);
  }

  const more = $("moreResultsBtn");
  const remaining = visibleStories.length - resultLimit;
  more.classList.toggle("hidden", remaining <= 0);
  more.textContent = "Show " + Math.min(RESULTS_PAGE, Math.max(0, remaining)) + " more stories";
}

function updateClosestStory() {
  const card = $("closestStory");
  if (userLat === null || !visibleStories.length) {
    card.classList.add("hidden");
    return;
  }
  const closest = visibleStories.reduce((a, b) => a.distance < b.distance ? a : b);
  $("closestTitle").textContent = closest.title;
  $("closestDistance").textContent = closest.distance.toFixed(1) + " miles away";
  $("closestStoryBtn").onclick = () => selectStory(closest, 15);
  card.classList.remove("hidden");
}

function updateRadiusCircle() {
  if (radiusCircle) {
    map.removeLayer(radiusCircle);
    radiusCircle = null;
  }
  if (userLat === null || selectedRadius === "all") return;
  radiusCircle = L.circle([userLat, userLng], {
    radius: selectedRadius * 1609.344, weight: 2, color: "#347aa6", opacity: .7, fillOpacity: .08, interactive: false
  }).addTo(map);
}

function fitStatewide() {
  if (!eventMarkers.length) {
    map.setView(STATE_CENTER, 7, { animate: false });
    return;
  }
  map.fitBounds(eventMarkers.map((marker) => marker.getLatLng()), {
    padding: [28, 28], maxZoom: 7, animate: false
  });
}

function fitVisibleStories() {
  if (!visibleStories.length) return;
  map.closePopup();
  if (selectedRadius !== "all" && radiusCircle) {
    map.fitBounds(radiusCircle.getBounds(), { padding: [30, 30], animate: !reducedMotion.matches });
    return;
  }
  if (visibleStories.length === 1) {
    const story = visibleStories[0];
    map.setView([Number(story.lat), Number(story.lng)], 14, { animate: !reducedMotion.matches });
    return;
  }
  map.fitBounds(visibleStories.map((story) => [Number(story.lat), Number(story.lng)]), {
    padding: [35, 35], maxZoom: 13, animate: !reducedMotion.matches
  });
}

function clearDocumentaries() {
  $("documentaryList").replaceChildren();
  $("storyDocumentaries").hidden = true;
}

function renderDocumentaries(story) {
  clearDocumentaries();
  if (!hasFilm(story)) return;
  for (const film of story.documentaries) {
    const card = element("article", "documentary-card");
    const heading = element("div", "documentary-card-heading");
    heading.append(element("p", "documentary-eyebrow", "WHHW DOCUMENTARY"), element("h4", "", film.title));
    card.append(heading);

    if (film.links.youtube) {
      const player = element("div", "documentary-player documentary-player-" + film.format);
      const thumbnail = element("img", "documentary-thumbnail");
      thumbnail.src = "https://i.ytimg.com/vi/" + film.links.youtube.embed.split("/").pop() + "/hqdefault.jpg";
      thumbnail.alt = "";
      thumbnail.referrerPolicy = "strict-origin-when-cross-origin";
      thumbnail.addEventListener("error", () => thumbnail.remove());
      player.append(thumbnail);
      const play = element("button", "documentary-play", "Play documentary");
      play.type = "button";
      play.addEventListener("click", () => {
        const iframe = element("iframe");
        iframe.src = film.links.youtube.embed + "?autoplay=1&playsinline=1";
        iframe.title = film.title + " — YouTube video";
        iframe.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        iframe.allowFullscreen = true;
        player.classList.add("is-playing");
        player.replaceChildren(iframe);
        iframe.focus();
      });
      player.append(play);
      card.append(player);
    }

    const links = element("div", "documentary-links");
    for (const platform of Object.keys(platforms)) {
      if (!film.links[platform]) continue;
      const link = element("a", "documentary-platform-link", "Watch on " + platforms[platform] + " ↗");
      link.href = film.links[platform].url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      links.append(link);
    }
    card.append(links);
    $("documentaryList").append(card);
  }
  $("storyDocumentaries").hidden = false;
}

function refreshMapSize(story = null) {
  requestAnimationFrame(() => {
    map.invalidateSize({ pan: false, animate: false });
    if (story && !mobileLayout.matches && currentStory === story) {
      map.panTo([Number(story.lat), Number(story.lng)], { animate: false });
    }
  });
}

function showStoryDistance(story) {
  $("storyDistance").textContent = story.distance !== undefined ? story.distance.toFixed(1) + " miles away" : "";
}

function showStory(story) {
  map.closePopup();
  currentStory = story;
  $("storyCategory").textContent = story.category || "History";
  $("storyTitle").textContent = story.title;
  $("storyYear").textContent = story.year;
  $("storyLocation").textContent = story.location || "";
  showStoryDistance(story);

  const image = $("storyImage");
  if (story.image) {
    image.src = story.image;
    image.alt = story.imageAlt || story.title;
    $("storyImageCredit").textContent = story.imageCredit ? "Photo: " + story.imageCredit : "";
    $("storyImageWrap").classList.remove("hidden");
  } else {
    image.removeAttribute("src");
    image.alt = "";
    $("storyImageCredit").textContent = "";
    $("storyImageWrap").classList.add("hidden");
  }
  $("storySummary").textContent = story.summary;
  $("storySource").textContent = story.source || "";
  const sourceLink = $("storySourceLink");
  let safeSource = false;
  try {
    const url = new URL(story.sourceUrl);
    if (["https:", "http:"].includes(url.protocol)) {
      sourceLink.href = url.href;
      safeSource = true;
    }
  } catch { /* No usable source URL. */ }
  sourceLink.hidden = !safeSource;

  renderDocumentaries(story);
  const card = $("storyCard");
  card.classList.remove("hidden");
  $("mapContent").classList.add("has-story");
  card.scrollTop = 0;
  renderResults();
  refreshMapSize(story);

  if (mobileLayout.matches) {
    requestAnimationFrame(() => card.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" }));
  } else {
    card.focus({ preventScroll: true });
  }
}

function closeStory(refresh = true) {
  $("storyCard").classList.add("hidden");
  $("mapContent").classList.remove("has-story");
  currentStory = null;
  clearDocumentaries();
  if (refresh) renderResults();
  refreshMapSize();
}

function selectStory(story, zoom) {
  showStory(story);
  // Resize the map first; a side-by-side story drawer changes the map's width.
  requestAnimationFrame(() => {
    map.setView([Number(story.lat), Number(story.lng)], zoom, { animate: !reducedMotion.matches });
  });
}

const radiusButtons = document.querySelectorAll(".radius-btn");
const categoryButtons = document.querySelectorAll(".category-btn");
const storyTypeButtons = document.querySelectorAll(".story-type-btn");

radiusButtons.forEach((button) => button.addEventListener("click", () => {
  selectedRadius = button.dataset.radius === "all" ? "all" : Number(button.dataset.radius);
  setActive(radiusButtons, (candidate) => candidate === button);
  updateRadiusCircle();
  updateVisibleEvents();
  if (selectedRadius === "all") fitStatewide();
  else if (radiusCircle) map.fitBounds(radiusCircle.getBounds(), { padding: [30, 30], animate: !reducedMotion.matches });
}));

categoryButtons.forEach((button) => button.addEventListener("click", () => {
  selectedCategory = button.dataset.category;
  setActive(categoryButtons, (candidate) => candidate === button);
  updateVisibleEvents();
}));

storyTypeButtons.forEach((button) => button.addEventListener("click", () => {
  selectedMarkerType = button.dataset.markerType;
  setActive(storyTypeButtons, (candidate) => candidate === button);
  $("categoryGroup").hidden = selectedMarkerType === "sports";
  if (selectedMarkerType === "sports") {
    selectedCategory = "All";
    setActive(categoryButtons, (candidate) => candidate.dataset.category === "All");
  }
  updateVisibleEvents();
}));

$("documentaryFilterBtn").addEventListener("click", () => {
  documentariesOnly = !documentariesOnly;
  $("documentaryFilterBtn").setAttribute("aria-pressed", String(documentariesOnly));
  updateVisibleEvents();
});

$("storySearch").addEventListener("input", (event) => {
  searchQuery = event.target.value;
  updateVisibleEvents();
});
$("clearSearchBtn").addEventListener("click", () => {
  $("storySearch").value = "";
  searchQuery = "";
  updateVisibleEvents();
  $("storySearch").focus();
});
$("storySearch").addEventListener("keydown", (event) => {
  if (event.key === "Enter") fitVisibleStories();
});
$("resetFiltersBtn").addEventListener("click", () => {
  searchQuery = "";
  $("storySearch").value = "";
  selectedRadius = "all";
  selectedCategory = "All";
  selectedMarkerType = "All";
  documentariesOnly = false;
  $("categoryGroup").hidden = false;
  $("documentaryFilterBtn").setAttribute("aria-pressed", "false");
  setActive(radiusButtons, (button) => button.dataset.radius === "all");
  setActive(categoryButtons, (button) => button.dataset.category === "All");
  setActive(storyTypeButtons, (button) => button.dataset.markerType === "All");
  closeStory(false);
  updateRadiusCircle();
  updateVisibleEvents();
  requestAnimationFrame(fitStatewide);
});

$("moreResultsBtn").addEventListener("click", () => {
  resultLimit += RESULTS_PAGE;
  renderResults();
});
$("storyCloseBtn").addEventListener("click", () => closeStory());
$("storyImage").addEventListener("error", () => $("storyImageWrap").classList.add("hidden"));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && currentStory && document.activeElement?.id !== "storySearch") closeStory();
});

function randomVisibleStory() {
  return visibleStories[Math.floor(Math.random() * visibleStories.length)];
}
$("surpriseBtn").addEventListener("click", () => {
  const story = randomVisibleStory();
  if (story) selectStory(story, 14);
});
$("exploreBtn").addEventListener("click", () => {
  const story = randomVisibleStory();
  if (story) selectStory(story, 11);
});
$("fitResultsBtn").addEventListener("click", fitVisibleStories);

$("locationBtn").addEventListener("click", () => {
  if (!navigator.geolocation) {
    $("locationHint").textContent = "Location is not supported by this browser.";
    $("filterDetails").open = true;
    return;
  }
  const button = $("locationBtn");
  button.disabled = true;
  $("locationBtnLabel").textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition((position) => {
    userLat = position.coords.latitude;
    userLng = position.coords.longitude;
    button.disabled = false;
    $("locationBtnLabel").textContent = "Location found";
    radiusButtons.forEach((radius) => radius.disabled = false);
    $("locationHint").textContent = "Location enabled. Choose a distance.";
    if (userMarker) map.removeLayer(userMarker);
    userMarker = L.circleMarker([userLat, userLng], {
      radius: 8, color: "#fff", fillColor: "#397db2", weight: 3, fillOpacity: 1
    }).addTo(map).bindPopup("You are here");
    updateRadiusCircle();
    updateVisibleEvents();
    if (radiusCircle) map.fitBounds(radiusCircle.getBounds(), { padding: [30, 30] });
    else map.setView([userLat, userLng], 13, { animate: !reducedMotion.matches });
  }, (error) => {
    button.disabled = false;
    $("locationBtnLabel").textContent = "Use my location";
    $("locationHint").textContent = error.code === 1 ? "Location permission was denied." :
      error.code === 3 ? "Location request timed out." : "Your location could not be determined.";
    $("filterDetails").open = true;
  }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
});

if (mobileLayout.matches) $("filterDetails").open = false;
mobileLayout.addEventListener("change", () => {
  $("filterDetails").open = !mobileLayout.matches;
  refreshMapSize(currentStory);
});
$("fitResultsBtn").disabled = true;
$("surpriseBtn").disabled = true;
$("exploreBtn").disabled = true;
loadEvents();
