// ZAP httpsender script (ECMAScript : Graal.js), loaded after the anonymous OpenAPI import.
// Signs every later request in as the fixture agent or staff user. ZAP's replacer rules did
// not send the Cookie header, so the scan of 29 Dec 2026 ran signed out.
// Also adds a fresh X-Geo so location fixes stay within LOCATION_MAX_AGE_SECONDS (default 300 s).
// Coordinates match LOAD_GEO_COORDS in load/auth.mjs.
var System = Java.type("java.lang.System");
var port = System.getenv("RUDRA_ZAP_PORT");
// One run scans one surface, so there is a single session cookie.
var cookie = System.getenv("RUDRA_ZAP_COOKIE");
// The app, field, SDK and onboarding runs use a bearer token instead. login.mjs replaces it
// every few minutes, so read the file on each request.
var tokenFile = System.getenv("RUDRA_ZAP_TOKEN_FILE");
var Files = Java.type("java.nio.file.Files");
var Paths = Java.type("java.nio.file.Paths");
var surfaces = {
  "api.v2.localhost": {
    origin: "https://portal.v2.localhost:" + port,
    marker: "portal",
    geo: true,
  },
  "admin-api.v2.localhost": {
    origin: "https://admin.v2.localhost:" + port,
    marker: "admin",
    geo: false,
  },
  "sales.v2.localhost": {
    origin: "https://sales.v2.localhost:" + port,
    marker: "sales",
    geo: true,
  },
};

var lastToken = "";
function bearerToken() {
  // The file can be missing for a moment while login.mjs replaces it; the previous token still works.
  try {
    lastToken = String(Files.readString(Paths.get(tokenFile))).trim() || lastToken;
  } catch (error) {
    if (!lastToken) throw error;
  }
  return lastToken;
}

function sendingRequest(msg) {
  var header = msg.getRequestHeader();
  var uri = header.getURI();
  if (uri === null || String(uri.getScheme()) !== "https") return;
  var surface = surfaces[String(uri.getHost())];
  if (!surface) return;
  if (tokenFile) {
    if (String(uri.getPath()).indexOf("/partner/") !== 0)
      header.setHeader("Authorization", "Bearer " + bearerToken());
  } else {
    header.setHeader("Cookie", cookie);
    header.setHeader("Origin", surface.origin);
    header.setHeader("X-Requested-With", surface.marker);
  }
  if (surface.geo)
    header.setHeader("X-Geo", "12.9716,77.5946,10," + Math.floor(Date.now()) + ",precise,real");
}

function responseReceived() {}
