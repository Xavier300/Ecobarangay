import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Alert, AppState } from "react-native";
import * as Network from "expo-network";
import {
  connectionFailed,
  isConnectionError,
  networkAvailable,
  subscribeConnection,
} from "../offline/connection";
import {
  forgetAccount,
  pendingActions,
  saveAccount,
  savedAccount,
  type OfflineProfile,
} from "../offline/store";
import { setVerifiedAccount, syncSavedActions } from "../offline/actions";
import { supabase } from "../supabase/client";
import { trustedRole, type MobileRole } from "./roles";
import { unregisterCurrentPushToken } from "../notifications/registration";

type Profile = OfflineProfile;
type AuthContextValue = {
  session: Session | null;
  user: { id: string; email?: string } | null;
  offline: boolean;
  syncRevision: number;
  role: MobileRole | null;
  profile: Profile | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refreshRole: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<AuthContextValue["user"]>(null);
  const [offline, setOffline] = useState(false);
  const [syncRevision, setSyncRevision] = useState(0);
  const [role, setRole] = useState<MobileRole | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const busy = useRef(false);
  const activityAttempt = useRef({ actor: "", time: 0 });

  const restoreOffline = useCallback(() => {
    const account = savedAccount();
    setVerifiedAccount(null);
    setOffline(true);
    setSession(null);
    setUser(account?.user || null);
    setRole(account?.role || null);
    setProfile(account?.profile || null);
    setError(
      account ? null : "Connect to the internet to verify your account before using offline mode.",
    );
  }, []);

  const refreshRole = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const current = ++requestId.current;
    setRefreshing(true);
    try {
      if (!(await networkAvailable())) {
        restoreOffline();
        return;
      }
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const currentSession = sessionData.session;
      if (!currentSession) {
        if (current === requestId.current) {
          setSession(null);
          setUser(null);
          forgetAccount();
          setVerifiedAccount(null);
          setRole(null);
          setProfile(null);
          setError(null);
        }
        return;
      }
      if (current === requestId.current) {
        setSession(currentSession);
        setUser({ id: currentSession.user.id, email: currentSession.user.email });
      }
      // Only live verification permits syncing; cached identities permit local mobile access.
      const { data: identity, error: identityError } = await supabase.auth.getUser();
      if (identityError || !identity.user || identity.user.id !== currentSession.user.id)
        throw identityError || new Error("Session expired. Please sign in again.");
      const [rolesResult, profileResult] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", identity.user.id),
        supabase
          .from("profiles")
          .select("full_name,phone,zone,status,avatar_url")
          .eq("id", identity.user.id)
          .maybeSingle(),
      ]);
      if (rolesResult.error) throw rolesResult.error;
      if (profileResult.error) throw profileResult.error;
      if (!profileResult.data || profileResult.data.status === "Disabled")
        throw new Error("This account is disabled. Contact the barangay administrator.");
      const latestRole = trustedRole(rolesResult.data);
      if (current === requestId.current) {
        setSession(currentSession);
        setRole(latestRole);
        setProfile(profileResult.data);
        setError(null);
        setUser({ id: identity.user.id, email: identity.user.email });
        setOffline(false);
        // Reuse foreground live verification; never send cached/offline activity.
        if (AppState.currentState === "active") {
          const previous = activityAttempt.current;
          if (previous.actor !== identity.user.id || Date.now() - previous.time >= 60000) {
            activityAttempt.current = { actor: identity.user.id, time: Date.now() };
            // A telemetry failure must not invalidate a successfully verified login.
            void Promise.resolve()
              .then(() => supabase.rpc("record_user_activity"))
              .then(
                () => {},
                () => {},
              );
          }
        }
        saveAccount(
          { id: identity.user.id, email: identity.user.email },
          latestRole,
          profileResult.data,
        );
        const account = savedAccount();
        setVerifiedAccount(account);
        if (
          account &&
          pendingActions(account.user.id).some((action) => action.status === "pending")
        ) {
          await syncSavedActions(account);
          if (current === requestId.current) setSyncRevision((value) => value + 1);
        }
      }
    } catch (cause) {
      if (current === requestId.current) {
        if (isConnectionError(cause)) {
          connectionFailed();
          restoreOffline();
          return;
        }
        setVerifiedAccount(null);
        forgetAccount();
        setRole(null);
        setProfile(null);
        setError(cause instanceof Error ? cause.message : "Could not verify your account.");
      }
    } finally {
      busy.current = false;
      if (current === requestId.current) {
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [restoreOffline]);

  useEffect(() => {
    void refreshRole();
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        ++requestId.current;
        setSession(null);
        setUser(null);
        forgetAccount();
        setVerifiedAccount(null);
        setRole(null);
        setProfile(null);
        setError(null);
        setLoading(false);
        setRefreshing(false);
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        // Defer Supabase calls until the auth callback releases its internal lock.
        setTimeout(() => {
          void refreshRole();
        }, 0);
      }
    });
    const appState = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        supabase.auth.startAutoRefresh();
        void refreshRole();
      } else supabase.auth.stopAutoRefresh();
    });
    const network = Network.addNetworkStateListener((state) => {
      if (state.isConnected === false || state.isInternetReachable === false) {
        connectionFailed();
        restoreOffline();
      } else void refreshRole();
    });
    const unsubscribeConnection = subscribeConnection((disconnected) => {
      if (disconnected) restoreOffline();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refreshRole();
    }, 30000);
    return () => {
      clearInterval(timer);
      unsubscribeConnection();
      network.remove();
      listener.subscription.unsubscribe();
      appState.remove();
    };
  }, [refreshRole, restoreOffline]);

  async function signIn(email: string, password: string) {
    if (!(await networkAvailable()))
      throw new Error("Internet is required to sign in for the first time.");
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) throw signInError;
    await refreshRole();
  }
  async function signOut() {
    const actions = user ? pendingActions(user.id) : [];
    if (actions.length) {
      Alert.alert(
        "Saved actions on this phone",
        "Sync your saved actions before signing out, or remove them from Saved actions. They have not all been received by the barangay.",
      );
      return;
    }
    setVerifiedAccount(null);
    if (!offline) await unregisterCurrentPushToken().catch(() => {});
    const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
    if (signOutError && !isConnectionError(signOutError)) {
      Alert.alert("Could not sign out", "Connect to the internet and try again.");
      return;
    }
    ++requestId.current;
    // The SDK normally removes local sessions even when logout cannot reach the server.
    // Also clear storage if refreshing an expired session prevented its logout path.
    localStorage.removeItem("sb-eb-mobile-auth");
    localStorage.removeItem("sb-eb-mobile-auth-user");
    localStorage.removeItem("sb-eb-mobile-auth-code-verifier");
    supabase.auth.stopAutoRefresh();
    setSession(null);
    setUser(null);
    forgetAccount();
    setRole(null);
    setProfile(null);
    setError(null);
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        offline,
        syncRevision,
        role,
        profile,
        loading,
        refreshing,
        error,
        refreshRole,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("AuthProvider is missing.");
  return context;
}
