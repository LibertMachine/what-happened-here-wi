/* Change these settings if WHHW moves to a dedicated map tile provider.
   OpenStreetMap's community tile service is intended for modest usage.
   See https://operations.osmfoundation.org/policies/tiles/ before deployment. */
window.WHHWMapConfig = {
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
  maxNativeZoom: 19
};
