import {
  ListIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  SunIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { NAV_GROUPS, NAV_ITEMS } from "../config/navigation";
import { opsRequest, type OpsActor } from "../lib/opsClient";
import { useTheme } from "../lib/theme";
import { CommandPalette } from "./CommandPalette";
import { Button } from "./Primitives";

function SidebarLinks({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <>
      {NAV_GROUPS.map((group) => (
        <nav key={group} className="ops-nav-group" aria-label={group}>
          <div className="ops-nav-group-label">{group}</div>
          {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
            const IconComp = item.icon;
            const active =
              item.path === "/"
                ? pathname === "/"
                : pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className="ops-nav-link"
                data-active={active}
                onClick={onNavigate}
              >
                <IconComp />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      ))}
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { theme, toggleTheme } = useTheme();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [actor, setActor] = useState<OpsActor | null>(null);

  useEffect(() => {
    opsRequest<{ ok: boolean; actor: OpsActor }>("/v1/ops/health")
      .then((res) => setActor(res.actor))
      .catch(() => setActor(null));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="ops-layout">
      <aside className="ops-sidebar" aria-label="Control Plane Navigation">
        <div className="ops-brand">
          <span className="ops-brand-name">Taffarus</span>
          <span className="ops-brand-tag">Ops</span>
        </div>
        <SidebarLinks pathname={pathname} />
      </aside>

      <div className="ops-main-col">
        <header className="ops-topbar">
          <div className="ops-topbar-left">
            <Button
              variant="ghost"
              className="ops-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <ListIcon />
            </Button>
            <button
              type="button"
              className="ops-cmd-trigger"
              onClick={() => setCmdOpen(true)}
            >
              <MagnifyingGlassIcon />
              <span className="ops-cmd-label">Search pages, users, actions</span>
              <span className="ops-kbd">Ctrl K</span>
            </button>
          </div>

          <div className="ops-topbar-right">
            {actor && (
              <span className="ops-actor">
                {actor.email} · {actor.role}
              </span>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={toggleTheme}
              aria-label="Toggle monochrome dark and light mode"
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
          </div>
        </header>

        <main className="ops-content">{children}</main>
      </div>

      {mobileMenuOpen && (
        <div
          className="overlay-scrim-left"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="mobile-drawer"
            aria-label="Mobile Navigation"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ops-brand">
              <span className="ops-brand-name">Taffarus Ops</span>
              <Button
                variant="ghost"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <XIcon />
              </Button>
            </div>
            <SidebarLinks
              pathname={pathname}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </aside>
        </div>
      )}

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
