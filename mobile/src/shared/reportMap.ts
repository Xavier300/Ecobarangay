type MapConfig = {
  plugins?: readonly unknown[];
  android?: { config?: { googleMaps?: { apiKey?: string } } };
};

function configuredKey(value: unknown): boolean {
  return typeof value === "string" && !!value.trim() && !value.startsWith("process.env.");
}

export function canPreviewReportMap(
  platform: string,
  isExpoGo: boolean,
  config: MapConfig | null | undefined,
): boolean {
  if (platform === "ios") return true; // The default provider is Apple Maps.
  if (platform !== "android") return false;
  if (isExpoGo) return true; // Expo Go supplies its own native Maps configuration.
  if (configuredKey(config?.android?.config?.googleMaps?.apiKey)) return true;
  return !!config?.plugins?.some((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== "react-native-maps") return false;
    const options: unknown = plugin[1];
    return (
      typeof options === "object" &&
      options !== null &&
      "androidGoogleMapsApiKey" in options &&
      configuredKey(options.androidGoogleMapsApiKey)
    );
  });
}

export function validReportCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180 &&
    !(latitude === 0 && longitude === 0)
  );
}

export function validateReportLocation(latitude: number | null, longitude: number | null): void {
  if (latitude === null && longitude === null) return; // A manual landmark is still supported.
  if (latitude === null || longitude === null || !validReportCoordinates(latitude, longitude)) {
    throw new Error("Attach a valid incident location, or use a street or landmark without GPS.");
  }
}
