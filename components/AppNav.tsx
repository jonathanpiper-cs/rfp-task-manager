import Link from "next/link";
import type { Profile } from "@/lib/data/types";
import { isPrivileged } from "@/lib/auth/session";
import { SignOutButton } from "@/components/SignOutButton";

export function AppNav({
  profile,
  email,
}: {
  profile: Profile;
  email: string;
}) {
  const privileged = isPrivileged(profile.role);
  const admin = profile.role === "admin";

  const link =
    "rounded-lg px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

  return (
    <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--background)]/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-2 text-sm font-semibold text-[var(--accent)]">RFP Tasks</span>
          <NavLink href="/my-tasks" className={link}>
            My tasks
          </NavLink>
          {privileged ? (
            <>
              <NavLink href="/work" className={link}>
                All work
              </NavLink>
              <NavLink href="/customers" className={link}>
                Customers
              </NavLink>
            </>
          ) : null}
          <NavLink href="/settings" className={link}>
            Settings
          </NavLink>
          {admin ? (
            <NavLink href="/admin" className={link}>
              Admin
            </NavLink>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <p className="max-w-[14rem] truncate text-xs text-[var(--muted)]" title={email}>
            {profile.full_name ?? email}
            <span className="ml-1 rounded-md bg-[var(--surface)] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-[var(--muted)]">
              {profile.role}
            </span>
          </p>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}

function NavLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
