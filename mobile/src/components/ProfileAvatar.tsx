import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useEffect, useState } from "react";
import { AppState, Image, StyleSheet, Text, View } from "react-native";
import { profilePhotoUrl } from "../services/profilePhoto";

export function ProfileAvatar({
  name,
  path,
  size = 70,
}: {
  name: string | null;
  path: string | null;
  size?: number;
}) {
  const { styles } = useThemedStyles(createStyles);

  const [photo, setPhoto] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    let active = true;
    async function load() {
      if (!path) return;
      try {
        const url = await profilePhotoUrl(path);
        if (active) setPhoto({ path, url });
      } catch {
        if (active) setPhoto(null);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 50 * 60 * 1000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    return () => {
      active = false;
      clearInterval(timer);
      listener.remove();
    };
  }, [path]);
  const url = photo?.path === path ? photo.url : null;
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={styles.image}
          resizeMode="cover"
          accessibilityLabel={`${name || "User"}'s profile picture`}
          onError={() => setPhoto(null)}
        />
      ) : (
        <Text style={[styles.initial, { fontSize: size * 0.4 }]}>
          {(name?.trim() || "U").slice(0, 1).toUpperCase()}
        </Text>
      )}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors, literal, isDark } = theme;
  return StyleSheet.create({
    image: { width: "100%", height: "100%" },
    avatar: {
      overflow: "hidden",
      backgroundColor: isDark ? residentColors.greenDark : residentColors.greenSoft,
      borderWidth: 2,
      borderColor: literal("rgba(185,237,123,0.4)", "border"),
      alignItems: "center",
      justifyContent: "center",
    },
    initial: { color: residentColors.green, fontWeight: "900" },
  });
}
