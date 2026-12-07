import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ProfileIcon, type ProfileIconName } from "../components/ProfileIcon";

import {
  wasteCategories,
  otherWasteOption,
  otherWasteMaxLength,
  type WasteCategoryCode,
  type WasteSelections,
  type WasteOtherDescriptions,
  type WasteItemQuantities,
} from "../shared/wasteDeclaration";

export function WasteDeclarationPicker({
  categories,
  selections,
  onCategoriesChange,
  onSelectionsChange,
  otherDescriptions,
  onOtherDescriptionsChange,
  quantities,
  onQuantitiesChange,
  errors = {},
}: {
  categories: WasteCategoryCode[];
  selections: WasteSelections;
  onCategoriesChange: (value: WasteCategoryCode[]) => void;
  onSelectionsChange: (value: WasteSelections) => void;
  otherDescriptions: WasteOtherDescriptions;
  onOtherDescriptionsChange: (value: WasteOtherDescriptions) => void;
  quantities: WasteItemQuantities;
  onQuantitiesChange: (value: WasteItemQuantities) => void;
  errors?: Partial<Record<WasteCategoryCode, string>>;
}) {
  const { styles, residentColors } = useThemedStyles(createStyles);

  const [expanded, setExpanded] = useState<WasteCategoryCode | null>(null);

  function toggleCategory(code: WasteCategoryCode) {
    if (categories.includes(code)) {
      onCategoriesChange(categories.filter((category) => category !== code));
      onSelectionsChange({ ...selections, [code]: [] });
      onOtherDescriptionsChange({ ...otherDescriptions, [code]: "" });
      onQuantitiesChange({ ...quantities, [code]: {} });
      if (expanded === code) setExpanded(null);
    } else {
      onCategoriesChange([...categories, code]);
      setExpanded(code);
    }
  }

  return (
    <View>
      <Text style={styles.help}>
        Select a category, then check the prepared waste items and enter their number of items.
      </Text>
      {wasteCategories.map((category) => {
        const selected = categories.includes(category.code);
        const items = selections[category.code] || [];
        const open = selected && expanded === category.code;
        return (
          <View key={category.code} style={styles.group}>
            <Pressable
              onPress={() => toggleCategory(category.code)}
              accessibilityRole="checkbox"
              accessibilityLabel={category.name}
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              style={[
                styles.category,
                selected && styles.selected,
                !!errors[category.code] && { borderColor: residentColors.danger },
              ]}
            >
              <View
                pointerEvents="none"
                accessible={false}
                style={[styles.checkbox, selected && styles.checkboxSelected]}
              >
                {selected && <Text style={styles.tick}>✓</Text>}
              </View>
              <ProfileIcon
                name={
                  (
                    { Bio: "leaf", Recyc: "recycle", Resid: "trash", Spec: "warning" } as Record<
                      WasteCategoryCode,
                      ProfileIconName
                    >
                  )[category.code]
                }
                color={residentColors.green}
              />
              <View style={styles.text}>
                <Text style={styles.title}>{category.name}</Text>
                <Text style={styles.help}>{category.description}</Text>
                <Text style={styles.help}>
                  {items.length} {items.length === 1 ? "item" : "items"} selected
                </Text>
              </View>
            </Pressable>
            {selected && (
              <View style={styles.details}>
                <Pressable
                  onPress={() => setExpanded(open ? null : category.code)}
                  accessibilityRole="button"
                  accessibilityLabel={`Specific items for ${category.name}`}
                  accessibilityState={{ expanded: open }}
                  aria-expanded={open}
                  style={styles.dropdown}
                >
                  <Text style={[styles.help, styles.text]}>
                    {items.length ? items.join(", ") : "Choose specific waste items"}
                  </Text>
                  <Text style={styles.check}>{open ? "⌃" : "⌄"}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Clear Category: ${category.name}`}
                  onPress={() => toggleCategory(category.code)}
                  style={styles.item}
                >
                  <Text style={styles.help}>Clear Category</Text>
                </Pressable>
                {open && (
                  <View style={styles.list}>
                    <Text style={styles.help}>Select all that apply.</Text>
                    {[...category.items, otherWasteOption].map((item) => {
                      const checked = items.includes(item);
                      return (
                        <View key={item}>
                          <Pressable
                            accessibilityRole="checkbox"
                            accessibilityLabel={
                              item === otherWasteOption ? `${item} for ${category.name}` : item
                            }
                            accessibilityState={{ checked }}
                            aria-checked={checked}
                            style={styles.item}
                            onPress={() => {
                              onSelectionsChange({
                                ...selections,
                                [category.code]: checked
                                  ? items.filter((value) => value !== item)
                                  : [...items, item],
                              });
                              const counts = { ...quantities[category.code] };
                              if (checked) delete counts[item];
                              else counts[item] = "0";
                              onQuantitiesChange({ ...quantities, [category.code]: counts });
                              if (item === otherWasteOption && checked)
                                onOtherDescriptionsChange({
                                  ...otherDescriptions,
                                  [category.code]: "",
                                });
                            }}
                          >
                            <View
                              pointerEvents="none"
                              accessible={false}
                              style={[styles.checkbox, checked && styles.checkboxSelected]}
                            >
                              {checked && <Text style={styles.tick}>✓</Text>}
                            </View>
                            <Text style={[styles.help, styles.text]}>{item}</Text>
                          </Pressable>
                          {checked && (
                            <View style={styles.quantity}>
                              <Text style={[styles.help, styles.text]}>Number of Items</Text>
                              <TextInput
                                accessibilityLabel={`Number of Items: ${item} (${category.name})`}
                                value={quantities[category.code]?.[item] || ""}
                                onChangeText={(value) => {
                                  if (/^\d*$/.test(value))
                                    onQuantitiesChange({
                                      ...quantities,
                                      [category.code]: {
                                        ...quantities[category.code],
                                        [item]: value,
                                      },
                                    });
                                }}
                                keyboardType="number-pad"
                                inputMode="numeric"
                                maxLength={16}
                                placeholder="0"
                                placeholderTextColor={residentColors.muted}
                                style={[styles.input, styles.quantityInput]}
                              />
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
                {items.includes(otherWasteOption) && (
                  <View style={styles.specify}>
                    <Text style={styles.title}>Please specify</Text>
                    <TextInput
                      value={otherDescriptions[category.code] || ""}
                      onChangeText={(value) =>
                        onOtherDescriptionsChange({ ...otherDescriptions, [category.code]: value })
                      }
                      accessibilityLabel={`Please specify other ${category.name.toLowerCase()}`}
                      placeholder="Enter the other waste item"
                      placeholderTextColor={residentColors.muted}
                      maxLength={otherWasteMaxLength}
                      style={[
                        styles.input,
                        !!errors[category.code] && { borderColor: residentColors.danger },
                      ]}
                    />
                  </View>
                )}
              </View>
            )}
            {!!errors[category.code] && (
              <Text
                accessibilityRole="alert"
                style={{ color: residentColors.danger, marginTop: 6 }}
              >
                {errors[category.code]}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors } = theme;
  return StyleSheet.create({
    group: { marginTop: 8 },
    checkbox: {
      width: 24,
      height: 24,
      borderWidth: 2,
      borderColor: residentColors.green,
      borderRadius: 4,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: residentColors.surface,
    },
    checkboxSelected: { backgroundColor: residentColors.green },
    tick: {
      fontSize: 18,
      fontWeight: "900",
      color: theme.isDark ? residentColors.greenDark : "#ffffff",
      lineHeight: 21,
    },
    quantity: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginLeft: 36,
      marginBottom: 8,
    },
    quantityInput: { width: 104, minHeight: 48, textAlign: "center" },
    category: {
      flexDirection: "row",
      gap: 12,
      alignItems: "center",
      borderWidth: 1,
      borderColor: residentColors.border,
      backgroundColor: residentColors.surface,
      borderRadius: 22,
      padding: 13,
      minHeight: 56,
    },
    selected: { borderColor: residentColors.green, backgroundColor: residentColors.greenSoft },
    text: { flex: 1 },
    title: { color: residentColors.ink, fontSize: 14, fontWeight: "800" },
    help: { color: residentColors.muted, fontSize: 12, lineHeight: 18 },
    check: { color: residentColors.ink, fontSize: 18, fontWeight: "800" },
    details: { marginTop: 6, marginHorizontal: 8 },
    dropdown: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      padding: 12,
      minHeight: 48,
      borderRadius: 16,
      backgroundColor: residentColors.surface,
      borderWidth: 1,
      borderColor: residentColors.border,
    },
    list: {
      padding: 10,
      backgroundColor: residentColors.greenSoft,
      borderRadius: 16,
      marginTop: 4,
    },
    item: {
      flexDirection: "row",
      gap: 10,
      alignItems: "center",
      minHeight: 44,
      paddingVertical: 8,
    },
    specify: { gap: 8, marginTop: 10 },
    input: {
      minHeight: 48,
      borderWidth: 1,
      borderColor: residentColors.border,
      borderRadius: 16,
      padding: 12,
      color: residentColors.ink,
      backgroundColor: residentColors.surface,
      fontSize: 13,
    },
  });
}
