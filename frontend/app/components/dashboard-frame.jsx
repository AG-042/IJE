"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { BooksIcon, CaretRightIcon, HouseIcon, ListIcon, PlusIcon, SignOutIcon, XIcon } from "./icons";
import IjeCompanion from "./ije-companion";
import ThemeSelect from "./theme-select";
import AuthDialog from "../onboarding/auth-dialog";
import { getCurrentUser, signOut } from "../onboarding/auth-client";

const AUTH = { getCurrentUser, signOut };
const LINKS = [
  { href: "/dashboard", label: "Overview", icon: HouseIcon },
  { href: "/journeys", label: "My journeys", icon: BooksIcon },
];

function WorkspaceFrame({ children, pathname, authProvider }) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [account, setAccount] = useState({ loading: true, user: null, error: null });
  const [authOpen, setAuthOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const request = useRef(null);
  const isOverview = pathname === "/dashboard";
  const isLibrary = pathname === "/journeys";
  const label = isOverview ? "Overview" : isLibrary ? "My journeys" : pathname === "/journey/review" ? "Plan review" : pathname.includes("/activities/") ? "Activity workspace" : "Your journey";

  useEffect(() => {
    let active = true;
    request.current ??= authProvider.getCurrentUser();
    request.current.then((user) => {
      if (active) setAccount({ loading: false, user, error: null });
    }).catch(() => {
      if (active) setAccount({ loading: false, user: null, error: "We couldn’t check your session. Please try again." });
    });
    return () => { active = false; };
  }, [authProvider]);

  async function retrySession() {
    setAccount({ loading: true, user: null, error: null });
    try { setAccount({ loading: false, user: await authProvider.getCurrentUser(), error: null }); }
    catch { setAccount({ loading: false, user: null, error: "We couldn’t check your session. Please try again." }); }
  }

  async function leave() {
    setSigningOut(true);
    try { await authProvider.signOut(); router.replace("/"); router.refresh(); }
    catch { setAccount((value) => ({ ...value, error: "Sign out didn’t finish. Please try again." })); setSigningOut(false); }
  }

  function navigation() {
    return <>
      <Link className="wordmark dashboard-brand" href="/dashboard" aria-label="IJE dashboard" onClick={() => setMobileOpen(false)}>IJE<span className="wordmark-dot">.</span><span className="dashboard-brand-caption">Your learning studio</span></Link>
      <p className="dashboard-nav-caption">YOUR SPACE</p>
      <nav aria-label="Workspace navigation" className="dashboard-nav">
        {LINKS.map(({ href, label: title, icon: Icon }) => {
          const active = href === "/dashboard" ? isOverview : !isOverview;
          return <Link key={href} href={href} className={active ? "is-active" : ""} aria-current={active ? (pathname === href ? "page" : "location") : undefined} onClick={() => setMobileOpen(false)}><Icon size={21} weight={active ? "duotone" : "regular"} aria-hidden="true" />{title}{active ? <span className="dashboard-nav-dot" /> : null}</Link>;
        })}
      </nav>
      <div className="dashboard-new-idea"><span className="dashboard-idea-symbol" aria-hidden="true">✳</span><strong>Try something new</strong><p>Start a separate journey without losing your progress.</p><Link href="/?new=1" onClick={() => setMobileOpen(false)}><PlusIcon size={17} aria-hidden="true" />Start a new goal</Link></div>
      <div className="dashboard-account">
        <span className="dashboard-avatar" aria-hidden="true">{(account.user?.first_name || account.user?.email || "I").slice(0, 1).toUpperCase()}</span>
        <div><strong>{account.user?.first_name || "Your creative space"}</strong><span>{account.user ? "Keep exploring" : "Make yourself at home"}</span></div>
        {account.user ? <button type="button" aria-label="Sign out" title="Sign out" onClick={leave} disabled={signingOut}><SignOutIcon size={20} aria-hidden="true" /></button> : null}
      </div>
    </>;
  }

  return <div className="dashboard-shell">
    <a className="dashboard-skip" href="#workspace-content">Skip to content</a>
    <aside className="dashboard-sidebar">{navigation()}</aside>
    <div className="dashboard-body">
      <header className="dashboard-topbar">
        <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
          <Dialog.Trigger asChild><button className="dashboard-menu" type="button" aria-label="Open navigation"><ListIcon size={24} aria-hidden="true" /></button></Dialog.Trigger>
          <Dialog.Portal><Dialog.Overlay className="dashboard-mobile-overlay" /><Dialog.Content className="dashboard-mobile-nav" aria-describedby={undefined}><Dialog.Title className="sr-only">Your workspace</Dialog.Title><Dialog.Close className="dashboard-menu-close" aria-label="Close navigation"><XIcon size={23} aria-hidden="true" /></Dialog.Close>{navigation()}</Dialog.Content></Dialog.Portal>
        </Dialog.Root>
        <nav className="dashboard-breadcrumb" aria-label="Breadcrumb"><Link href="/dashboard">Your space</Link><CaretRightIcon size={14} aria-hidden="true" /><span aria-current="page">{label}</span></nav>
        <div className="dashboard-topbar-actions">
          <ThemeSelect />
          <Link className="dashboard-topbar-new" href="/?new=1" aria-label="New goal"><PlusIcon size={17} aria-hidden="true" /><span>New goal</span></Link>
        </div>
      </header>
      <div id="workspace-content" className="dashboard-content" tabIndex={-1}>
        {account.loading ? <main className="dashboard-gate"><IjeCompanion expression="thinking" /><h1>Opening your space…</h1><p role="status">Checking your session.</p></main> : !account.user ? <main className="dashboard-gate"><IjeCompanion expression="curious" /><p className="prompt-kicker">A place for your possibilities</p><h1>Pick up where curiosity left you.</h1><p>Sign in to find your journeys, saved plans, and progress.</p>{account.error ? <p role="alert">{account.error}</p> : null}<div className="dashboard-gate-actions">{account.error ? <button className="secondary-button" onClick={retrySession}>Try again</button> : null}<button className="primary-button" onClick={() => setAuthOpen(true)}>Sign in to your space</button><Link href="/">Back to IJE</Link></div></main> : <>{account.error ? <p className="dashboard-account-error" role="alert">{account.error}</p> : null}{children}</>}
      </div>
    </div>
    <AuthDialog open={authOpen} onOpenChange={setAuthOpen} onAuthenticated={async (user) => { setAccount({ loading: false, user, error: null }); router.refresh(); }} description="Your journeys and progress will be right here." />
  </div>;
}

export default function DashboardFrame({ children, authProvider = AUTH }) {
  const pathname = usePathname();
  const inWorkspace = pathname === "/dashboard" || pathname === "/journeys" || pathname?.startsWith("/journey/");
  if (!inWorkspace) return children;
  return <WorkspaceFrame pathname={pathname} authProvider={authProvider}>{children}</WorkspaceFrame>;
}
