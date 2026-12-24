"use client";

import * as React from "react";
import { createClient } from "@/lib/supabase/client";
import { getBusinessSettings } from "@/modules/settings/business-settings.service";
import { BusinessSettingsRecord } from "@/modules/settings/business-settings.schema";
import { UserRole } from "@/types/auth.types";

export interface AppUserSession {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AppPermissions {
  canPos: boolean;
  canWarehouse: boolean;
  canManageCustomers: boolean;
  canManageOrders: boolean;
}

interface AppSessionContextValue {
  user: AppUserSession;
  permissions: AppPermissions;
  businessSettings: BusinessSettingsRecord | null;
  logoUrl: string | null;
  updateLogo: (url: string | null) => void;
  refreshSession: () => Promise<void>;
  isLoading: boolean;
}

const DEFAULT_USER: AppUserSession = {
  id: "",
  name: "AquaTrack User",
  email: "",
  role: "staff",
};

const DEFAULT_PERMISSIONS: AppPermissions = {
  canPos: false,
  canWarehouse: false,
  canManageCustomers: false,
  canManageOrders: false,
};

const AppSessionContext = React.createContext<AppSessionContextValue>({
  user: DEFAULT_USER,
  permissions: DEFAULT_PERMISSIONS,
  businessSettings: null,
  logoUrl: null,
  updateLogo: () => {},
  refreshSession: async () => {},
  isLoading: false,
});

const CACHE_KEY = "aquatrack_session_v1";
// Shell identity/settings change rarely; a short TTL removes two cross-region
// round trips from every hard navigation without risking stale permissions.
const CACHE_TTL_MS = 5 * 60 * 1000;

interface SessionCache {
  user: AppUserSession;
  permissions: AppPermissions;
  businessSettings: BusinessSettingsRecord | null;
  logoUrl: string | null;
  cachedAt?: number;
}

function readSessionCache(): SessionCache | null {
  if (typeof window === "undefined") return null;
  try {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached) as Partial<SessionCache>;
    if (!parsed?.user) return null;
    return {
      user: parsed.user,
      permissions: parsed.permissions ?? DEFAULT_PERMISSIONS,
      businessSettings: parsed.businessSettings ?? null,
      logoUrl: parsed.logoUrl ?? null,
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

function writeSessionCache(cache: SessionCache) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ ...cache, cachedAt: Date.now() })
    );
  } catch {
    // Storage can be unavailable (private mode / quota); state still works.
  }
}

export function AppSessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<AppUserSession>(DEFAULT_USER);
  const [permissions, setPermissions] = React.useState<AppPermissions>(
    DEFAULT_PERMISSIONS
  );
  const [businessSettings, setBusinessSettings] =
    React.useState<BusinessSettingsRecord | null>(null);
  const [logoUrl, setLogoUrl] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const inFlightRef = React.useRef<Promise<void> | null>(null);

  const loadData = React.useCallback((force = false): Promise<void> => {
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const run = async () => {
      const cached = readSessionCache();

      try {
        const supabase = createClient();
        // getSession() reads the (already middleware-refreshed) token from
        // local storage/cookies. No Auth server round trip.
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const authUser = session?.user;

        if (!authUser) {
          setUser(DEFAULT_USER);
          setPermissions(DEFAULT_PERMISSIONS);
          return;
        }

        const cacheMatchesUser = cached?.user?.id === authUser.id;
        if (cached && !cacheMatchesUser) {
          // Different user logged in on the same device: wipe stale owner/staff cache immediately.
          try {
            sessionStorage.removeItem(CACHE_KEY);
          } catch {
            // Ignore
          }
          setUser(DEFAULT_USER);
          setPermissions(DEFAULT_PERMISSIONS);
        }

        const cacheIsFresh =
          !force &&
          cacheMatchesUser &&
          typeof cached.cachedAt === "number" &&
          Date.now() - cached.cachedAt < CACHE_TTL_MS;

        if (cacheIsFresh) {
          // Same user, recently verified: keep the hydrated values and skip
          // the profile + business-settings network calls entirely.
          return;
        }

        setIsLoading(true);

        // Profile and settings are independent; fetch them concurrently.
        const [profileRes, settingsRes] = await Promise.all([
          supabase
            .from("profiles")
            .select(
              "full_name, role, can_pos, can_warehouse, can_manage_customers, can_manage_orders"
            )
            .eq("id", authUser.id)
            .maybeSingle(),
          getBusinessSettings(),
        ]);

        const profile = profileRes.data;
        const role =
          (profile?.role as UserRole) ||
          (authUser.user_metadata?.role as UserRole) ||
          "staff";

        const newUser: AppUserSession = {
          id: authUser.id,
          name: profile?.full_name || authUser.email?.split("@")[0] || "User",
          email: authUser.email || "",
          role,
        };

        const newPermissions: AppPermissions = {
          canPos: !!profile?.can_pos,
          canWarehouse: !!profile?.can_warehouse,
          canManageCustomers: !!profile?.can_manage_customers,
          canManageOrders: !!profile?.can_manage_orders,
        };

        // Keep previously cached settings if the read fails transiently
        // instead of blanking the shell branding.
        const settingsOk = settingsRes.success && !!settingsRes.data;
        const newSettings = settingsOk
          ? settingsRes.data!
          : cached?.businessSettings ?? null;
        const newLogo = settingsOk
          ? newSettings?.logo_url ?? null
          : cached?.logoUrl ?? null;

        setUser(newUser);
        setPermissions(newPermissions);
        setBusinessSettings(newSettings);
        setLogoUrl(newLogo);

        writeSessionCache({
          user: newUser,
          permissions: newPermissions,
          businessSettings: newSettings,
          logoUrl: newLogo,
        });
      } catch {
        // Keep cached/hydrated state on transient failures.
      } finally {
        setIsLoading(false);
      }
    };

    const promise = run().finally(() => {
      inFlightRef.current = null;
    });
    inFlightRef.current = promise;
    return promise;
  }, []);

  React.useEffect(() => {
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        try {
          sessionStorage.removeItem(CACHE_KEY);
        } catch {
          // Storage may be unavailable; in-memory reset still applies.
        }
        setUser(DEFAULT_USER);
        setPermissions(DEFAULT_PERMISSIONS);
        setBusinessSettings(null);
        setLogoUrl(null);
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        void loadData(true);
      }
    });

    const handlePageRestore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void loadData(true);
      }
    };

    window.addEventListener("pageshow", handlePageRestore);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("pageshow", handlePageRestore);
    };
  }, [loadData]);

  React.useEffect(() => {
    // Hydrate cached shell identity/branding after mount so the server HTML
    // and the first client render match (no hydration re-render).
    const cached = readSessionCache();
    if (cached) {
      setUser(cached.user);
      setPermissions(cached.permissions);
      setBusinessSettings(cached.businessSettings);
      setLogoUrl(cached.logoUrl);
    }

    void loadData();

    const handleLogoUpdate = (e: Event) => {
      const customEvt = e as CustomEvent<string | null>;
      if (customEvt.detail !== undefined) {
        setLogoUrl(customEvt.detail);
        const cached = readSessionCache();
        if (cached) {
          writeSessionCache({ ...cached, logoUrl: customEvt.detail });
        }
      } else {
        void loadData(true);
      }
    };

    window.addEventListener("aquatrack_logo_updated", handleLogoUpdate);
    return () => {
      window.removeEventListener("aquatrack_logo_updated", handleLogoUpdate);
    };
  }, [loadData]);

  const updateLogo = React.useCallback((url: string | null) => {
    setLogoUrl(url);
    const cached = readSessionCache();
    if (cached) {
      writeSessionCache({ ...cached, logoUrl: url });
    }
  }, []);

  const refreshSession = React.useCallback(async () => {
    await loadData(true);
  }, [loadData]);

  const value = React.useMemo<AppSessionContextValue>(
    () => ({
      user,
      permissions,
      businessSettings,
      logoUrl,
      updateLogo,
      refreshSession,
      isLoading,
    }),
    [user, permissions, businessSettings, logoUrl, updateLogo, refreshSession, isLoading]
  );

  return (
    <AppSessionContext.Provider value={value}>
      {children}
    </AppSessionContext.Provider>
  );
}

export function useAppSession() {
  return React.useContext(AppSessionContext);
}
