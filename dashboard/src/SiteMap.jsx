import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { LocateFixed, Map as MapIcon } from "lucide-react";
import "leaflet/dist/leaflet.css";
import { states, Panel } from "./ui";
import atlag from "../../contracts/fixtures/atlag.json";

const osmTiles = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const osmCredit = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';

function markerState(site) {
  if (site.health !== "ONLINE") return site.health;
  return site.staleReading ? "STALE" : site.latest?.state ?? "UNKNOWN";
}

function useAtlagMap(enabled) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const tilesRef = useRef(null);
  const [mapFailed, setMapFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    setMapFailed(false);
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const map = L.map(container.current, {
      fadeAnimation: animate,
      zoomAnimation: animate,
      markerZoomAnimation: animate,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
    }).setView(atlag.center, 16);
    mapRef.current = map;
    L.control.attribution({ prefix: false }).addTo(map);
    const tiles = L.tileLayer(osmTiles, { attribution: osmCredit, maxZoom: 19, updateWhenIdle: true });
    tilesRef.current = tiles;
    tiles.on("tileerror", () => setMapFailed(true));
    tiles.addTo(map);
    L.control.zoom({ position: "topleft" }).addTo(map);
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      tiles.off("tileerror");
      tilesRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, [enabled]);
  function retry() {
    setMapFailed(false);
    tilesRef.current?.redraw();
  }
  return { container, mapRef, mapFailed, retry };
}

export function SiteCoordinates() {
  const { container, mapRef, mapFailed, retry } = useAtlagMap(true);
  const [point, setPoint] = useState({ lat: "", lon: "" });
  useEffect(() => {
    const map = mapRef.current;
    function choose({ latlng }) {
      const { lat, lng } = latlng.wrap();
      setPoint({ lat: lat.toFixed(6), lon: lng.toFixed(6) });
    }
    map.on("click", choose);
    return () => { map.off("click", choose); };
  }, [mapRef]);
  useEffect(() => {
    if (!point.lat || !point.lon || Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180) return;
    const map = mapRef.current;
    const position = [Number(point.lat), Number(point.lon)];
    const pin = L.circleMarker(position, {
      radius: 9, color: "white", weight: 3, fillOpacity: 1, fillColor: "#0f66ae", interactive: false,
    }).addTo(map);
    return () => { pin.remove(); };
  }, [point, mapRef]);
  function showPoint() {
    if (!point.lat || !point.lon || Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180) return;
    const position = [Number(point.lat), Number(point.lon)];
    const map = mapRef.current;
    if (!map.getBounds().contains(position)) map.panTo(position, { animate: false });
  }
  return <>
    <div className="full map-panel">
      <p id="location-instructions">Tap the map or enter coordinates below. The blue pin marks the proposed site.</p>
      <div className="map-frame">
        <div ref={container} className="leaflet-map site-picker-map" aria-label="Choose simulated site"
          aria-describedby="location-instructions" />
        <div className="map-views">
          <button type="button" onClick={() => mapRef.current.setView(atlag.center, 16, { animate: false })}>
            <LocateFixed size={16} /> Atlag
          </button>
        </div>
        {mapFailed && <p className="map-notice" role="status">Map incomplete. You can still enter coordinates.
          <button type="button" onClick={retry}>Retry map</button>
        </p>}
      </div>
    </div>
    {[["lat","Latitude",90],["lon","Longitude",180]].map(([name,label,max]) =>
      <label key={name}>{label}<input name={name} type="number" step="any" min={-max} max={max} required
        value={point[name]} onBlur={showPoint} onChange={event => setPoint({ ...point, [name]: event.target.value })} /></label>)}
  </>;
}

export function SiteMap({ sites }) {
  const hasSites = sites.length > 0;
  const { container, mapRef, mapFailed, retry } = useAtlagMap(hasSites);
  const reset = useRef(null);
  const [outside, setOutside] = useState(0);
  // Keep keyboard focus and zoom when a refresh only changes ages or timestamps.
  const markerData = JSON.stringify(sites.map(s => ({
    name: s.name, point: s.point, code: markerState(s), href: s.href ?? "#detail/" + (s.route ?? s.dep), node: s.node ?? s.latest.node_id,
  })));
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = JSON.parse(markerData);
    const pins = L.layerGroup().addTo(map);
    reset.current = () => map.fitBounds(markers.map(s => s.point), {
      animate: false, maxZoom: 17, paddingTopLeft: [65, 78], paddingBottomRight: [35, 70],
    });
    const countOutside = () => {
      const bounds = map.getBounds();
      setOutside(markers.filter(s => !bounds.contains(s.point)).length);
    };
    map.on("moveend", countOutside);
    countOutside();
    const groups = new Map();
    for (const marker of markers) {
      const key = marker.point.join(",");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(marker);
    }
    groups.forEach((group) => {
      const [s] = group;
      const code = group.length === 1 ? s.code : "UNKNOWN";
      const [label] = states[code];
      const title = group.length === 1 ? s.name + " · " + label : group.length + " simulated sites at this location";
      const marker = L.marker(s.point, {
        title,
        alt: title,
        icon: L.divIcon({
          className: "site-pin " + code,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
          html: '<span class="pin-shape" aria-hidden="true"></span>',
        }),
      }).addTo(pins);
      const tooltip = document.createElement("span");
      tooltip.textContent = group.length === 1 ? s.node : group.length + " sites";
      marker.bindTooltip(tooltip, {
        direction: "bottom",
        offset: [0, 14],
        permanent: true,
        opacity: 1,
        className: "site-label",
      });
      let openSite = () => { location.hash = s.href; };
      if (group.length > 1) {
        const links = document.createElement("div");
        for (const site of group) {
          const link = document.createElement("a");
          link.href = site.href;
          link.textContent = site.node + " · " + site.name;
          links.append(link, document.createElement("br"));
        }
        marker.bindPopup(links, { maxHeight: 180 });
        openSite = () => marker.openPopup();
      } else {
        marker.on("click", openSite);
      }
      marker.on("keydown", ({ originalEvent }) => {
        if (originalEvent.key === "Enter" || originalEvent.key === " ") {
          L.DomEvent.stop(originalEvent);
          openSite();
        }
      });
    });
    return () => {
      map.off("moveend", countOutside);
      reset.current = null;
      pins.remove();
    };
  }, [markerData]);
  return (
    <Panel
      title="Site map"
      icon={MapIcon}
      className="map-panel"
      aside={<a className="map-skip" href="#site-list" onClick={event => {
        event.preventDefault();
        document.getElementById("site-list").focus();
      }}>Skip map to site list</a>}
    >
      {sites.length ? (
        <div className="map-frame">
          <div
            ref={container}
            className="leaflet-map"
            role="region"
            aria-label="Simulated drainage monitoring sites"
          />
          <div className="map-views">
            <button onClick={() => mapRef.current?.setView(atlag.center, 16, { animate: false })}>
              <LocateFixed size={16} /> Atlag
            </button>
            <button aria-label="Fit all sites" onClick={() => reset.current?.()}>All sites</button>
          </div>
          {outside > 0 && <button className="map-outside" onClick={() => reset.current?.()}>
            {outside} {outside === 1 ? "site" : "sites"} outside view · Show all
          </button>}
          {mapFailed && (
            <p className="map-notice" role="status">
              Map unavailable or incomplete. Use the site list below.
              <button onClick={retry}>Retry map</button>
            </p>
          )}
        </div>
      ) : (
        <p className="empty">No active deployment.</p>
      )}
      <div className="legend">
        {[
          ...new Set([
            "NORMAL",
            "MAINTENANCE_ALERT",
            "WARNING",
            "CRITICAL",
            "OFFLINE",
            ...sites.map(markerState),
          ]),
        ].map((code) => {
          const [label, Icon] = states[code];
          return (
            <span key={code}>
              <Icon className={"symbol " + code} size={12} />
              {label}
            </span>
          );
        })}
      </div>
    </Panel>
  );
}
