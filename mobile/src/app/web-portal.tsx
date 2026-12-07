import { useAppTheme } from "../appearance/useTheme";
import { Text, View } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { ActionButton, Page } from "../components/Ui";

import { OfflineStatus } from "../components/OfflineStatus";

export default function WebPortal() {
  const {
    theme: { colors },
  } = useAppTheme();

  const { role, signOut } = useAuth();
  return (
    <Page>
      <OfflineStatus />
      <View style={{ flex: 1, justifyContent: "center", gap: 16 }}>
        <Text style={{ fontSize: 44 }}>♻</Text>
        <Text style={{ fontSize: 25, fontWeight: "800", color: colors.ink }}>EcoBarangay</Text>
        <Text style={{ fontSize: 17, lineHeight: 25, color: colors.muted }}>
          {role === "admin"
            ? "Please use the EcoBarangay Admin Web Portal."
            : "Please use the EcoBarangay Official Web Portal."}
        </Text>
        <ActionButton label="Sign out" onPress={signOut} />
      </View>
    </Page>
  );
}
