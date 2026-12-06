"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import {
  isBundledThemeId,
  isThemeDensity,
  isThemeMode,
  persistThemeSetting,
} from "@/lib/theme-cookie";
import {
  BUNDLED_THEME_OPTIONS,
  DEFAULT_THEME_ID,
  type ThemeDensity,
  type ThemeId,
  type ThemeMode,
  type ThemeOption,
} from "./types";

export interface ThemeContextValue {
  themeId: ThemeId;
  mode: ThemeMode;
  density: ThemeDensity;
  setThemeId: (id: ThemeId) => void;
  setMode: (mode: ThemeMode) => void;
  setDensity: (density: ThemeDensity) => void;
  availableThemes: readonly ThemeOption[];
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({
  defaultThemeId = DEFAULT_THEME_ID,
  defaultMode = "system",
  defaultDensity = "comfortable",
  availableThemes = BUNDLED_THEME_OPTIONS,
  children,
}: {
  defaultThemeId?: ThemeId;
  defaultMode?: ThemeMode;
  defaultDensity?: ThemeDensity;
  availableThemes?: readonly ThemeOption[];
  children: React.ReactNode;
}) {
  const [themeId, setThemeIdState] = useState<ThemeId>(defaultThemeId);
  const [mode, setModeState] = useState<ThemeMode>(defaultMode);
  const [density, setDensityState] = useState<ThemeDensity>(defaultDensity);

  const setThemeId = useCallback((id: ThemeId) => {
    if (!isBundledThemeId(id) || !availableThemes.some((theme) => theme.id === id)) return;
    document.documentElement.setAttribute("data-theme", id);
    persistThemeSetting("theme", id);
    setThemeIdState(id);
  }, [availableThemes]);

  const setMode = useCallback((nextMode: ThemeMode) => {
    if (!isThemeMode(nextMode)) return;
    document.documentElement.setAttribute("data-mode", nextMode);
    persistThemeSetting("mode", nextMode);
    setModeState(nextMode);
  }, []);

  const setDensity = useCallback((nextDensity: ThemeDensity) => {
    if (!isThemeDensity(nextDensity)) return;
    document.documentElement.setAttribute("data-density", nextDensity);
    persistThemeSetting("density", nextDensity);
    setDensityState(nextDensity);
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        themeId,
        mode,
        density,
        setThemeId,
        setMode,
        setDensity,
        availableThemes,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useStoreTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context) return context;

  return {
    themeId: DEFAULT_THEME_ID,
    mode: "system",
    density: "comfortable",
    setThemeId: () => undefined,
    setMode: () => undefined,
    setDensity: () => undefined,
    availableThemes: BUNDLED_THEME_OPTIONS,
  };
}
