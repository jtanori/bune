"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * OfflineNotice — the "you are offline" state for the shared shell (state 5).
 *
 * Placement: the localized root layout, directly under the header, so the state
 * is present on every route — storefront, account, and admin alike — without
 * each route re-implementing it.
 *
 * Six decisions worth stating, because each one is a trap the naive version
 * falls into:
 *
 * 1. **Initial state is optimistic.** The first render assumes online. The
 *    server cannot know the browser's connectivity, and rendering "offline" into
 *    the SSR HTML would flash a false alarm on every first paint. The real value
 *    arrives in an effect, one frame later.
 * 2. **Nothing is said when the connection was never lost.** The "back online"
 *    confirmation only renders after an actual offline → online transition;
 *    otherwise a person who opens the page online is told "Back online" for no
 *    reason.
 * 3. **No automatic refresh.** A reload while a checkout form or a product edit
 *    is half-filled destroys the customer's work. The notice offers an explicit
 *    "Try again" that reloads only when pressed.
 * 4. **`role="status"`, not `role="alert"`.** Losing connectivity is important
 *    but not an error the person caused; the atom announces it politely.
 * 5. **It never claims what it cannot see.** A `navigator.onLine === true` value
 *    means "there is a network interface", not "the store is reachable", so the
 *    copy speaks about the connection, not about orders or data.
 * 6. **The retry is a real control**, keyboard-reachable, with a localized name.
 */
export function OfflineNotice() {
  const t = useTranslations("common");
  const [isOffline, setIsOffline] = useState(false);
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined") return;

    const goOffline = () => {
      setIsOffline(true);
      setWasOffline(true);
    };
    const goOnline = () => setIsOffline(false);

    // Synchronize with the browser after mount: the server render assumed
    // online, and the page may have been opened from a cache while offline.
    // This goes through `goOffline` rather than setting the flag directly, so a
    // page opened offline still announces recovery when the connection returns;
    // otherwise `wasOffline` stayed false and the confirmation was skipped.
    if (navigator.onLine) {
      setIsOffline(false);
    } else {
      goOffline();
    }

    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  // ARIA22: a live region must already exist when its message arrives. Mounting
  // the `role="status"` container on the transition — rather than rendering it
  // empty from the start — means assistive technology often misses the change.
  // So the region is always present and only its *text* is conditional; the
  // visible banner stays conditional so nobody sees wallpaper.
  const announcement = isOffline ? t("offlineTitle") : wasOffline ? t("offlineRestored") : "";

  return (
    <>
      <p role="status" data-testid="offline-announcement" className="sr-only">
        {announcement}
      </p>
      {isOffline ? (
        <div
          data-testid="offline-notice"
          data-state="offline"
          className="mx-auto w-full max-w-page px-page-x pt-3"
        >
          <Alert
            tone="warning"
            live="off"
            title={t("offlineTitle")}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.location.reload()}
                data-testid="offline-retry"
              >
                {t("offlineRetry")}
              </Button>
            }
          >
            <p className="text-sm">{t("offlineBody")}</p>
          </Alert>
        </div>
      ) : null}
    </>
  );
}
