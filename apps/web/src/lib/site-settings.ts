import { isThemeId, type ThemeId } from '@cricoraa/themes';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { rememberSiteTheme } from './theme';

/**
 * Site settings (ADR 0026): choices the admin makes for everyone, kept in the database so they
 * change without a release. The phone keeps the last ones it heard, so the next visit opens in
 * the right look and layout before the network answers.
 */

/** The signed-out home pages: score it, share it, settle it; or run the whole tournament. */
export const HOME_LAYOUTS = ['tour', 'organizer'] as const;
export type HomeLayout = (typeof HOME_LAYOUTS)[number];
export const DEFAULT_HOME_LAYOUT: HomeLayout = 'tour';

export const isHomeLayout = (value: unknown): value is HomeLayout =>
  typeof value === 'string' && (HOME_LAYOUTS as readonly string[]).includes(value);

export type SiteSettings = {
  /** Null for a theme this version of the app doesn't have: it keeps its own default. */
  theme: ThemeId | null;
  homeLayout: HomeLayout;
  updatedAt: string | null;
};

type SiteSettingsRow = { theme?: unknown; home_layout?: unknown; updated_at?: unknown };

/** The row as the app can use it, whatever the database sent. */
export function readSiteSettings(row: SiteSettingsRow | null): SiteSettings {
  return {
    theme: isThemeId(row?.theme) ? row.theme : null,
    homeLayout: isHomeLayout(row?.home_layout) ? row.home_layout : DEFAULT_HOME_LAYOUT,
    updatedAt: typeof row?.updated_at === 'string' ? row.updated_at : null,
  };
}

const HOME_LAYOUT_KEY = 'cricoraa:home-layout';
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function savedHomeLayout(): HomeLayout {
  try {
    const saved = localStorage.getItem(HOME_LAYOUT_KEY);
    return isHomeLayout(saved) ? saved : DEFAULT_HOME_LAYOUT;
  } catch {
    return DEFAULT_HOME_LAYOUT;
  }
}

function rememberHomeLayout(layout: HomeLayout) {
  if (savedHomeLayout() === layout) return;
  try {
    localStorage.setItem(HOME_LAYOUT_KEY, layout);
  } catch {
    // Private mode: the layout lasts until the page closes.
  }
  listeners.forEach((listener) => listener());
}

/** The home page the admin chose, as this phone last heard it. */
export function useHomeLayout(): HomeLayout {
  return useSyncExternalStore(subscribe, savedHomeLayout);
}

export const siteSettingsKey = ['site-settings'] as const;

/**
 * Asks for the settings once the app starts and again when the person comes back to the app
 * after a minute or more; keeps what it hears on the phone.
 */
export function useSiteSettings() {
  const query = useQuery({
    queryKey: siteSettingsKey,
    enabled: supabase !== null,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured');
      const { data, error } = await supabase
        .from('site_settings')
        .select('theme, home_layout, updated_at')
        .maybeSingle();
      if (error) throw error;
      return readSiteSettings(data);
    },
  });
  const settings = query.data;
  useEffect(() => {
    if (!settings) return;
    if (settings.theme) rememberSiteTheme(settings.theme);
    rememberHomeLayout(settings.homeLayout);
  }, [settings]);
  return query;
}
