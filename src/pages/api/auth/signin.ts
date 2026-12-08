import type { APIRoute } from "astro";
import { createClient } from "@/lib/supabase";
import { readCredentials, redirectWithError } from "@/lib/auth-form";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const credentials = await readCredentials(context.request);
  if (!credentials.ok) return redirectWithError(context, "/auth/signin", credentials.message);

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) return redirectWithError(context, "/auth/signin", "Supabase is not configured");

  const { error } = await supabase.auth.signInWithPassword({
    email: credentials.email,
    password: credentials.password,
  });

  if (error) {
    const message =
      error.code === "email_not_confirmed"
        ? "Your email is not confirmed yet. Open the confirmation link we emailed you, then sign in again."
        : error.message;
    return redirectWithError(context, "/auth/signin", message);
  }

  return context.redirect("/");
};
