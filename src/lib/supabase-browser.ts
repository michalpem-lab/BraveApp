import { createBrowserClient } from "@supabase/ssr";
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from "astro:env/client";
import type { TypedSupabaseClient } from "@/lib/supabase";
import type { Database } from "@/db/database.types";

let client: TypedSupabaseClient | null | undefined;

// Shares the cookie session set by the server client, so Realtime subscriptions run under the user's RLS.
export function getBrowserClient(): TypedSupabaseClient | null {
  if (client !== undefined) return client;
  client =
    PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_ANON_KEY
      ? createBrowserClient<Database>(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY)
      : null;
  return client;
}
