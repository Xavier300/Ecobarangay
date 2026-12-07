import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { randomUUID } from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  ChoiceChip,
  EcoCard,
  EmptyState,
  PrimaryButton,
  ScreenHeading,
  SectionTitle,
} from "../components/EcoUi";
import {
  calculateWasteTotals,
  loadWasteCatalog,
  loadWasteHistory,
  saveWasteRecord,
  type WasteCatalog,
  type WasteEntry,
  type WasteItem,
} from "../features/waste/api";

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function WasteScreen({ zone, onBack }: { zone: string; onBack: () => void }) {
  const { styles } = useThemedStyles(createStyles);

  const [catalog, setCatalog] = useState<WasteCatalog | null>(null);
  const [history, setHistory] = useState<WasteEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [custom, setCustom] = useState("");
  const [weight, setWeight] = useState("");
  const [items, setItems] = useState<WasteItem[]>([]);
  const [date, setDate] = useState(localDate());
  const [days, setDays] = useState("1");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const requestId = useRef(randomUUID());

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [nextCatalog, nextHistory] = await Promise.all([
        loadWasteCatalog(),
        loadWasteHistory(),
      ]);
      setCatalog(nextCatalog);
      setHistory(nextHistory.entries);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load waste records.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const subcategories =
    catalog?.subcategories.filter((item) => item.category_id === categoryId && item.active) || [];
  const selectedSubcategory = subcategories.find((item) => item.id === subcategoryId);
  const totals = calculateWasteTotals(items, Number(days) || 1);

  function addItem() {
    if (!catalog || !categoryId || !subcategoryId) {
      setError("Select a category and subcategory.");
      return;
    }
    const amount = Number(weight);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > catalog.maxWeightKg ||
      Math.abs(amount * 1000 - Math.round(amount * 1000)) > 0.000001
    ) {
      setError(
        `Enter a weight greater than zero and no more than ${catalog.maxWeightKg} kg, with at most three decimal places.`,
      );
      return;
    }
    if (selectedSubcategory?.requires_custom && !custom.trim()) {
      setError("Specify the type of waste.");
      return;
    }
    setItems((current) => [
      ...current,
      {
        category_id: categoryId,
        subcategory_id: subcategoryId,
        weight_kg: amount,
        custom_subcategory: custom.trim(),
      },
    ]);
    setCategoryId("");
    setSubcategoryId("");
    setCustom("");
    setWeight("");
    setError("");
  }
  async function save() {
    if (!catalog) return;
    setSaving(true);
    setError("");
    try {
      await saveWasteRecord({
        measurementDate: date,
        days: Number(days),
        address,
        zone,
        notes,
        items,
        catalog,
        requestId: requestId.current,
      });
      requestId.current = randomUUID();
      setItems([]);
      setNotes("");
      setWeight("");
      const next = await loadWasteHistory();
      setHistory(next.entries);
      Alert.alert("Waste record saved", "Your household waste record is available in history.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save waste record.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.page}>
      <ScreenHeading title="Record Household Waste" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <EcoCard style={styles.notice}>
          <Text style={styles.noticeText}>
            Record the weight of each waste type for your household. Barangay officials can review
            these records and record verified collection weights.
          </Text>
        </EcoCard>
        {loading ? (
          <Text style={styles.muted}>Loading waste categories...</Text>
        ) : (
          catalog && (
            <>
              <SectionTitle>Waste Category</SectionTitle>
              <View style={styles.row}>
                {catalog.categories
                  .filter((item) => item.active)
                  .map((item) => (
                    <ChoiceChip
                      key={item.id}
                      label={item.name}
                      selected={categoryId === item.id}
                      onPress={() => {
                        setCategoryId(item.id);
                        setSubcategoryId("");
                      }}
                    />
                  ))}
              </View>
              {!!categoryId && (
                <>
                  <SectionTitle>Subcategory</SectionTitle>
                  <View style={styles.row}>
                    {subcategories.map((item) => (
                      <ChoiceChip
                        key={item.id}
                        label={
                          item.parent_group ? `${item.parent_group} · ${item.name}` : item.name
                        }
                        selected={subcategoryId === item.id}
                        onPress={() => setSubcategoryId(item.id)}
                      />
                    ))}
                  </View>
                </>
              )}
              {selectedSubcategory?.requires_custom && (
                <>
                  <Text style={styles.label}>Specify Waste Type</Text>
                  <TextInput
                    value={custom}
                    onChangeText={setCustom}
                    placeholder="Describe the waste"
                    style={styles.input}
                    maxLength={160}
                  />
                </>
              )}
              <Text style={styles.label}>Weight (kg)</Text>
              <TextInput
                value={weight}
                onChangeText={setWeight}
                keyboardType="decimal-pad"
                placeholder="e.g. 1.250"
                style={styles.input}
              />
              <PrimaryButton label="Add waste item" onPress={addItem} secondary />
              <View style={styles.items}>
                <SectionTitle>Items Added</SectionTitle>
                {items.length ? (
                  items.map((item, index) => {
                    const category = catalog.categories.find((row) => row.id === item.category_id);
                    const subcategory = catalog.subcategories.find(
                      (row) => row.id === item.subcategory_id,
                    );
                    return (
                      <EcoCard key={`${item.subcategory_id}-${index}`}>
                        <View style={styles.itemRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle}>
                              {category?.name} · {subcategory?.name}
                            </Text>
                            <Text style={styles.muted}>{item.weight_kg.toFixed(3)} kg</Text>
                          </View>
                          <Pressable
                            onPress={() =>
                              setItems((current) =>
                                current.filter((_, position) => position !== index),
                              )
                            }
                          >
                            <Text style={styles.remove}>Remove</Text>
                          </Pressable>
                        </View>
                      </EcoCard>
                    );
                  })
                ) : (
                  <EmptyState text="Add at least one waste item." />
                )}
              </View>
              <EcoCard style={styles.total}>
                <Text style={styles.itemTitle}>Total: {totals.total_weight.toFixed(3)} kg</Text>
                <Text style={styles.muted}>
                  Average: {totals.average_per_day.toFixed(3)} kg/day
                </Text>
              </EcoCard>
              <Text style={styles.label}>Measurement Date (YYYY-MM-DD)</Text>
              <TextInput
                value={date}
                onChangeText={setDate}
                placeholder="YYYY-MM-DD"
                style={styles.input}
              />
              <Text style={styles.label}>Measurement Days</Text>
              <TextInput
                value={days}
                onChangeText={setDays}
                keyboardType="number-pad"
                style={styles.input}
              />
              <Text style={styles.label}>Household Address</Text>
              <TextInput
                value={address}
                onChangeText={setAddress}
                placeholder="Your household address"
                style={styles.input}
                maxLength={300}
              />
              <Text style={styles.label}>Notes (Optional)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Additional details"
                style={[styles.input, styles.notes]}
                multiline
                maxLength={2000}
              />
              {!!error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
              <PrimaryButton
                label={saving ? "Saving..." : "Save waste record"}
                onPress={save}
                disabled={saving || !items.length}
              />
            </>
          )
        )}
        {!catalog && !!error && (
          <>
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
            <PrimaryButton label="Try again" onPress={load} secondary />
          </>
        )}
        <View style={styles.history}>
          <SectionTitle>Waste History</SectionTitle>
          {history.length ? (
            history.map((entry) => (
              <EcoCard key={entry.id}>
                <Text style={styles.itemTitle}>
                  {new Date(`${entry.measurement_date}T12:00:00`).toLocaleDateString("en-PH", {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
                <Text style={styles.muted}>
                  {entry.total_weight.toFixed(3)} kg total · {entry.average_per_day.toFixed(3)}{" "}
                  kg/day
                </Text>
                <Text style={styles.status}>
                  {entry.status === "verified" ? "Verified" : "Recorded"}
                </Text>
              </EcoCard>
            ))
          ) : (
            <EmptyState text="No household waste records yet." />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, literal } = theme;
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 35 },
    notice: {
      backgroundColor: literal("rgba(86,201,130,0.12)", "surface"),
      borderColor: literal("rgba(134,239,172,0.28)", "border"),
    },
    noticeText: { color: colors.muted, fontSize: 12, lineHeight: 19 },
    row: { flexDirection: "row", flexWrap: "wrap", marginBottom: 15 },
    label: { color: colors.ink, fontSize: 13, fontWeight: "800", marginTop: 17, marginBottom: 7 },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      minHeight: 48,
      paddingHorizontal: 13,
      paddingVertical: 10,
      color: colors.ink,
      backgroundColor: colors.surfaceSoft,
      marginBottom: 11,
    },
    notes: { minHeight: 90, textAlignVertical: "top" },
    items: { marginTop: 22 },
    itemRow: { flexDirection: "row", alignItems: "center" },
    itemTitle: { color: colors.ink, fontSize: 14, fontWeight: "800" },
    muted: { color: colors.muted, fontSize: 12, lineHeight: 19, marginTop: 4 },
    remove: { color: colors.danger, fontSize: 12, fontWeight: "800", padding: 8 },
    total: { backgroundColor: literal("rgba(158,232,47,0.10)", "surface") },
    error: {
      backgroundColor: colors.dangerSurface,
      color: colors.danger,
      borderRadius: 10,
      padding: 12,
      marginBottom: 10,
    },
    history: { marginTop: 28 },
    status: {
      alignSelf: "flex-start",
      color: colors.limeSoft,
      backgroundColor: literal("rgba(158,232,47,0.13)", "surface"),
      borderRadius: 12,
      overflow: "hidden",
      paddingHorizontal: 8,
      paddingVertical: 4,
      fontSize: 11,
      fontWeight: "800",
      marginTop: 7,
    },
  });
}
