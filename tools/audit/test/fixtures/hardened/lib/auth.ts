import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Returns the signed-in user, checked on the server, or null. */
export async function requireUser() {
  const store = await cookies();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { getAll: () => store.getAll(), setAll: () => {} },
  });
  const { data } = await supabase.auth.getUser();
  return data.user ? { user: data.user, supabase } : null;
}
