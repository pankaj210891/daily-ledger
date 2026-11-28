import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  api,
  AccountSettings,
  AccountSettingsPatch,
  clearSessionMarker,
  getToken,
  hadSession,
  setToken,
} from "../api";

export function useSession() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [householdId, setHouseholdId] = useState("");
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState("");
  const [settings, setSettings] = useState<AccountSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = settings?.theme || "light";
  }, [settings]);

  useEffect(() => {
    if (!user) {
      setSettings(null);
      setSettingsLoading(false);
      return;
    }
    let active = true;
    setSettingsLoading(true);
    void api
      .settings()
      .then((result) => {
        if (active) setSettings(result);
      })
      .catch(() => {
        if (active) setSettings(null);
      })
      .finally(() => {
        if (active) setSettingsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const authenticate = useCallback(
    (name: string, email: string, nextHouseholdId: string) => {
      setAuthNotice("");
      setUser(name);
      setUserEmail(email);
      setHouseholdId(nextHouseholdId);
    },
    [],
  );

  const expireSession = useCallback(
    (message: string) => {
      void queryClient.clear();
      setToken(null);
      setUser("");
      setUserEmail("");
      setHouseholdId("");
      setAuthNotice(message);
    },
    [queryClient],
  );

  async function signOut() {
    try {
      await api.signout();
    } catch {
      // Clear local session state even when the API is unavailable.
    } finally {
      queryClient.clear();
      setToken(null);
      clearSessionMarker();
      setUser("");
      setUserEmail("");
      setHouseholdId("");
      setSettings(null);
      setAuthNotice("");
    }
  }

  async function saveSettings(patch: AccountSettingsPatch) {
    const updated = await api.updateSettings(patch);
    setSettings(updated);
    setUser(updated.name);
    setUserEmail(updated.email);
    setHouseholdId(updated.householdId);
    return updated;
  }

  useEffect(() => {
    void (async () => {
      const hadPriorSession = hadSession();
      try {
        if (!getToken()) {
          const result = await api.refresh();
          setToken(result.data.accessToken);
        }
        const result = await api.me();
        setUser(result.data.name);
        setUserEmail(result.data.email);
        setHouseholdId(result.data.householdId);
      } catch {
        if (hadPriorSession)
          setAuthNotice("Your session expired. Sign in again.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return {
    user,
    userEmail,
    householdId,
    loading,
    authNotice,
    settings: settings || undefined,
    settingsLoading,
    setAuthNotice,
    authenticate,
    expireSession,
    signOut,
    saveSettings,
  };
}
