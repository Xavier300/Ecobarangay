import { useState } from "react";
import { View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { PrimaryButton } from "../components/EcoUi";
import { barangayToday, validateCollectionDate } from "../shared/complianceDate";
import { friendlyCollectionDate } from "../shared/compliancePresentation";
import { useAppTheme } from "../appearance/useTheme";

export function CollectionDatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const {
    theme: { isDark },
  } = useAppTheme();
  return (
    <View>
      <PrimaryButton
        label={`Choose date: ${friendlyCollectionDate(value)}`}
        appearance="light"
        secondary
        onPress={() => setOpen(true)}
      />
      {open && (
        <DateTimePicker
          value={new Date(`${value || barangayToday()}T12:00:00+08:00`)}
          minimumDate={new Date(`${barangayToday()}T00:00:00+08:00`)}
          mode="date"
          timeZoneName="Asia/Manila"
          themeVariant={isDark ? "dark" : "light"}
          onValueChange={(_event, date) => {
            const next = barangayToday(date);
            validateCollectionDate(next);
            onChange(next);
            setOpen(false);
          }}
          onDismiss={() => setOpen(false)}
        />
      )}
      {open && (
        <PrimaryButton
          label="Done choosing date"
          secondary
          appearance="light"
          onPress={() => setOpen(false)}
        />
      )}
    </View>
  );
}
