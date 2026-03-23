import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { isContentstackEmail } from "@/lib/auth/domain";

/**
 * OAuth callback must attach Set-Cookie headers to the **redirect response**.
 * Using `cookies()` from `next/headers` + `NextResponse.redirect()` drops the session cookies,
 * which makes every page look logged-out.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = searchParamsPath(url.searchParams.get("next"));
  const origin = url.origin;

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=auth`);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.redirect(`${origin}/login?error=config`);
  }

  let redirectResponse = NextResponse.redirect(`${origin}${next}`);

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        redirectResponse = NextResponse.redirect(`${origin}${next}`);
        cookiesToSet.forEach(({ name, value, options }) =>
          redirectResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isContentstackEmail(user?.email ?? null)) {
    let signOutResponse = NextResponse.redirect(`${origin}/login?error=domain`);
    const supabaseSignOut = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          signOutResponse = NextResponse.redirect(`${origin}/login?error=domain`);
          cookiesToSet.forEach(({ name, value, options }) =>
            signOutResponse.cookies.set(name, value, options),
          );
        },
      },
    });
    await supabaseSignOut.auth.signOut();
    return signOutResponse;
  }

  return redirectResponse;
}

/** Only allow same-origin relative paths */
function searchParamsPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) {
    return "/my-tasks";
  }
  return next;
}
