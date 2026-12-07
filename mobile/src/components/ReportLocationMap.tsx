import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { parseReportMapMessage, reportMapHtml } from "../shared/reportMapHtml";

export function ReportLocationMap({
  latitude,
  longitude,
  onMove,
  onReady,
  onError,
}: {
  latitude: number;
  longitude: number;
  onMove: (latitude: number, longitude: number) => void;
  onReady: () => void;
  onError: () => void;
}) {
  const { styles } = useThemedStyles(createStyles);

  const webView = useRef<WebView>(null);
  const initialPoint = useRef({ latitude, longitude });
  const source = useMemo(
    () => ({ html: reportMapHtml(initialPoint.current.latitude, initialPoint.current.longitude) }),
    [],
  );
  const [pageLoaded, setPageLoaded] = useState(false);
  useEffect(() => {
    if (!pageLoaded) return;
    webView.current?.injectJavaScript(
      `window.setReportPin && window.setReportPin(${latitude},${longitude});true;`,
    );
  }, [latitude, longitude, pageLoaded]);

  if (Platform.OS === "web")
    return <Text>GPS coordinates captured. Open location in Maps to view them.</Text>;
  return (
    <View style={styles.frame}>
      <WebView
        ref={webView}
        source={source}
        style={styles.map}
        originWhitelist={["*"]}
        applicationNameForUserAgent="EcoBarangay/1.0"
        cacheEnabled
        mixedContentMode="never"
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        scrollEnabled={false}
        onShouldStartLoadWithRequest={(request) => {
          if (request.url === "about:blank" || request.url.startsWith("about:blank#")) return true;
          if (request.url === "https://www.openstreetmap.org/copyright") {
            void Linking.openURL(request.url).catch(() => undefined);
          }
          return false;
        }}
        onLoadEnd={() => setPageLoaded(true)}
        onError={onError}
        onRenderProcessGone={onError}
        onContentProcessDidTerminate={onError}
        onMessage={(event) => {
          const message = parseReportMapMessage(event.nativeEvent.data);
          if (message?.type === "ready") onReady();
          else if (message?.type === "error") onError();
          else if (message?.type === "pin") onMove(message.latitude, message.longitude);
        }}
      />
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors } = theme;
  return StyleSheet.create({
    frame: {
      height: 230,
      width: "100%",
      borderRadius: 16,
      overflow: "hidden",
      marginBottom: 12,
      backgroundColor: residentColors.surfaceSoft,
    },
    map: { flex: 1, backgroundColor: "transparent" },
  });
}
