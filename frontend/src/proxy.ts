import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  // Only the public form can be previewed without a configured auth provider.
  if (process.env.NODE_ENV === 'development' && request.nextUrl.pathname === '/auth'
    && (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Validate the signed-in user's claims and refresh cookies when required.
  const { data, error } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims?.sub) && !error;
  const url = request.nextUrl;

  // A `code` parameter is an email link still being exchanged for a session in the browser.
  const needsSession = url.pathname.startsWith('/dashboard')
    || (url.pathname === '/workspace' && !url.searchParams.has('code'));
  if (!isAuthenticated && needsSession) {
    return NextResponse.redirect(new URL('/auth', request.url));
  }

  if (isAuthenticated && url.pathname === '/auth') {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return response;
}

export const config = {
  matcher: ['/dashboard/:path*', '/workspace', '/auth'],
};
