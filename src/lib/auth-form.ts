import type { APIContext } from "astro";
import { credentialsSchema } from "@/lib/schemas";

export type AuthPage = "/auth/signin" | "/auth/signup";

export function redirectWithError(context: APIContext, page: AuthPage, message: string): Response {
  return context.redirect(`${page}?error=${encodeURIComponent(message)}`);
}

// Parses the email/password form posted by the auth pages; returns an error message instead of throwing.
export async function readCredentials(
  request: Request,
): Promise<{ ok: true; email: string; password: string } | { ok: false; message: string }> {
  const form = await request.formData();
  const result = credentialsSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!result.success) return { ok: false, message: result.error.issues[0]?.message ?? "Invalid email or password" };
  return { ok: true, ...result.data };
}
