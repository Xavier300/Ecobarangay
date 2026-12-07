import { useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { useThemedStyles } from "../appearance/useTheme";
import { PrimaryButton } from "../components/EcoUi";
import { isValidPhoneNumber, MAX_PHONE_DIGITS, normalizePhoneNumber } from "../shared/phone";
import { supabase } from "../supabase/client";
import type { AppTheme } from "../theme";

export function PersonalInformation({
  onClose,
  onSaved,
  onBusyChange,
}: {
  onClose: () => void;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { profile, session, user, offline, refreshRole } = useAuth();
  const { styles, residentColors } = useThemedStyles(createStyles);
  const [name, setName] = useState(profile?.full_name || "");
  const [phone, setPhone] = useState(normalizePhoneNumber(profile?.phone || ""));
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const requestBusy = useRef(false);
  const dirty =
    name.trim() !== (profile?.full_name || "").trim() ||
    phone !== normalizePhoneNumber(profile?.phone || "");
  const available = !offline && !!session;
  async function save() {
    if (requestBusy.current || !dirty) return;
    const fieldErrors = {
      name: name.trim() ? undefined : "Enter your full name.",
      phone: isValidPhoneNumber(phone) ? undefined : "Enter an 11-digit contact number.",
    };
    setErrors(fieldErrors);
    if (fieldErrors.name || fieldErrors.phone) return;
    if (!available || !session) {
      setError("Connect to the internet to save your profile.");
      return;
    }
    requestBusy.current = true;
    setSaving(true);
    onBusyChange(true);
    setError("");
    try {
      const result = await supabase
        .from("profiles")
        .update({ full_name: name.trim(), phone })
        .eq("id", session.user.id)
        .select("id")
        .maybeSingle();
      if (result.error || !result.data)
        throw new Error(result.error?.message || "Could not save your profile.");
      await refreshRole();
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your profile. Try again.");
    } finally {
      requestBusy.current = false;
      setSaving(false);
      onBusyChange(false);
    }
  }
  return (
    <>
      {!available && (
        <Text style={styles.help}>
          You can view your saved information offline. Connect to save changes.
        </Text>
      )}
      <View>
        <Text style={styles.label}>Full Name</Text>
        <TextInput
          accessibilityLabel="Full Name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setErrors((current) => ({ ...current, name: undefined }));
          }}
          editable={!saving}
          style={styles.input}
          autoCapitalize="words"
          autoComplete="name"
          maxLength={100}
          placeholderTextColor={residentColors.muted}
        />
        {!!errors.name && (
          <Text style={styles.error} accessibilityRole="alert">
            {errors.name}
          </Text>
        )}
      </View>
      <View>
        <Text style={styles.label}>Phone Number</Text>
        <TextInput
          accessibilityLabel="Phone Number"
          maxLength={MAX_PHONE_DIGITS}
          value={phone}
          onChangeText={(value) => {
            setPhone(normalizePhoneNumber(value));
            setErrors((current) => ({ ...current, phone: undefined }));
          }}
          editable={!saving}
          style={styles.input}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholderTextColor={residentColors.muted}
        />
        {!!errors.phone && (
          <Text style={styles.error} accessibilityRole="alert">
            {errors.phone}
          </Text>
        )}
      </View>
      <View>
        <Text style={styles.label}>Email Address</Text>
        <Text selectable style={styles.readOnly}>
          {session?.user.email || user?.email || "Not available"}
        </Text>
        <Text style={styles.help}>Read-only account email</Text>
      </View>
      <View>
        <Text style={styles.label}>Registered Zone</Text>
        <Text selectable style={styles.readOnly}>
          {profile?.zone || "Zone not set"}
        </Text>
        <Text style={styles.help}>Contact the barangay office to review your registered zone.</Text>
      </View>
      {!!error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <PrimaryButton
        label={saving ? "Saving…" : "Save Changes"}
        disabled={saving || !dirty || !available}
        onPress={save}
        appearance="light"
      />
      <PrimaryButton
        label="Cancel"
        disabled={saving}
        onPress={onClose}
        appearance="light"
        secondary
      />
    </>
  );
}
function createStyles({ residentColors }: AppTheme) {
  return StyleSheet.create({
    label: { color: residentColors.ink, fontSize: 13, fontWeight: "700", marginBottom: 6 },
    input: {
      minHeight: 48,
      borderWidth: 1,
      borderColor: residentColors.border,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: residentColors.ink,
      backgroundColor: residentColors.surface,
    },
    readOnly: { color: residentColors.ink, fontSize: 14, paddingVertical: 8 },
    help: { color: residentColors.muted, fontSize: 12, lineHeight: 19 },
    error: { color: residentColors.danger, fontSize: 12, lineHeight: 19, marginTop: 5 },
  });
}
