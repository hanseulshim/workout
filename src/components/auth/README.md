# auth

Client authentication UI components for email/password sign-in, account registration, and sign-out using Supabase Auth.

## Interface

- `[login-form.tsx:LoginForm]` — Renders the sign-in card form (`email`, `password`) with link to `/auth/signup`.
- `[signup-form.tsx:SignupForm]` — Renders the account registration card form (`email`, `password`) with link to `/auth/login`.
- `[logout-button.tsx:LogoutButton]` — Accepts `{ showLabel?: boolean; className?: string }`. Renders a ghost icon button (`aria-label="Sign out"`) by default, or a full-width labeled button (`"Sign out"` / `"Signing out..."`) when `showLabel` is `true`.

## Invariants

- `[signup-form.tsx:SignupForm]` — Enforces `required` and `minLength={8}` on the password input and sets `emailRedirectTo` to `${location.origin}/auth/callback`.
- `[login-form.tsx:LoginForm]`, `[signup-form.tsx:SignupForm]`, `[logout-button.tsx:LogoutButton]` — Buttons are disabled while `loading` is `true` to prevent duplicate auth requests.
- `[logout-button.tsx:LogoutButton]` — Local workout state is cleared and navigation occurs only after `signOut` succeeds; on error the user stays signed in and `loading` resets.

## Side Effects

- `[login-form.tsx:LoginForm]` — Calls `supabase.auth.signInWithPassword`; displays `toast.error` on failure, or navigates via `router.push("/")` and `router.refresh()` on success.
- `[signup-form.tsx:SignupForm]` — Calls `supabase.auth.signUp`; displays `toast.error` on failure, or `toast.success` and `router.push("/auth/login")` on success.
- `[logout-button.tsx:LogoutButton]` — Calls `supabase.auth.signOut`; on error displays `toast.error("Failed to sign out")`, otherwise calls `useWorkoutStore.getState().endWorkout()` and navigates via `router.push("/auth/login")` and `router.refresh()`.

## Verification

```bash
bun test
npm run lint && npm run build
```
