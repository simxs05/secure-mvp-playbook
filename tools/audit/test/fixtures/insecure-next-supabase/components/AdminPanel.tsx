"use client";
import { createClient } from "@supabase/supabase-js";

// Deliberately insecure audit fixture: the service-role key in a client component.
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

export function AdminPanel({ bio }: { bio: string }) {
  void admin;
  return <div dangerouslySetInnerHTML={{ __html: bio }} />; // security-guard: allow dangerous-html -- deliberately insecure audit fixture
}
