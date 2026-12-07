import { useState } from "react";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { useAppTheme, useThemedStyles } from "../appearance/useTheme";
import { PrimaryButton, ScreenHeading } from "../components/EcoUi";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { ProfileAccountSettings } from "../components/ProfileAccountSettings";
import { ProfileIcon } from "../components/ProfileIcon";
import { ProfileSheet } from "../components/ProfileSheet";
import { ThemePicker } from "../components/ThemePicker";
import { GlassHighlight } from "../components/ResidentGlass";
import { PersonalInformation } from "./PersonalInformation";
import { ProfileMenuRow } from "./ProfileMenuRow";
import { contactBarangay } from "./contactBarangay";
import type { AppTheme } from "../theme";

type Sheet = "personal" | "photo" | "password" | "appearance" | "signOut" | null;
export function ProfileScreen({
  onBack,
  reportCount = 0,
  formCount = 0,
  approvedFormCount = 0,
  onNotifications,
  onCompliance,
  onReports,
  onApproved,
}: {
  onBack: () => void;
  reportCount?: number;
  formCount?: number;
  approvedFormCount?: number;
  onNotifications: () => void;
  onCompliance: () => void;
  onReports: () => void;
  onApproved?: () => void;
}) {
  const { styles, residentColors, isDark } = useThemedStyles(createStyles);
  const { theme } = useAppTheme();
  const { profile, offline, signOut } = useAuth();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [signOutError, setSignOutError] = useState("");
  function close() {
    if (!busy) setSheet(null);
  }
  function completed(text: string) {
    setSheet(null);
    setMessage(text);
  }
  async function logout() {
    if (busy) return;
    setBusy(true);
    setSignOutError("");
    try {
      await signOut();
      setSheet(null);
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : "Could not sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const titles: Record<Exclude<Sheet, null>, string> = {
    personal: "Personal Information",
    photo: "Profile Photo",
    password: "Password & Security",
    appearance: "Appearance",
    signOut: "Sign out of EcoBarangay?",
  };
  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <ScreenHeading
          title="Profile"
          onBack={onBack}
          appearance="light"
          backTargetSize={48}
          backAccessibilityLabel="Back to home"
        />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <LinearGradient
          colors={isDark ? ["#286443", "#174d32", "#103d29"] : ["#f6fbf3", "#e8f5e4", "#dcefd6"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.identity}
        >
          <GlassHighlight radius={38} />
          <Pressable
            onPress={() => setSheet("photo")}
            style={styles.avatarButton}
            accessibilityRole="button"
            accessibilityLabel="Edit profile photo"
          >
            <ProfileAvatar
              name={profile?.full_name || null}
              path={profile?.avatar_url || null}
              size={80}
            />
            <View style={styles.camera}>
              <ProfileIcon name="camera" color={residentColors.green} size={20} />
            </View>
          </Pressable>
          <Text style={styles.name}>{profile?.full_name || "Resident"}</Text>
          <View style={styles.identityLabels}>
            <Text style={styles.role}>Resident</Text>
            <Text style={styles.zone}>{profile?.zone || "Zone not set"}</Text>
          </View>
        </LinearGradient>
        <Text style={styles.offline}>Recent activity</Text>
        <View style={styles.stats}>
          {(
            [
              { label: "Reports", count: reportCount, action: onReports },
              { label: "Forms", count: formCount, action: onCompliance },
              { label: "Approved", count: approvedFormCount, action: onApproved },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.label}
              onPress={item.action}
              disabled={!item.action}
              accessibilityRole={item.action ? "button" : "text"}
              accessibilityLabel={`${item.count} ${item.label}${item.label === "Approved" ? " forms verified by the barangay" : ""}`}
              style={({ pressed }) => [styles.stat, pressed && styles.pressed]}
            >
              <GlassHighlight radius={22} />
              <Text style={styles.number}>{item.count}</Text>
              <Text style={styles.caption}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
        {!!message && (
          <Text style={styles.success} accessibilityRole="alert">
            {message}
          </Text>
        )}
        {offline && (
          <Text style={styles.offline}>
            Showing saved account information. Photo changes, profile saves, and password reset need
            internet. Appearance works offline.
          </Text>
        )}
        <Text style={styles.group} accessibilityRole="header">
          ACCOUNT
        </Text>
        <ProfileMenuRow
          label="Personal Information"
          icon="person"
          onPress={() => setSheet("personal")}
        />
        <ProfileMenuRow label="Profile Photo" icon="camera" onPress={() => setSheet("photo")} />
        <ProfileMenuRow
          label="Password & Security"
          icon="security"
          onPress={() => setSheet("password")}
        />
        <Text style={styles.group} accessibilityRole="header">
          PREFERENCES
        </Text>
        <ProfileMenuRow
          label="Appearance"
          detail={theme.mode === "dark" ? "Dark" : "Light"}
          icon="appearance"
          onPress={() => setSheet("appearance")}
        />
        <ProfileMenuRow label="Alerts" icon="notifications" onPress={onNotifications} />
        <Text style={styles.group} accessibilityRole="header">
          ACTIVITY
        </Text>
        <ProfileMenuRow label="Collection Forms" icon="forms" onPress={onCompliance} />
        <ProfileMenuRow label="Report History" icon="history" onPress={onReports} />
        <Text style={styles.group} accessibilityRole="header">
          SUPPORT & LEGAL
        </Text>
        <ProfileMenuRow
          label="Privacy Policy"
          icon="privacy"
          onPress={() =>
            router.push({ pathname: "/legal/[notice]", params: { notice: "privacy" } })
          }
        />
        <ProfileMenuRow
          label="Terms of Use"
          icon="terms"
          onPress={() => router.push({ pathname: "/legal/[notice]", params: { notice: "terms" } })}
        />
        <ProfileMenuRow label="Contact Barangay" icon="contact" onPress={contactBarangay} />
        <View style={styles.signOut}>
          <ProfileMenuRow
            label="Sign Out"
            icon="signOut"
            destructive
            onPress={() => {
              setSignOutError("");
              setSheet("signOut");
            }}
          />
        </View>
      </ScrollView>
      {!!sheet && (
        <ProfileSheet title={titles[sheet]} onClose={close} busy={busy}>
          {sheet === "personal" && (
            <PersonalInformation
              onClose={close}
              onSaved={() => completed("Your account details were saved.")}
              onBusyChange={setBusy}
            />
          )}
          {(sheet === "photo" || sheet === "password") && (
            <>
              <ProfileAccountSettings
                section={sheet}
                compact
                onCompleted={completed}
                onBusyChange={setBusy}
              />
              <PrimaryButton
                label={sheet === "photo" ? "Cancel" : "Done"}
                onPress={close}
                disabled={busy}
                appearance="light"
                secondary
              />
            </>
          )}
          {sheet === "appearance" && (
            <>
              <ThemePicker compact />
              <PrimaryButton label="Done" onPress={close} appearance="light" secondary />
            </>
          )}
          {sheet === "signOut" && (
            <>
              <Text style={styles.offline}>
                You will need to sign in again to access this account. Saved actions must be synced
                or removed before signing out.
              </Text>
              {!!signOutError && (
                <Text style={styles.error} accessibilityRole="alert">
                  {signOutError}
                </Text>
              )}
              <PrimaryButton
                label={busy ? "Signing out..." : "Sign Out"}
                onPress={logout}
                disabled={busy}
                appearance="light"
              />
              <PrimaryButton
                label="Cancel"
                onPress={close}
                disabled={busy}
                appearance="light"
                secondary
              />
            </>
          )}
        </ProfileSheet>
      )}
    </View>
  );
}
function createStyles({ residentColors, residentGlass, colors }: AppTheme) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: "transparent" },
    header: { width: "100%", maxWidth: 600, alignSelf: "center" },
    content: {
      paddingHorizontal: 16,
      paddingBottom: 32,
      width: "100%",
      maxWidth: 600,
      alignSelf: "center",
    },
    identity: {
      borderWidth: 1,
      borderColor: residentColors.border,
      borderRadius: 38,
      paddingVertical: 22,
      paddingHorizontal: 20,
      alignItems: "center",
      marginBottom: 14,
    },
    avatarButton: { padding: 4, minWidth: 88, minHeight: 88, marginBottom: 10 },
    camera: {
      position: "absolute",
      right: 0,
      bottom: 0,
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: residentColors.border,
      backgroundColor: colors.surfaceStrong,
      alignItems: "center",
      justifyContent: "center",
    },
    name: {
      color: residentColors.ink,
      fontSize: 22,
      fontWeight: "800",
      textAlign: "center",
      flexShrink: 1,
    },
    identityLabels: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 8,
      marginTop: 10,
    },
    role: {
      color: residentColors.green,
      fontSize: 12,
      fontWeight: "700",
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 20,
      backgroundColor: residentColors.greenSoft,
    },
    zone: { color: residentColors.muted, fontSize: 12, paddingHorizontal: 10, paddingVertical: 5 },
    stats: { flexDirection: "row", gap: 10, marginBottom: 8 },
    stat: {
      ...residentGlass,
      flex: 1,
      minHeight: 82,
      paddingHorizontal: 5,
      paddingVertical: 14,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    number: { color: residentColors.ink, fontSize: 22, fontWeight: "800" },
    caption: { color: residentColors.muted, fontSize: 11, marginTop: 5, textAlign: "center" },
    group: {
      color: residentColors.muted,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 1.2,
      marginTop: 20,
      marginBottom: 10,
    },
    success: { color: residentColors.green, fontSize: 13, lineHeight: 20, marginTop: 8 },
    offline: { color: residentColors.muted, fontSize: 12, lineHeight: 20, marginVertical: 8 },
    signOut: { marginTop: 28, marginBottom: 8 },
    error: { color: residentColors.danger, fontSize: 13, lineHeight: 20 },
    pressed: { opacity: 0.82 },
  });
}
