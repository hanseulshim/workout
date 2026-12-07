"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { BottomNav } from "@/components/layout/bottom-nav";
import { Header } from "@/components/layout/header";
import { Sidebar } from "@/components/layout/sidebar";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { ActiveWorkoutBanner } from "@/components/workout/active-workout-banner";
import { TimezoneSync } from "@/components/timezone-sync";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  
  // The active workout page is /workout/[id], but not /workout/start
  const isActiveWorkoutPage = pathname.startsWith("/workout/") && pathname !== "/workout/start";

  // Expose the sticky header height so page content can stick below it.
  const stickyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stickyRef.current;
    const root = document.documentElement;
    if (!el) {
      root.style.setProperty("--app-sticky-h", "0px");
      return;
    }
    const update = () => root.style.setProperty("--app-sticky-h", `${el.offsetHeight}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isActiveWorkoutPage]);

  return (
    <div className="min-h-dvh">
      <Sidebar />
      <div className="flex min-h-dvh flex-col md:pl-56">
        {!isActiveWorkoutPage && (
          <div ref={stickyRef} className="sticky top-0 z-40">
            <Header />
            <ActiveWorkoutBanner />
          </div>
        )}
        {!isActiveWorkoutPage && <PwaInstallPrompt />}
        <TimezoneSync />
        <main
          className={
            isActiveWorkoutPage
              ? "flex-1 pb-[calc(2rem+env(safe-area-inset-bottom))]"
              : "flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-8 md:px-8"
          }
        >
          <div className="max-w-4xl mx-auto">
            {children}
          </div>
        </main>
        {!isActiveWorkoutPage && <BottomNav />}
      </div>
    </div>
  );
}
