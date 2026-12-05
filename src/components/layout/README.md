# layout

Responsive application chrome providing mobile top header, mobile bottom navigation bar with overflow menu, and desktop left sidebar.

## Interface

- `[header.tsx:Header]` — Sticky mobile top header (`md:hidden`) displaying the app icon and title.
- `[bottom-nav.tsx:BottomNav]` — Fixed mobile bottom navigation bar (`md:hidden`) with links to `/`, `/routines`, `/history`, `/progress`, `/exercises`, plus a "More" popover menu containing `/import` and sign-out. The "More" trigger is highlighted when the menu is open or `pathname.startsWith("/import")`.
- `[sidebar.tsx:Sidebar]` — Fixed desktop left sidebar (`hidden md:flex`) with links to `/`, `/routines`, `/history`, `/progress`, `/exercises`, `/import`, and a footer `<LogoutButton showLabel />`.

## Invariants

- `[header.tsx:Header]` pads the top with `pt-safe`. `[bottom-nav.tsx:BottomNav]` puts `pb-safe` on the `<nav>`, outside the fixed `h-16` row, and the More menu sits at `bottom: 4rem + safe-area-inset-bottom`. `src/app/(app)/layout.tsx` adds the same inset to `main` bottom padding.

- `[bottom-nav.tsx:BottomNav]`, `[sidebar.tsx:Sidebar]` — Active link detection uses exact match (`pathname === "/"`) for the root route and prefix match (`pathname.startsWith(href)`) for all other routes.
- `[bottom-nav.tsx:BottomNav]` — The "More" dialog menu closes on `Escape` (window `keydown` listener registered only while `menuOpen`) or backdrop click. The sign-out button is disabled while `loggingOut`; the menu closes only after a successful sign-out.
- `[header.tsx:Header]`, `[bottom-nav.tsx:BottomNav]`, `[sidebar.tsx:Sidebar]` — Mobile (`md:hidden`) and desktop (`hidden md:flex`) navigation shells are mutually exclusive at the `md` breakpoint.

## Side Effects

- `[bottom-nav.tsx:BottomNav]` — `handleLogout` calls `supabase.auth.signOut()`; on error emits `toast.error("Failed to sign out")` and aborts, otherwise resets active workout state via `useWorkoutStore().endWorkout()`, closes the menu, and navigates via `router.push("/auth/login")` + `router.refresh()`.
- `[bottom-nav.tsx:BottomNav]` — Adds/removes a `window` `keydown` listener while the "More" menu is open.
- `[sidebar.tsx:Sidebar]` — Delegates sign-out side effects (including `endWorkout()` and error toast) to `LogoutButton` from `@/components/auth/logout-button`.

## Verification

```bash
bun test
npm run lint && npm run build
```
