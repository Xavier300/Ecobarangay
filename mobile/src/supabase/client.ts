import "expo-sqlite/localStorage/install";
import { createClient } from "@supabase/supabase-js";
import { mobileFetch } from "../offline/connection";

// Publishable credentials are safe in a mobile bundle. All data remains protected by RLS.
// These defaults match the existing EcoBarangay web project's Supabase instance.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || "https://cbyrpmknmcgujiioaoxs.supabase.co";
const key =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_Yd32r53kuJu3gmbgDo9plA_f4c26HyC";

export const supabase = createClient(url, key, {
  global: { fetch: mobileFetch },
  auth: {
    storage: localStorage,
    storageKey: "sb-eb-mobile-auth",
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
