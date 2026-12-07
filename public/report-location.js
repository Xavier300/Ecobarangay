// Generated from mobile/src/shared/reportMap.ts; run node scripts/sync-report-map.mjs.
(function(root) { const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canPreviewReportMap = canPreviewReportMap;
exports.validReportCoordinates = validReportCoordinates;
exports.validateReportLocation = validateReportLocation;
function configuredKey(value) {
    return typeof value === "string" && !!value.trim() && !value.startsWith("process.env.");
}
function canPreviewReportMap(platform, isExpoGo, config) {
    if (platform === "ios")
        return true; // The default provider is Apple Maps.
    if (platform !== "android")
        return false;
    if (isExpoGo)
        return true; // Expo Go supplies its own native Maps configuration.
    if (configuredKey(config?.android?.config?.googleMaps?.apiKey))
        return true;
    return !!config?.plugins?.some((plugin) => {
        if (!Array.isArray(plugin) || plugin[0] !== "react-native-maps")
            return false;
        const options = plugin[1];
        return (typeof options === "object" &&
            options !== null &&
            "androidGoogleMapsApiKey" in options &&
            configuredKey(options.androidGoogleMapsApiKey));
    });
}
function validReportCoordinates(latitude, longitude) {
    return (Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180 &&
        !(latitude === 0 && longitude === 0));
}
function validateReportLocation(latitude, longitude) {
    if (latitude === null && longitude === null)
        return; // A manual landmark is still supported.
    if (latitude === null || longitude === null || !validReportCoordinates(latitude, longitude)) {
        throw new Error("Attach a valid incident location, or use a street or landmark without GPS.");
    }
}

root.EBReportLocation = exports;
})(typeof window === "undefined" ? globalThis : window);
