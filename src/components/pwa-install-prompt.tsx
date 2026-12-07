"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const subscribeNoop = () => () => {};

// Browser-only values. The server snapshot is a safe default (render null, no
// iOS card) so hydration matches; React swaps in the client snapshot after
// hydration without a set-state-in-effect.
function useIsDismissedStored() {
  return useSyncExternalStore(
    subscribeNoop,
    () => localStorage.getItem("pwa-install-dismissed") !== null,
    () => true
  );
}

function useIsIos() {
  return useSyncExternalStore(
    subscribeNoop,
    () => /iphone|ipad|ipod/i.test(navigator.userAgent),
    () => false
  );
}

function useIsStandalone() {
  return useSyncExternalStore(
    subscribeNoop,
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true,
    () => false
  );
}

export function PwaInstallPrompt() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  // Set when the user dismisses in this session; localStorage covers later visits.
  const [dismissedThisSession, setDismissedThisSession] = useState(false);
  const dismissedStored = useIsDismissedStored();
  const dismissed = dismissedThisSession || dismissedStored;
  const isIos = useIsIos();
  const isStandalone = useIsStandalone();

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  function handleDismiss() {
    localStorage.setItem("pwa-install-dismissed", "1");
    setDismissedThisSession(true);
    setPrompt(null);
  }

  async function handleInstall() {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setPrompt(null);
  }

  if (isStandalone || dismissed) return null;

  // Android / Chrome: native install prompt available
  if (prompt) {
    return (
      <Card className="mx-4 mb-2 border-primary/30 bg-primary/5">
        <CardContent className="flex items-center justify-between py-3 px-4">
          <div className="flex items-center gap-3">
            <Download className="h-5 w-5 text-primary shrink-0" />
            <div>
              <p className="text-sm font-medium">Install App</p>
              <p className="text-xs text-muted-foreground">Add to home screen for the best experience</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button size="sm" onClick={handleInstall}>Install</Button>
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={handleDismiss} aria-label="Dismiss install prompt">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // iOS Safari: manual instructions
  if (isIos) {
    return (
      <Card className="mx-4 mb-2 border-primary/30 bg-primary/5">
        <CardContent className="flex items-center justify-between py-3 px-4">
          <div className="flex items-center gap-3">
            <Download className="h-5 w-5 text-primary shrink-0" />
            <p className="text-xs text-muted-foreground">
              Tap <strong>Share</strong> then <strong>Add to Home Screen</strong> to install
            </p>
          </div>
          <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={handleDismiss} aria-label="Dismiss install prompt">
            <X className="h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    );
  }

  return null;
}
