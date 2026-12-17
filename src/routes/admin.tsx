import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Loader2, LogOut, ShieldAlert, UserCog } from "lucide-react";
import { useState } from "react";

import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable-client";
import { getAdminStatus } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin")({
  validateSearch: (search: Record<string, unknown>): { error?: string; error_description?: string } => {
    const error = search["error"];
    const description = search["error_description"];
    return {
      ...(typeof error === "string" ? { error } : {}),
      ...(typeof description === "string" ? { error_description: description } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Admin — Grenergy Questionnaire" },
      { name: "description", content: "Private Grenergy area for reviewing questionnaire submissions." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Admin — Grenergy Questionnaire" },
      { property: "og:description", content: "Private Grenergy area for reviewing questionnaire submissions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLayout,
});

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="bg-brand-gradient px-4 py-5 sm:px-6">
        <Link to="/" aria-label="Back to the questionnaire">
          <Logo inverted />
        </Link>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-panel">
          {children}
        </div>
      </div>
    </div>
  );
}

function AdminLayout() {
  const router = useRouter();
  const search = Route.useSearch();
  const { data: session, isPending } = lovable.auth.useSession();
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const statusFn = useServerFn(getAdminStatus);
  const userId = session?.user.id;
  const status = useQuery({
    queryKey: ["admin-status", userId],
    queryFn: () => statusFn(),
    enabled: !!session,
    retry: false,
  });

  const signIn = () => {
    setActionError(null);
    setBusy(true);
    void lovable.auth
      .signIn({ callbackURL: "/admin", errorCallbackURL: "/admin", locale: "en" })
      .then((result) => {
        setBusy(false);
        if (result?.error) setActionError("Sign-in did not complete. Please try again.");
        else void router.invalidate();
      })
      .catch(() => {
        setBusy(false);
        setActionError("Sign-in did not complete. Please try again.");
      });
  };

  const signOut = () => {
    setActionError(null);
    void lovable.auth
      .signOut({ callbackURL: "/" })
      .then((result) => {
        if (result?.error) setActionError("Sign-out failed. Please try again.");
        else void router.invalidate();
      })
      .catch(() => setActionError("Sign-out failed. Please try again."));
  };

  const manageAccount = () => {
    const { error } = lovable.auth.openAccount({ locale: "en" });
    setActionError(error ? "The account page is unavailable right now." : null);
  };

  if (!session) {
    if (isPending) {
      return (
        <Centered>
          <Loader2 className="mx-auto size-6 animate-spin text-primary" aria-hidden="true" />
          <p className="mt-3 text-sm text-muted-foreground">Checking your sign-in…</p>
        </Centered>
      );
    }
    return (
      <Centered>
        <h1 className="text-2xl font-bold text-foreground">Grenergy admin</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in to review questionnaire submissions. Accounts are by invitation only.
        </p>
        {search.error && (
          <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            {search.error === "access_denied"
              ? "This account is not allowed to sign in."
              : "Sign-in did not complete."}
            {search.error_description ? ` ${search.error_description}` : ""}
          </p>
        )}
        {actionError && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {actionError}
          </p>
        )}
        <Button size="lg" className="mt-6 w-full" disabled={busy} onClick={signIn}>
          {busy && <Loader2 className="animate-spin" />}
          {search.error ? "Try signing in again" : "Sign in"}
        </Button>
        <Link to="/" className="mt-4 inline-block text-sm text-muted-foreground underline underline-offset-2">
          Back to the questionnaire
        </Link>
      </Centered>
    );
  }

  const who = session.user.name ?? session.user.email ?? "Signed in";

  if (status.isPending) {
    return (
      <Centered>
        <Loader2 className="mx-auto size-6 animate-spin text-primary" aria-hidden="true" />
        <p className="mt-3 text-sm text-muted-foreground">Checking your access…</p>
      </Centered>
    );
  }

  if (status.isError || !status.data.isAdmin) {
    return (
      <Centered>
        <ShieldAlert className="mx-auto size-10 text-destructive" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-bold text-foreground">
          {status.isError ? "Access could not be checked" : "No admin access"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {status.isError
            ? "Please try again in a moment."
            : `${who} is signed in but is not an admin of this questionnaire. Ask the owner to grant access.`}
        </p>
        {actionError && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {actionError}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2">
          {status.isError && <Button onClick={() => void status.refetch()}>Try again</Button>}
          <Button variant="outline" onClick={signOut}>
            <LogOut /> Sign out
          </Button>
        </div>
      </Centered>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <Link to="/admin" aria-label="Admin home">
            <Logo />
          </Link>
          <nav aria-label="Admin" className="flex items-center gap-1 text-sm font-medium">
            <Link
              to="/admin"
              activeOptions={{ exact: true, includeSearch: false }}
              className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              activeProps={{ className: "bg-secondary text-secondary-foreground" }}
            >
              Submissions
            </Link>
            <Link
              to="/admin/content"
              className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              activeProps={{ className: "bg-secondary text-secondary-foreground" }}
            >
              Form content
            </Link>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              View form <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {session.user.image ? (
              <img src={session.user.image} alt="" className="size-7 rounded-full" />
            ) : null}
            <span className="hidden min-w-0 truncate text-sm text-muted-foreground md:block">{who}</span>
            <Button variant="ghost" size="sm" onClick={manageAccount}>
              <UserCog /> <span className="hidden sm:inline">Manage account</span>
            </Button>
            <Button variant="outline" size="sm" onClick={signOut}>
              <LogOut /> Sign out
            </Button>
          </div>
        </div>
        {actionError && (
          <p role="alert" className="border-t border-border bg-destructive/5 px-4 py-2 text-center text-sm text-destructive">
            {actionError}
          </p>
        )}
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
