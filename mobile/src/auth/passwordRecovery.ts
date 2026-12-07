import * as Linking from "expo-linking";
import { supabase } from "../supabase/client";

export const passwordRecoveryRedirectTo = Linking.createURL("/reset-password");

function recoveryParams(url: string) {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  hash.forEach((value, key) => params.set(key, value));
  return params;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: passwordRecoveryRedirectTo,
  });
  if (error) throw error;
}

export async function establishPasswordRecoverySession(url: string | null): Promise<boolean> {
  if (!url) return false;
  const params = recoveryParams(url);
  const authError = params.get("error_description") || params.get("error");
  if (authError) throw new Error(authError);

  const code = params.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return true;
  }

  if (params.get("type") !== "recovery") return false;

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (!accessToken || !refreshToken) {
    throw new Error("This reset link is invalid or expired. Request a new link.");
  }

  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (error) throw error;
  return true;
}

export async function updateRecoveredPassword(password: string): Promise<void> {
  const { data, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!data.session) throw new Error("This reset link is invalid or expired. Request a new link.");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;

  const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
  if (signOutError) throw signOutError;
}
