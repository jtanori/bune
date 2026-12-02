"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

type ConsentState = "pending" | "essential" | "all";

interface CookiePreferences {
  analytics: boolean;
  marketing: boolean;
}

interface CookieConsentContextType {
  consentState: ConsentState;
  preferences: CookiePreferences;
  isBannerVisible: boolean;
  isPreferencesOpen: boolean;
  acceptAll: () => void;
  acceptEssential: () => void;
  openPreferences: () => void;
  closePreferences: () => void;
  savePreferences: (prefs: CookiePreferences) => void;
}

const CookieConsentContext = createContext<CookieConsentContextType | undefined>(undefined);
const CONSENT_COOKIE_NAME = "commerce_cookie_consent";

export function CookieConsentProvider({ children }: { children: React.ReactNode }) {
  const [consentState, setConsentState] = useState<ConsentState>("pending");
  const [preferences, setPreferences] = useState<CookiePreferences>({ analytics: false, marketing: false });
  const [isBannerVisible, setIsBannerVisible] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

  useEffect(() => {
    const match = document.cookie.match(new RegExp(`(^| )${CONSENT_COOKIE_NAME}=([^;]+)`));
    const rawValue = match?.[2];
    if (rawValue) {
      try {
        const parsed = JSON.parse(decodeURIComponent(rawValue));
        setConsentState(parsed.state || "essential");
        if (parsed.prefs) {
          setPreferences({
            analytics: Boolean(parsed.prefs.analytics),
            marketing: Boolean(parsed.prefs.marketing),
          });
        }
      } catch {
        setIsBannerVisible(true);
      }
    } else {
      setIsBannerVisible(true);
    }
  }, []);

  const setConsentCookie = (state: ConsentState, prefs: CookiePreferences) => {
    const value = encodeURIComponent(JSON.stringify({ state, prefs, timestamp: new Date().toISOString() }));
    document.cookie = `${CONSENT_COOKIE_NAME}=${value}; path=/; max-age=31536000; SameSite=Lax`;
    setConsentState(state);
    setPreferences(prefs);
    setIsBannerVisible(false);
  };

  const acceptAll = () => setConsentCookie("all", { analytics: true, marketing: true });
  const acceptEssential = () => setConsentCookie("essential", { analytics: false, marketing: false });
  const openPreferences = () => setIsPreferencesOpen(true);
  const closePreferences = () => setIsPreferencesOpen(false);
  const savePreferences = (prefs: CookiePreferences) => {
    setConsentCookie(prefs.analytics || prefs.marketing ? "all" : "essential", prefs);
    setIsPreferencesOpen(false);
  };

  return (
    <CookieConsentContext.Provider
      value={{
        consentState,
        preferences,
        isBannerVisible,
        isPreferencesOpen,
        acceptAll,
        acceptEssential,
        openPreferences,
        closePreferences,
        savePreferences,
      }}
    >
      {children}
    </CookieConsentContext.Provider>
  );
}

export function useCookieConsent() {
  const context = useContext(CookieConsentContext);
  if (context === undefined) {
    throw new Error("useCookieConsent must be used within a CookieConsentProvider");
  }
  return context;
}
