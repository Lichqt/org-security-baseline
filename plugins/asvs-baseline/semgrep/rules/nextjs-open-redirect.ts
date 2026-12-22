import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectPath } from "./redirects";

export async function login(formData: FormData) {
  const next = formData.get("next") as string;
  // ruleid: nextjs-open-redirect
  redirect(next);
}

export async function loginSafe(formData: FormData) {
  const next = safeRedirectPath(formData.get("next"));
  // ok: nextjs-open-redirect
  redirect(next);
}

export function GET(request: NextRequest) {
  const to = request.nextUrl.searchParams.get("returnTo")!;
  // ruleid: nextjs-open-redirect
  return NextResponse.redirect(new URL(to, request.url));
}

export function GET2() {
  // ok: nextjs-open-redirect
  return NextResponse.redirect("/dashboard");
}
