import { leafletScript, leafletStyles } from "./leafletAssets";
import { validReportCoordinates } from "./reportMap";

export type ReportMapMessage =
  { type: "ready" | "error" } | { type: "pin"; latitude: number; longitude: number };

export function parseReportMapMessage(raw: string): ReportMapMessage | null {
  if (raw.length > 1000) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !("type" in value)) return null;
    if (value.type === "ready" || value.type === "error") return { type: value.type };
    if (
      value.type === "pin" &&
      "latitude" in value &&
      "longitude" in value &&
      typeof value.latitude === "number" &&
      typeof value.longitude === "number" &&
      validReportCoordinates(value.latitude, value.longitude)
    ) {
      return { type: "pin", latitude: value.latitude, longitude: value.longitude };
    }
  } catch {
    /* Ignore malformed messages from web content. */
  }
  return null;
}

export function reportMapHtml(latitude: number, longitude: number): string {
  if (!validReportCoordinates(latitude, longitude)) throw new Error("Invalid map coordinates.");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>${leafletStyles}
html,body,#map{height:100%;margin:0}body{background:#eaf4ec;font-family:Arial,sans-serif}.pin{background:#197544;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px #0006}.leaflet-control-attribution{font-size:10px}.error{padding:24px;font-size:14px;color:#164b2f}</style></head>
<body><div id="map"></div><script>
function send(value){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify(value));}
function mapFailed(){document.getElementById('map').innerHTML='<div class="error">Map unavailable. Your GPS coordinates are still attached. Use Open location in Maps below.</div>';send({type:'error'});}
</script><script>${leafletScript.replace(/<\/script/gi, "<\\/script")}</script><script>
if(window.L){
var map=L.map('map').setView([${latitude},${longitude}],17);
var tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
var ready=false;
tiles.on('tileload',function(){if(!ready){ready=true;send({type:'ready'});}});
tiles.on('tileerror',function(){if(!ready)send({type:'error'});});tiles.addTo(map);
var pin=L.marker([${latitude},${longitude}],{draggable:true,icon:L.divIcon({className:'pin',iconSize:[22,22],iconAnchor:[11,11]})}).addTo(map);
function choose(point){point=map.wrapLatLng(point);pin.setLatLng(point);send({type:'pin',latitude:point.lat,longitude:point.lng});}
map.on('click',function(e){choose(e.latlng);});pin.on('dragend',function(){choose(pin.getLatLng());});
window.setReportPin=function(lat,lng){pin.setLatLng([lat,lng]);map.panTo([lat,lng]);};
}
</script></body></html>`;
}
