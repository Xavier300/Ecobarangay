import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canPreviewReportMap,
  validReportCoordinates,
  validateReportLocation,
} from "./reportMap.ts";

test("installed Android builds cannot mount a native map without a configured key", () => {
  for (const config of [
    null,
    {},
    { plugins: ["react-native-maps"] },
    { plugins: [["react-native-maps", {}]] },
  ]) {
    assert.equal(canPreviewReportMap("android", false, config), false);
  }
  for (const key of ["", "   ", "process.env.YOUR_GOOGLE_MAPS_API_KEY"]) {
    assert.equal(
      canPreviewReportMap("android", false, {
        plugins: [["react-native-maps", { androidGoogleMapsApiKey: key }]],
      }),
      false,
    );
  }
});

test("configured Android maps, Expo Go and Apple Maps keep their preview", () => {
  assert.equal(
    canPreviewReportMap("android", false, {
      plugins: [["react-native-maps", { androidGoogleMapsApiKey: "test-map-key" }]],
    }),
    true,
  );
  assert.equal(
    canPreviewReportMap("android", false, {
      android: { config: { googleMaps: { apiKey: "test-map-key" } } },
    }),
    true,
  );
  assert.equal(canPreviewReportMap("android", true, null), true);
  assert.equal(canPreviewReportMap("ios", false, null), true);
  assert.equal(canPreviewReportMap("web", false, null), false);
});

test("GPS coordinates must be finite and within geographic bounds", () => {
  for (const pair of [
    [13.63, 124.16],
    [0, 124],
    [13, 0],
    [-90, -180],
    [90, 180],
  ]) {
    assert.equal(validReportCoordinates(...pair), true);
  }
  for (const pair of [
    [0, 0],
    [NaN, 124],
    [13, Infinity],
    [91, 124],
    [13, -181],
  ]) {
    assert.equal(validReportCoordinates(...pair), false);
  }
});

test("report submission permits manual landmarks and rejects incomplete or fabricated GPS", () => {
  validateReportLocation(null, null);
  validateReportLocation(13.6, 124.1);
  for (const pair of [
    [null, 124],
    [13, null],
    [0, 0],
    [NaN, 124],
    [13, Infinity],
    [91, 124],
  ]) {
    assert.throws(() => validateReportLocation(...pair), /valid incident location/);
  }
});
