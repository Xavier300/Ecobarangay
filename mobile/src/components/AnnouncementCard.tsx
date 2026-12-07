import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Announcement } from "../services/resident";
import {
  announcementPublishedDate,
  announcementType,
  announcementWasteTypes,
} from "../shared/announcement";

import { EcoCard } from "./EcoUi";
import { ZoneLabel } from "./ZoneLabel";
import { canonicalServiceZone } from "../shared/serviceAreas";

const wasteLabels: Record<string, string> = {
  Bio: "🌿 Bio",
  Recyc: "♻️ Recyc",
  Resid: "🗑️ Resid",
  Spec: "⚠️ Spec",
};

export function AnnouncementCard({
  announcement,
  appearance = "dark",
  collectionZones,
  initiallyExpanded = false,
}: {
  announcement: Announcement;
  appearance?: "dark" | "light";
  collectionZones?: { zone: string; notes?: string | null }[];
  initiallyExpanded?: boolean;
}) {
  const { styles } = useThemedStyles(createStyles);

  const type = announcementType(announcement.audience);
  const waste = announcementWasteTypes(announcement);
  const light = appearance === "light";
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const canExpand = light && (announcement.body?.length || 0) > 140;
  const assignedZones = new Map(
    (collectionZones || []).map((route) => [canonicalServiceZone(route.zone), route]),
  );
  return (
    <EcoCard appearance={appearance} style={light ? styles.slimCard : undefined}>
      <View style={styles.heading}>
        <Text style={[styles.title, light && styles.titleLight]}>{announcement.title}</Text>
        <Text style={[styles.date, light && styles.mutedLight]}>
          {announcementPublishedDate(announcement)}
        </Text>
      </View>
      <View style={styles.tags}>
        <Text style={[styles.tag, type === "Warning" ? styles.warning : styles.notice]}>
          {type === "Warning" ? "⚠️" : type === "Info" ? "📌" : "✅"} {type}
        </Text>
        {waste.map((item) => (
          <Text key={item} style={[styles.tag, styles.waste]}>
            {wasteLabels[item] || item}
          </Text>
        ))}
      </View>
      {collectionZones && (
        <View style={styles.zoneContext}>
          <Text style={[styles.noWaste, light && styles.mutedLight]}>Audience: All residents</Text>
          {assignedZones.size > 0 && (
            <>
              <Text style={[styles.noWaste, light && styles.mutedLight]}>
                Your collection zones
              </Text>
              <View style={styles.zoneLabels}>
                {[...assignedZones.entries()].map(([zone, route]) => (
                  <ZoneLabel key={zone} zone={zone} notes={route.notes} />
                ))}
              </View>
            </>
          )}
        </View>
      )}
      <Text
        numberOfLines={canExpand && !expanded ? 3 : undefined}
        style={[styles.body, light && styles.bodyLight]}
      >
        {announcement.body || "No additional details."}
      </Text>
      {canExpand && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)}
          style={styles.expandAction}
        >
          <Text style={styles.expandText}>{expanded ? "Show less" : "Read more"}</Text>
        </Pressable>
      )}
      {!waste.length && (
        <Text style={[styles.noWaste, light && styles.mutedLight]}>Waste type: Not specified</Text>
      )}
    </EcoCard>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, residentColors, literal } = theme;
  return StyleSheet.create({
    zoneContext: { marginTop: 4 },
    zoneLabels: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 6 },
    slimCard: { borderRadius: 24, padding: 15 },
    expandAction: { alignSelf: "flex-start", paddingVertical: 8 },
    expandText: { color: residentColors.green, fontSize: 12, fontWeight: "800" },
    heading: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    title: { color: colors.ink, fontSize: 14, fontWeight: "800", flex: 1 },
    titleLight: { color: residentColors.ink, fontWeight: "900" },
    date: { color: colors.muted, fontSize: 11, flexShrink: 0 },
    tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
    tag: {
      overflow: "hidden",
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 4,
      fontSize: 11,
      fontWeight: "700",
    },
    warning: {
      backgroundColor: literal("rgba(253,230,138,0.16)", "surface"),
      color: colors.warning,
    },
    notice: {
      backgroundColor: literal("rgba(158,232,47,0.13)", "surface"),
      color: colors.limeSoft,
    },
    waste: { backgroundColor: colors.surfaceStrong, color: colors.limeSoft },
    body: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 10 },
    bodyLight: { color: residentColors.ink },
    noWaste: { color: colors.muted, fontSize: 11, marginTop: 7 },
    mutedLight: { color: residentColors.muted },
  });
}
