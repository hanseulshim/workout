# app

Next.js App Router root configuring the global HTML document shell, theme and toast providers, PWA metadata/viewport, 404 page, and root error boundary.

## Interface

- `[layout.tsx:metadata]` — Root Next.js `Metadata` (`title: "Workout Tracker"`, description, `/manifest.json`, Apple touch icon, and Apple web app configuration).
- `[layout.tsx:viewport]` — Root Next.js `Viewport` (`themeColor: "#09090b"`, `width: "device-width"`, `initialScale: 1`, `viewportFit: "cover"`; user zoom is not restricted). `viewportFit: "cover"` pairs with the `black-translucent` Apple status bar so `env(safe-area-inset-*)` is non-zero. Fixed and sticky chrome must pad for it with `.pt-safe` / `.pb-safe` (`globals.css`) or `env(safe-area-inset-*)`. The `Toaster` uses `mobileOffset` to clear the top inset.
- Theme tokens (`globals.css`): the accent is lime in dark mode (default, `--primary: oklch(0.85 0.2 128)` with near-black foreground) and deep green in light mode (`oklch(0.53 0.15 136)` with white foreground). Each pairing meets WCAG AA. `--chart-1..5` is a categorical palette (lime/green, cyan, amber, violet, rose) also used for superset badges.
- `[layout.tsx:RootLayout]` — Root Server Component rendering `<html lang="en" suppressHydrationWarning>`, `GeistSans` font on `<body>`, `ThemeProvider` (`attribute="class"`, `defaultTheme="dark"`, `enableSystem`, `disableTransitionOnChange`), `{children}`, and `sonner` `Toaster` (`richColors`, `position="top-center"`).
- `[not-found.tsx:NotFound]` — App-wide 404 page with a link back to `/`.
- `[global-error.tsx:GlobalError]` — Root client error boundary rendering a standalone `<html><body>` fallback with retry button (`reset`).
- Subdirectories:
  - [`./(app)/README.md`](<./(app)/README.md>) — Authenticated application shell (`AppLayout`), dashboard (`/`), and feature routes (`exercises`, `history`, `import`, `progress`, `routines`, `workout`).
  - [`./auth/README.md`](./auth/README.md) — Authentication routes (`/auth/login`, `/auth/signup`, `/auth/callback`).

## Invariants

- `[layout.tsx:RootLayout]` — Sets `suppressHydrationWarning` on `<html>` to avoid class mismatch warnings with `ThemeProvider`.
- `[global-error.tsx:GlobalError]` — Renders its own `<html>` and `<body>` wrapper as required by Next.js root error boundaries.

## Side Effects

- `[global-error.tsx:GlobalError]` — Logs caught errors to `console.error` inside a `useEffect` whenever `error` changes.

## Verification

```bash
bun test
npm run lint && npm run build
```

`bun test` runs the repository unit suite (no tests live under `src/app`); `npm run lint && npm run build` type-checks and compiles these routes.
