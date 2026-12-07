import { randomUUID } from "expo-crypto";
import { supabase } from "../../supabase/client";

// Native data adapter for the same catalog and RPCs used by src/features/waste.
export type WasteCategory = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  sort_order: number;
};
export type WasteSubcategory = {
  id: string;
  category_id: string;
  name: string;
  parent_group: string | null;
  active: boolean;
  sort_order: number;
  requires_custom: boolean;
};
export type WasteCatalog = {
  categories: WasteCategory[];
  subcategories: WasteSubcategory[];
  maxWeightKg: number;
};
export type WasteItem = {
  category_id: string;
  subcategory_id: string;
  weight_kg: number;
  custom_subcategory: string;
};
export type WasteEntry = {
  id: string;
  measurement_date: string;
  total_weight: number;
  average_per_day: number;
  status: string;
  notes: string | null;
  items?: WasteItem[];
};

export function calculateWasteTotals(items: Pick<WasteItem, "weight_kg">[], days = 1) {
  const grams = items.reduce(
    (sum, item) =>
      sum +
      (Number.isFinite(item.weight_kg) && item.weight_kg > 0
        ? Math.round(item.weight_kg * 1000)
        : 0),
    0,
  );
  const total_weight = grams / 1000;
  return {
    total_weight,
    average_per_day: days > 0 ? Math.round((total_weight / days) * 1000) / 1000 : 0,
  };
}

export async function loadWasteCatalog(): Promise<WasteCatalog> {
  const [categories, subcategories, settings] = await Promise.all([
    supabase.from("waste_categories").select("id,name,slug,active,sort_order").order("sort_order"),
    supabase
      .from("waste_subcategories")
      .select("id,category_id,name,parent_group,active,sort_order,requires_custom")
      .order("sort_order"),
    supabase.from("waste_recording_settings").select("max_weight_kg").eq("id", true).single(),
  ]);
  const error = categories.error || subcategories.error || settings.error;
  if (error) throw error;
  if (!settings.data?.max_weight_kg) throw new Error("Waste recording settings are unavailable.");
  return {
    categories: (categories.data || []) as WasteCategory[],
    subcategories: (subcategories.data || []) as WasteSubcategory[],
    maxWeightKg: settings.data.max_weight_kg,
  };
}

export async function loadWasteHistory() {
  const result = await supabase.rpc("resident_waste_history", {
    p_category_id: null,
    p_date_from: null,
    p_date_to: null,
    p_search: null,
    p_limit: 30,
    p_offset: 0,
  });
  if (result.error) throw result.error;
  const data = result.data as { entries?: WasteEntry[]; total?: number } | null;
  return { entries: data?.entries || [], total: data?.total || 0 };
}

export async function saveWasteRecord(input: {
  measurementDate: string;
  days: number;
  address: string;
  zone: string;
  notes: string;
  items: WasteItem[];
  catalog: WasteCatalog;
  requestId?: string;
}) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.measurementDate) ||
    input.measurementDate > new Date().toISOString().slice(0, 10)
  )
    throw new Error("Choose a valid measurement date that is not in the future.");
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > 366)
    throw new Error("Measurement days must be between 1 and 366.");
  if (!input.items.length || input.items.length > 50)
    throw new Error("Add between 1 and 50 waste items.");
  for (const item of input.items) {
    const category = input.catalog.categories.find(
      (row) => row.id === item.category_id && row.active,
    );
    const subcategory = input.catalog.subcategories.find(
      (row) => row.id === item.subcategory_id && row.category_id === item.category_id && row.active,
    );
    if (!category || !subcategory)
      throw new Error("Select an available waste category and subcategory.");
    if (
      !Number.isFinite(item.weight_kg) ||
      item.weight_kg <= 0 ||
      item.weight_kg > input.catalog.maxWeightKg ||
      Math.abs(item.weight_kg * 1000 - Math.round(item.weight_kg * 1000)) > 0.000001
    )
      throw new Error("Enter a valid weight with at most three decimal places.");
    if (subcategory.requires_custom && !item.custom_subcategory.trim())
      throw new Error("Specify the type of waste.");
  }
  const result = await supabase.rpc("save_household_waste_entry", {
    p_entry: {
      measurement_date: input.measurementDate,
      measurement_days: input.days,
      household_address: input.address.trim(),
      zone: input.zone,
      purok: null,
      notes: input.notes.trim(),
      household_members: null,
      photo_path: null,
      client_request_id: input.requestId || randomUUID(),
    },
    p_items: input.items.map((item) => ({
      ...item,
      custom_subcategory: input.catalog.subcategories.find((row) => row.id === item.subcategory_id)
        ?.requires_custom
        ? item.custom_subcategory.trim()
        : null,
    })),
    p_entry_id: null,
  });
  if (result.error) throw result.error;
  return result.data as string;
}
