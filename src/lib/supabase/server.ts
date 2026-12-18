import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from Server Component — middleware handles session refresh
          }
        },
      },
    }
  );
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Returns the signed-in user's id, or null. Uses getClaims(), which verifies the
 * access token's signature locally against the project's cached public keys
 * (ES256), so it doesn't make a round trip to Supabase Auth like getUser() does.
 */
export async function getAuthUser(supabase: ServerClient): Promise<{ id: string } | null> {
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  return typeof id === "string" ? { id } : null;
}
