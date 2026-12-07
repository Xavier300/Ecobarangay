import { supabase } from "../supabase/client";

export const PUSH_TOKEN_KEY = "ecobarangay_expo_push_token";

export async function saveRegisteredPushToken(token: string) {
  localStorage.setItem(PUSH_TOKEN_KEY, token);
}

export async function unregisterCurrentPushToken() {
  const token = localStorage.getItem(PUSH_TOKEN_KEY);
  if (!token) return;
  const result = await supabase.rpc("unregister_push_token", { p_expo_push_token: token });
  if (result.error) throw result.error;
  localStorage.removeItem(PUSH_TOKEN_KEY);
}
