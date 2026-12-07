import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { supabase } from "../supabase/client";

// The native scheme is configured in app.json. This URL must also be allowed
// under Supabase Auth > URL Configuration > Redirect URLs.
const redirectTo = Linking.createURL("/login");

export async function signInWithGoogle(): Promise<void> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data.url) throw new Error("Google sign-in could not be started.");

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== "success") return;

  const returnedUrl = new URL(result.url);
  const params = new URLSearchParams(returnedUrl.hash.slice(1) || returnedUrl.search.slice(1));
  const authError = params.get("error_description") || params.get("error");
  if (authError) throw new Error(authError);
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (!accessToken || !refreshToken)
    throw new Error("Google did not return a valid sign-in session.");
  const sessionResult = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (sessionResult.error) throw sessionResult.error;
}
