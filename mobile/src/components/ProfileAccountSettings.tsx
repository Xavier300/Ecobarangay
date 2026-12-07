import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { requestPasswordReset } from "../auth/passwordRecovery";
import { removeProfilePhoto, saveProfilePhoto } from "../services/profilePhoto";

import { EcoCard, PrimaryButton, SectionTitle } from "./EcoUi";

export function ProfileAccountSettings({
  section,
  compact = false,
  onCompleted,
  onBusyChange,
}: {
  section: "photo" | "password";
  compact?: boolean;
  onCompleted?: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { styles } = useThemedStyles(createStyles);

  const { session, user, profile, offline, refreshRole } = useAuth();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [resetError, setResetError] = useState("");
  const [sent, setSent] = useState(false);

  async function choosePhoto(camera: boolean) {
    if (offline) {
      setPhotoError("Connect to the internet to change your profile picture.");
      return;
    }
    if (!session || photoBusy) return;
    setPhotoBusy(true);
    onBusyChange?.(true);
    setPhotoError("");
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted)
          throw new Error("Allow camera access in your phone settings to take a profile picture.");
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets[0]) return;
      await saveProfilePhoto(session.user.id, result.assets[0], profile?.avatar_url || null);
      await refreshRole();
      onCompleted?.("Profile photo updated.");
    } catch (error) {
      setPhotoError(
        error instanceof Error ? error.message : "Could not save your profile picture. Try again.",
      );
    } finally {
      setPhotoBusy(false);
      onBusyChange?.(false);
    }
  }

  async function removePhoto() {
    if (offline) {
      setPhotoError("Connect to the internet to change your profile picture.");
      return;
    }
    if (!session || photoBusy) return;
    setPhotoBusy(true);
    onBusyChange?.(true);
    setPhotoError("");
    try {
      await removeProfilePhoto(session.user.id, profile?.avatar_url || null);
      await refreshRole();
      onCompleted?.("Profile photo updated.");
    } catch (error) {
      setPhotoError(
        error instanceof Error ? error.message : "Could not remove the picture. Try again.",
      );
    } finally {
      setPhotoBusy(false);
      onBusyChange?.(false);
    }
  }

  async function resetPassword() {
    if (offline) {
      setResetError("Connect to the internet to request a password reset.");
      return;
    }
    if (resetBusy || sent) return;
    const email = session?.user.email;
    if (!email) {
      setResetError("This account has no email address. Contact the barangay administrator.");
      return;
    }
    setResetBusy(true);
    onBusyChange?.(true);
    setResetError("");
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (error) {
      setResetError(
        error instanceof Error ? error.message : "Could not send the reset link. Try again.",
      );
    } finally {
      setResetBusy(false);
      onBusyChange?.(false);
    }
  }

  if (compact) {
    const unavailable = offline || !session;
    return (
      <View style={{ gap: 12 }}>
        {section === "photo" ? (
          <>
            <Text style={styles.help}>
              {unavailable
                ? "Connect to the internet to upload or remove your profile photo."
                : "Choose a photo and crop it before saving."}
            </Text>
            <PrimaryButton
              label={photoBusy ? "Saving photo..." : "Take Photo"}
              disabled={photoBusy || unavailable}
              onPress={() => choosePhoto(true)}
              appearance="light"
              secondary
            />
            <PrimaryButton
              label="Choose from Gallery"
              disabled={photoBusy || unavailable}
              onPress={() => choosePhoto(false)}
              appearance="light"
              secondary
            />
            <PrimaryButton
              label="Remove Photo"
              disabled={photoBusy || unavailable || !profile?.avatar_url}
              onPress={removePhoto}
              appearance="light"
              secondary
            />
            {!!photoError && (
              <Text style={styles.error} accessibilityRole="alert">
                {photoError}
              </Text>
            )}
          </>
        ) : (
          <>
            <Text style={styles.help}>Account email</Text>
            <Text selectable style={styles.email}>
              {session?.user.email || user?.email || "Not available"}
            </Text>
            <Text style={styles.help}>
              Use a unique password and keep your reset link private. EcoBarangay will never ask you
              to share your password.
            </Text>
            {unavailable && (
              <Text style={styles.help}>Connect to the internet to request a password reset.</Text>
            )}
            <PrimaryButton
              label={resetBusy ? "Sending reset link..." : "Send Password Reset Link"}
              disabled={resetBusy || sent || unavailable}
              onPress={resetPassword}
              appearance="light"
            />
            {sent && (
              <Text style={styles.help} accessibilityRole="alert">
                Reset link sent. Check your email and spam folder, then open the link to choose a
                new password.
              </Text>
            )}
            {!!resetError && (
              <Text style={styles.error} accessibilityRole="alert">
                {resetError}
              </Text>
            )}
          </>
        )}
      </View>
    );
  }

  return (
    <View>
      {section === "photo" && (
        <>
          <SectionTitle appearance="light">Profile picture</SectionTitle>
          <EcoCard appearance="light">
            <Text style={styles.help}>
              Choose a picture or take a photo. You can crop it before saving.
            </Text>
            <PrimaryButton
              label={photoBusy ? "Saving picture..." : "Choose profile picture"}
              disabled={photoBusy}
              onPress={() => choosePhoto(false)}
              appearance="light"
              secondary
            />
            <PrimaryButton
              label="Take profile photo"
              disabled={photoBusy}
              onPress={() => choosePhoto(true)}
              appearance="light"
              secondary
            />
            {!!profile?.avatar_url && (
              <PrimaryButton
                label="Remove profile picture"
                disabled={photoBusy}
                onPress={removePhoto}
                appearance="light"
                secondary
              />
            )}
            {!!photoError && (
              <Text style={styles.error} accessibilityRole="alert">
                {photoError}
              </Text>
            )}
          </EcoCard>
        </>
      )}
      {section === "password" && (
        <>
          <SectionTitle appearance="light">Password</SectionTitle>
          <EcoCard appearance="light">
            <Text style={styles.help}>
              Send a password reset link to {session?.user.email || "your account email"}.
            </Text>
            <PrimaryButton
              label={resetBusy ? "Sending reset link..." : "Reset password"}
              disabled={resetBusy || sent}
              onPress={resetPassword}
              appearance="light"
              secondary
            />
            {sent && (
              <Text style={styles.help} accessibilityRole="alert">
                Reset link sent. Check your email and spam folder, then open the link to choose a
                new password.
              </Text>
            )}
            {!!resetError && (
              <Text style={styles.error} accessibilityRole="alert">
                {resetError}
              </Text>
            )}
          </EcoCard>
        </>
      )}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors } = theme;
  return StyleSheet.create({
    email: { color: residentColors.ink, fontSize: 14, fontWeight: "600", marginBottom: 8 },
    help: { color: residentColors.muted, fontSize: 12, lineHeight: 19, marginBottom: 8 },
    error: { color: residentColors.danger, fontSize: 12, lineHeight: 18, marginTop: 8 },
  });
}
