import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import Seo from "@/components/Seo";
import { Button } from "@/components/ui/button";
import { StaffProvider, useStaff } from "./StaffContext";

/** Routes anyone can open without a session. */
const PUBLIC_PATHS = new Set(["/staff/login", "/staff/verify"]);

/**
 * Shell for the staff tool (/staff/*). Not part of the marketing <Layout>:
 * no SEO chrome, noindex, and everything renders client-side only — at SSG
 * build time this emits a neutral "Loading" shell so the static HTML never
 * contains anyone's data.
 */
export default function StaffLayout() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div className="min-h-screen bg-[#f4f6f7] text-foreground">
      <Seo title="Staff · Desert Paddleboards" description="Staff scheduling for Desert Paddleboards." noindex />
      {mounted ? (
        <StaffProvider>
          <Chrome />
        </StaffProvider>
      ) : (
        <Shell>
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Shell>
      )}
    </div>
  );
}

function Shell({ children, nav, action }: { children: React.ReactNode; nav?: React.ReactNode; action?: React.ReactNode }) {
  // Phone: logo + log out on the first row, nav full width underneath.
  // Wider: logo, nav, log out in one row.
  return (
    <>
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 md:flex-nowrap">
          <Link to="/staff" className="flex shrink-0 items-center gap-2 sm:gap-3">
            <img src="/logo.webp" alt="Desert Paddleboards" className="h-8 w-auto sm:h-9" />
            <span className="hidden text-xs font-bold uppercase tracking-[0.14em] text-brand sm:inline">Staff</span>
          </Link>
          {action ? <div className="ml-auto md:order-last md:ml-0">{action}</div> : null}
          {nav ? <div className="w-full min-w-0 md:ml-auto md:w-auto">{nav}</div> : null}
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">{children}</main>
    </>
  );
}

function Chrome() {
  const { staff, loading, logout } = useStaff();
  const location = useLocation();
  const navigate = useNavigate();
  const isPublic = PUBLIC_PATHS.has(location.pathname.replace(/\/+$/, ""));

  // Send logged-out visitors to the login page (remembering where they were).
  useEffect(() => {
    if (!loading && !staff && !isPublic) {
      const next = location.pathname + location.search;
      navigate(`/staff/login${next && next !== "/staff" ? `?next=${encodeURIComponent(next)}` : ""}`, {
        replace: true,
      });
    }
  }, [loading, staff, isPublic, location.pathname, location.search, navigate]);

  const nav = staff ? (
    <nav className="-mx-2 flex max-w-full flex-wrap items-center gap-0.5 text-sm md:mx-0 md:flex-nowrap md:gap-1">
      <NavItem to="/staff" end>
        Events
      </NavItem>
      <NavItem to="/staff/earnings">Earnings</NavItem>
      <NavItem to="/staff/profile">Profile</NavItem>
      {staff.role === "admin" ? (
        <>
          <NavItem to="/staff/admin/shifts">Schedule</NavItem>
          <NavItem to="/staff/admin/payroll">Payroll</NavItem>
          <NavItem to="/staff/admin/people">People</NavItem>
          <NavItem to="/staff/admin/booking-links">Links</NavItem>
        </>
      ) : null}
    </nav>
  ) : null;

  const action = staff ? (
    <Button
      variant="ghost"
      size="sm"
      className="px-2 text-muted-foreground sm:px-3"
      onClick={() => {
        void logout().then(() => navigate("/staff/login", { replace: true }));
      }}
    >
      Log out
    </Button>
  ) : null;

  return (
    <Shell nav={nav} action={action}>
      {loading && !isPublic ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !staff && !isPublic ? null : (
        <Outlet />
      )}
    </Shell>
  );
}

function NavItem({ to, end, children }: { to: string; end?: boolean; children: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `shrink-0 rounded-md px-2 py-1.5 font-medium transition-colors md:px-3 ${
          isActive ? "bg-brand-dark text-white" : "text-foreground hover:bg-black/5"
        }`
      }
    >
      {children}
    </NavLink>
  );
}
