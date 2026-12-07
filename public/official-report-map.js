(function (root) {
  "use strict";
  let cleanup = null;
  function dispose() {
    cleanup?.();
    cleanup = null;
  }
  function coordinate(value) {
    if (typeof value === "number") return value;
    // Postgres numeric can arrive as a decimal string. Empty/null/booleans are not zero.
    if (typeof value === "string" && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()))
      return Number(value);
    return NaN;
  }
  function render(host, report) {
    dispose();
    if (!host?.isConnected || !host.getClientRects().length) return;
    const section = document.createElement("section");
    section.className = "rep-location-section";
    section.setAttribute("aria-labelledby", "rep-location-heading");
    section.innerHTML = '<h4 id="rep-location-heading">Reported Incident Location</h4>';
    host.replaceChildren(section);
    const lat = coordinate(report.latitude),
      lng = coordinate(report.longitude);
    if (!root.EBReportLocation?.validReportCoordinates(lat, lng)) {
      const unavailable = document.createElement("p");
      unavailable.textContent = "Location not available";
      section.append(unavailable);
      return;
    }
    const canvas = document.createElement("div");
    canvas.className = "rep-location-map";
    canvas.setAttribute("aria-label", "Interactive map of the submitted incident location");
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.textContent = "Loading map…";
    const coordinates = document.createElement("p");
    coordinates.className = "rep-location-coordinates";
    coordinates.textContent = `Latitude: ${lat.toFixed(6)} · Longitude: ${lng.toFixed(6)}`;
    const disclosure = document.createElement("p");
    disclosure.textContent =
      "Resident-submitted location; verification is required. OpenStreetMap receives map-area and network requests when this map loads.";
    const actions = document.createElement("div");
    actions.className = "rep-location-actions";
    const link = document.createElement("a");
    link.textContent = "Open in Google Maps";
    link.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "a-btn";
    retry.textContent = "Retry map tiles";
    retry.hidden = true;
    actions.append(link, retry);
    section.append(canvas, status, coordinates, actions, disclosure);
    if (!root.L) {
      status.textContent =
        "Map unavailable. Reload this page or open the submitted location in Google Maps.";
      return;
    }
    let map,
      observer,
      frame,
      timer,
      loaded = false;
    cleanup = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      observer?.disconnect();
      map?.remove();
      retry.onclick = null;
    };
    function slow() {
      status.textContent =
        "Map tiles unavailable or slow. The red pin and coordinates still show the submitted location. Retry or open in Google Maps.";
      retry.hidden = false;
    }
    try {
      map = root.L.map(canvas, { scrollWheelZoom: false }).setView([lat, lng], 17);
      const tiles = root.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        referrerPolicy: "strict-origin-when-cross-origin",
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      });
      timer = setTimeout(slow, 15000);
      tiles.on("tileload", () => {
        loaded = true;
        clearTimeout(timer);
        status.textContent = "Map loaded. Use + / − to zoom; drag to pan.";
        retry.hidden = true;
      });
      tiles.on("tileerror", () => {
        if (!loaded) slow();
      });
      tiles.addTo(map);
      const icon = root.L.divIcon({
        className: "rep-location-pin",
        iconSize: [32, 42],
        iconAnchor: [16, 42],
        popupAnchor: [0, -38],
        html: '<svg viewBox="0 0 32 42" aria-hidden="true"><path d="M16 41C12 34 1 24 1 16a15 15 0 0 1 30 0c0 8-11 18-15 25Z" fill="#dc2626" stroke="white" stroke-width="2"/><circle cx="16" cy="16" r="5" fill="white"/></svg>',
      });
      const popup = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = "Reported Illegal Dumping Location";
      popup.append(title);
      for (const text of [`Latitude: ${lat.toFixed(6)}`, `Longitude: ${lng.toFixed(6)}`]) {
        const line = document.createElement("div");
        line.textContent = text;
        popup.append(line);
      }
      root.L.marker([lat, lng], {
        icon,
        title: "Reported Illegal Dumping Location",
        alt: "Red incident location pin",
        keyboard: true,
      })
        .addTo(map)
        .bindPopup(popup, { maxWidth: 220 });
      function resize() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
      }
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
      resize();
      retry.onclick = () => {
        loaded = false;
        retry.hidden = true;
        status.textContent = "Retrying map tiles…";
        clearTimeout(timer);
        timer = setTimeout(slow, 15000);
        tiles.redraw();
        resize();
      };
    } catch (_) {
      dispose();
      status.textContent =
        "Map unavailable. The submitted coordinates and Google Maps link are still available.";
    }
  }
  root.EBReportMap = { render, dispose };
  root.addEventListener("pagehide", dispose);
  document.addEventListener("eb:permissions", () => {
    if (
      root.officialCan &&
      !root.officialCan("reports.view") &&
      !root.officialCan("reports.manage")
    )
      root.closeReportModal?.();
  });
})(window);
