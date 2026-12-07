import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ReportLocationMap } from "../components/ReportLocationMap";
import {
  ChoiceChip,
  EcoCard,
  PrimaryButton,
  ScreenHeading,
  SectionTitle,
} from "../components/EcoUi";
import { saveResidentReport } from "../offline/actions";
import { firstLocationFix } from "../shared/locationFix";
import { validReportCoordinates } from "../shared/reportMap";

const wasteTypes = [
  { code: "Bio", label: "🌿 Bio" },
  { code: "Recyc", label: "♻️ Recyc" },
  { code: "Resid", label: "🗑️ Resid" },
  { code: "Spec", label: "☣️ Spec" },
];
const severities = ["Low", "Medium", "High"] as const;

export function ReportScreen({
  userId,
  onBack,
  onSubmitted,
  onRefresh,
  refreshing,
}: {
  userId: string;
  onBack: () => void;
  onSubmitted: () => Promise<void>;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
}) {
  const { styles, colors, residentColors } = useThemedStyles(createStyles);

  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [severity, setSeverity] = useState<(typeof severities)[number]>("Low");
  const [wasteType, setWasteType] = useState("Bio");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [needsSettings, setNeedsSettings] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapSlow, setMapSlow] = useState(false);
  const gpsRequest = useRef<AbortController | null>(null);
  const hasCoordinates =
    latitude != null && longitude != null && validReportCoordinates(latitude, longitude);
  const previewMap = Platform.OS !== "web";

  useEffect(() => () => gpsRequest.current?.abort(), []);
  useEffect(() => {
    if (!hasCoordinates || !previewMap || mapLoaded) return;
    const timer = setTimeout(() => setMapSlow(true), 15000);
    return () => clearTimeout(timer);
  }, [hasCoordinates, previewMap, mapLoaded, mapAttempt]);

  async function pickPhoto(source: "camera" | "library") {
    if (source === "camera") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Camera permission needed", "Allow camera access to take report evidence.");
        return;
      }
    }
    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!result.canceled) setPhoto(result.assets[0]);
  }

  async function useGps() {
    if (gpsRequest.current) return;
    const request = new AbortController();
    gpsRequest.current = request;
    setLocating(true);
    setGpsError("");
    setNeedsSettings(false);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (request.signal.aborted) return;
      if (!permission.granted) {
        setNeedsSettings(!permission.canAskAgain);
        throw new Error(
          "Allow location access for Expo Go (or EcoBarangay in an installed build), then try Use GPS again. You can also enter a landmark manually.",
        );
      }
      if (Platform.OS === "android") {
        // Android can offer to enable the network-assisted location provider.
        try {
          await Location.enableNetworkProviderAsync();
        } catch {
          /* Check services below. */
        }
      }
      if (request.signal.aborted) return;
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (request.signal.aborted) return;
      if (!servicesEnabled)
        throw new Error(
          "Phone location services are off. Turn on Location/GPS in your phone settings, then try again.",
        );
      const position = await firstLocationFix<Location.LocationObject>(
        (onLocation, onError) =>
          Location.watchPositionAsync(
            { accuracy: Location.Accuracy.High, distanceInterval: 0, timeInterval: 1000 },
            onLocation,
            onError,
          ),
        request.signal,
      );
      if (request.signal.aborted) return;
      const { latitude: lat, longitude: lng } = position.coords;
      if (!validReportCoordinates(lat, lng)) {
        throw new Error("GPS returned an invalid location. Please try again or enter a landmark.");
      }
      setLatitude(lat);
      setLongitude(lng);
      setGpsAccuracy(position.coords.accuracy);
      setLocation(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    } catch (cause) {
      if (!request.signal.aborted)
        setGpsError(cause instanceof Error ? cause.message : "Could not find your location.");
    } finally {
      if (gpsRequest.current === request) gpsRequest.current = null;
      if (!request.signal.aborted) setLocating(false);
    }
  }
  function movePin(lat: number, lng: number) {
    if (!validReportCoordinates(lat, lng)) return;
    setLatitude(lat);
    setLongitude(lng);
    setGpsAccuracy(null);
    setLocation(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
  }
  function retryMap() {
    setMapLoaded(false);
    setMapSlow(false);
    setMapAttempt((attempt) => attempt + 1);
  }
  async function openLocationSettings() {
    try {
      await Linking.openSettings();
    } catch {
      setGpsError("Open your phone settings and allow location access for Expo Go or EcoBarangay.");
    }
  }
  async function openMap() {
    if (latitude == null || longitude == null) return;
    try {
      await Linking.openURL(
        `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`,
      );
    } catch {
      setGpsError("Could not open Maps. Your selected coordinates are still saved in this report.");
    }
  }
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result = await saveResidentReport({
        userId,
        wasteType,
        severity,
        description,
        location,
        latitude,
        longitude,
        photo,
      });
      setPhoto(null);
      setLocation("");
      setLatitude(null);
      setLongitude(null);
      setGpsAccuracy(null);
      setGpsError("");
      setMapLoaded(false);
      setMapSlow(false);
      setDescription("");
      await onSubmitted();
      Alert.alert(
        result.queued ? "Report saved on this phone" : "Report submitted",
        result.queued
          ? "Your report and photo will sync when you reconnect and open the app. View pending items in Saved actions."
          : "Barangay personnel can now review your report. View its status in History.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit the report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.page}>
      <ScreenHeading title="Report Illegal Dumping" onBack={onBack} appearance="light" />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[colors.green]}
          />
        }
      >
        <SectionTitle appearance="light">🖼️ Photo Evidence</SectionTitle>
        <EcoCard style={styles.upload} appearance="light">
          <Text style={styles.uploadIcon}>📷</Text>
          <Text style={styles.uploadTitle}>
            {photo ? photo.fileName || "Photo selected" : "Upload Photo Evidence"}
          </Text>
          <Text style={styles.muted}>
            Take a photo or choose from gallery. CCTV footage may also be used as evidence.
          </Text>
          <View style={styles.row}>
            <ChoiceChip
              label="Take photo"
              selected={false}
              onPress={() => void pickPhoto("camera")}
              appearance="light"
            />
            <ChoiceChip
              label="Choose photo"
              selected={false}
              onPress={() => void pickPhoto("library")}
              appearance="light"
            />
          </View>
          {photo && <Image source={{ uri: photo.uri }} style={styles.preview} />}
        </EcoCard>

        <SectionTitle appearance="light">📍 Location (GPS Tagged)</SectionTitle>
        <EcoCard appearance="light">
          {previewMap && hasCoordinates && latitude != null && longitude != null ? (
            <ReportLocationMap
              key={mapAttempt}
              latitude={latitude}
              longitude={longitude}
              onMove={movePin}
              onReady={() => {
                setMapLoaded(true);
                setMapSlow(false);
              }}
              onError={() => {
                setMapLoaded(false);
                setMapSlow(true);
              }}
            />
          ) : (
            <View style={styles.mapPlaceholder}>
              <Text style={styles.mapPin}>📍</Text>
              <Text style={styles.muted}>
                {hasCoordinates
                  ? "GPS location captured. Your coordinates are attached to this report."
                  : "Tap Use GPS to tag your location"}
              </Text>
            </View>
          )}
          {previewMap && hasCoordinates && !mapLoaded && (
            <Text accessibilityRole="alert" style={styles.muted}>
              {mapSlow
                ? "Map tiles have not loaded. Check your internet connection and retry. Your report coordinates are saved even when the map is unavailable."
                : "Loading map... Your report coordinates are saved."}
            </Text>
          )}
          {previewMap && hasCoordinates && mapSlow && (
            <PrimaryButton label="Retry map" onPress={retryMap} secondary appearance="light" />
          )}
          <Text style={styles.mapHelp}>
            {latitude == null
              ? "You may enter a street or landmark instead."
              : previewMap
                ? "GPS starts at your phone's location. Drag the marker or tap where the dumping happened before submitting."
                : "You can submit this GPS tag or open the location in Maps."}
          </Text>
          <PrimaryButton
            label={locating ? "Finding location..." : "Use GPS"}
            onPress={useGps}
            disabled={locating || busy}
            secondary
            appearance="light"
          />
          {hasCoordinates && (
            <Text style={styles.muted}>
              Incident location attached: {latitude?.toFixed(6)}, {longitude?.toFixed(6)}
              {gpsAccuracy != null ? ` (accuracy about ${Math.round(gpsAccuracy)} m)` : ""}.
            </Text>
          )}
          {!!gpsError && (
            <Text accessibilityRole="alert" style={styles.error}>
              {gpsError}
            </Text>
          )}
          {needsSettings && (
            <PrimaryButton
              label="Open permission settings"
              onPress={openLocationSettings}
              secondary
              appearance="light"
            />
          )}
          {hasCoordinates && (
            <PrimaryButton
              label="Open location in Maps"
              onPress={openMap}
              secondary
              appearance="light"
            />
          )}
          <Text style={styles.label}>Street, landmark, or coordinates</Text>
          <TextInput
            value={location}
            onChangeText={setLocation}
            placeholder="Enter public place or landmark"
            placeholderTextColor={residentColors.muted}
            style={styles.input}
            maxLength={200}
          />
        </EcoCard>

        <SectionTitle appearance="light">⚠️ Severity Level</SectionTitle>
        <View style={styles.severityRow}>
          {severities.map((item) => (
            <ChoiceChip
              key={item}
              label={item}
              selected={severity === item}
              onPress={() => setSeverity(item)}
              appearance="light"
            />
          ))}
        </View>
        <SectionTitle appearance="light">📝 Description</SectionTitle>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Describe the incident... e.g. 'Large pile of mixed garbage near canal. Has been here for days.'"
          placeholderTextColor={residentColors.muted}
          multiline
          style={[styles.input, styles.description]}
        />
        <SectionTitle appearance="light">🌿 Waste Type</SectionTitle>
        <View style={styles.row}>
          {wasteTypes.map((item) => (
            <ChoiceChip
              key={item.code}
              label={item.label}
              selected={wasteType === item.code}
              onPress={() => setWasteType(item.code)}
              appearance="light"
            />
          ))}
        </View>
        <EcoCard style={styles.notice} appearance="light">
          <Text style={styles.noticeText}>
            Reports are accepted for public areas only: streets, open lots, and waterways. Avoid
            unnecessary photos of uninvolved people.
          </Text>
        </EcoCard>
        {!!error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        <PrimaryButton
          label={busy ? "Submitting..." : "🚨 Submit Report"}
          onPress={submit}
          disabled={busy || locating}
          appearance="light"
        />
      </ScrollView>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, residentColors } = theme;
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: "transparent" },
    content: { padding: 16, paddingBottom: 35 },
    upload: {
      alignItems: "center",
      borderColor: residentColors.border,
      backgroundColor: residentColors.surface,
      minHeight: 162,
      justifyContent: "center",
    },
    uploadIcon: { fontSize: 26 },
    uploadTitle: { color: residentColors.ink, fontSize: 15, fontWeight: "900", marginTop: 5 },
    muted: { color: residentColors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
    row: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      marginTop: 10,
      marginBottom: 12,
    },
    severityRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
    preview: { width: "100%", height: 180, borderRadius: 12, marginTop: 8 },
    mapPlaceholder: {
      height: 150,
      borderRadius: 24,
      backgroundColor: residentColors.surfaceSoft,
      borderWidth: 1,
      borderColor: residentColors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    mapPin: { fontSize: 26, marginBottom: 6 },
    mapHelp: { color: residentColors.green, fontSize: 12, lineHeight: 18, marginBottom: 10 },
    label: {
      color: residentColors.ink,
      fontSize: 12,
      fontWeight: "800",
      marginTop: 13,
      marginBottom: 8,
    },
    input: {
      borderWidth: 1,
      borderColor: residentColors.border,
      borderRadius: 12,
      minHeight: 48,
      paddingHorizontal: 13,
      paddingVertical: 10,
      color: residentColors.ink,
      backgroundColor: residentColors.surface,
    },
    description: { minHeight: 110, textAlignVertical: "top", marginBottom: 16 },
    notice: {
      backgroundColor: residentColors.greenSoft,
      borderColor: residentColors.border,
      marginTop: 5,
    },
    noticeText: { color: residentColors.muted, fontSize: 12, lineHeight: 19 },
    error: {
      color: colors.danger,
      backgroundColor: colors.dangerSurface,
      padding: 12,
      borderRadius: 10,
      marginBottom: 10,
    },
  });
}
