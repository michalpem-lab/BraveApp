import type { APIRoute } from "astro";
import { createClient } from "@/lib/supabase";
import { readCredentials, redirectWithError } from "@/lib/auth-form";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const credentials = await readCredentials(context.request);
  if (!credentials.ok) return redirectWithError(context, "/auth/signup", credentials.message);

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) return redirectWithError(context, "/auth/signup", "Supabase is not configured");

  const { data, error } = await supabase.auth.signUp({
    email: credentials.email,
    password: credentials.password,
    options: { emailRedirectTo: `${context.url.origin}/auth/signin?confirmed=1` },
  });

  if (error) return redirectWithError(context, "/auth/signup", error.message);

  // A session is returned only when the Supabase project does not require email confirmation.
  if (data.session) return context.redirect("/dashboard");

  return context.redirect("/auth/confirm-email");
};
