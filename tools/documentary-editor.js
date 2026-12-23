"use strict";

const $ = (id) => document.getElementById(id);
const { platforms, parseLink, storyKey, attach } = WHHWDocumentaries;
let stories = [];
let catalog = [];
let editing = -1;
let dirty = false;

function status(message, error = false) {
  $("editorStatus").textContent = message;
  $("editorStatus").dataset.error = String(error);
}

function renderStories(preferred = "") {
  const term = $("searchStory").value.toLowerCase().trim();
  const current = preferred || $("storySelect").value;
  const matching = stories.map((story, index) => ({story, index})).filter(({story}) =>
    (story.title + " " + story.location + " " + story.year).toLowerCase().includes(term));
  $("storySelect").replaceChildren();
  matching.forEach(({story, index}) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = story.title + " — " + story.location + " (" + story.year + ")";
    $("storySelect").append(option);
  });
  $("storySelect").selectedIndex = -1;
  if (matching.some(({index}) => String(index) === current)) $("storySelect").value = current;
  $("resultCount").textContent = matching.length + " matching stories";
}

function resetForm() {
  editing = -1;
  $("catalogForm").reset();
  $("searchStory").value = "";
  renderStories();
  $("formTitle").textContent = "Add a documentary";
  $("saveEntry").textContent = "Add to catalog";
  $("cancelEdit").hidden = true;
}

function renderCatalog() {
  const list = $("entryList");
  list.replaceChildren();
  if (!catalog.length) {
    const empty = document.createElement("p");
    empty.className = "editor-hint";
    empty.textContent = "No documentaries yet.";
    list.append(empty);
  }
  catalog.forEach((entry, index) => {
    const row = document.createElement("div");
    row.className = "entry-row";
    const details = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = entry.title || entry.storyTitle || "Invalid catalog entry";
    const meta = document.createElement("p");
    meta.className = "editor-hint";
    meta.textContent = [entry.storyTitle, entry.storyLocation, entry.storyYear,
      Object.keys(platforms).filter((p) => parseLink(p, entry.links?.[p])).map((p) => platforms[p]).join(", ")].filter(Boolean).join(" · ");
    details.append(title, meta);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "editor-action";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => {
      editing = index;
      const match = stories.findIndex((story) => storyKey(story) === storyKey({
        title: entry.storyTitle, location: entry.storyLocation, year: entry.storyYear
      }));
      $("searchStory").value = "";
      renderStories(match < 0 ? "" : String(match));
      if (match < 0) $("storySelect").selectedIndex = -1;
      $("filmTitle").value = entry.title || "";
      for (const platform of Object.keys(platforms)) $(platform).value = entry.links?.[platform] || "";
      $("format").value = entry.format === "landscape" ? "landscape" : "portrait";
      $("formTitle").textContent = "Edit documentary";
      $("saveEntry").textContent = "Update catalog entry";
      $("cancelEdit").hidden = false;
      status(match < 0 ? "This entry has no matching story. Select the correct story before saving." : "Editing catalog entry.", match < 0);
      $("formTitle").scrollIntoView({behavior: "smooth", block: "start"});
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "editor-action";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      if (!confirm("Remove this documentary from the catalog?")) return;
      catalog.splice(index, 1);
      dirty = true;
      resetForm();
      renderCatalog();
      status("Removed in this tab. Download the catalog to save your changes.");
    });
    row.append(details, edit, remove);
    list.append(row);
  });
}

$("searchStory").addEventListener("input", () => renderStories());
$("cancelEdit").addEventListener("click", () => { resetForm(); status("Edit canceled."); });

$("catalogForm").addEventListener("submit", (event) => {
  event.preventDefault();
  if ($("storySelect").selectedIndex < 0) {
    status("Select a map story first.", true);
    return;
  }
  const story = stories[Number($("storySelect").value)];
  if (!story) return;
  const links = {};
  for (const platform of Object.keys(platforms)) {
    const input = $(platform).value.trim();
    if (!input) continue;
    if (!parseLink(platform, input)) {
      status("Enter a direct " + platforms[platform] + " video URL.", true);
      $(platform).focus();
      return;
    }
    links[platform] = input;
  }
  if (!Object.keys(links).length) {
    status("Add at least one video URL.", true);
    return;
  }
  const entry = {
    storyTitle: story.title,
    storyLocation: story.location,
    storyYear: story.year,
    title: $("filmTitle").value.trim() || story.title,
    format: $("format").value,
    links
  };
  if (editing >= 0) catalog[editing] = entry;
  else catalog.push(entry);
  dirty = true;
  resetForm();
  renderCatalog();
  status("Catalog updated in this tab. Download the file when finished.");
});

$("downloadCatalog").addEventListener("click", () => {
  const warnings = attach(stories, catalog);
  if (warnings.length && !confirm("Some catalog entries do not match exactly one story or have no usable link. Download anyway?")) return;
  const blob = new Blob([JSON.stringify(catalog, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "documentaries.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  dirty = false;
  status("Download started. Replace data/documentaries.json with the downloaded file.");
});

window.addEventListener("beforeunload", (event) => {
  if (dirty) { event.preventDefault(); event.returnValue = ""; }
});

(async () => {
  try {
    const [eventsResponse, catalogResponse] = await Promise.all([
      fetch("../data/events.json", {cache: "no-store"}),
      fetch("../data/documentaries.json", {cache: "no-store"})
    ]);
    if (!eventsResponse.ok || !catalogResponse.ok) throw new Error("Could not load the project JSON files.");
    stories = await eventsResponse.json();
    catalog = await catalogResponse.json();
    if (!Array.isArray(stories) || !Array.isArray(catalog) ||
        catalog.some((entry) => !entry || typeof entry !== "object")) throw new Error("Invalid project JSON.");
    renderStories();
    renderCatalog();
    $("searchStory").disabled = false;
    $("storySelect").disabled = false;
    $("saveEntry").disabled = false;
    $("downloadCatalog").disabled = false;
    const warnings = attach(stories, catalog);
    if (warnings.length) status(warnings.join(" "), true);
  } catch (error) {
    status("Could not open catalog. Start a local web server from the project root, then reload this page. " + error.message, true);
    $("resultCount").textContent = "Stories unavailable";
  }
})();
