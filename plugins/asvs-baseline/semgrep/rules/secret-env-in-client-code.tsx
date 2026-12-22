"use client";

export function Widget() {
  // ruleid: secret-env-in-client-code
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // ok: secret-env-in-client-code
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // ruleid: next-public-secret-env
  const bad = process.env.NEXT_PUBLIC_STRIPE_SECRET_KEY;
  return <div data-k={key} data-u={url} data-b={bad} />;
}
