import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { NAV_ITEMS } from "../config/navigation";
import { useTheme } from "../lib/theme";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const routeEntries = NAV_ITEMS.map((item) => ({
      id: item.path,
      label: item.label,
      meta: item.group,
      searchText: `${item.label} ${item.group} ${item.keywords.join(" ")}`.toLowerCase(),
      run: () => navigate(item.path),
    }));

    const quickEntries = [
      {
        id: "toggle-theme",
        label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`,
        meta: "Appearance",
        searchText: "theme dark light mode appearance switch",
        run: () => toggleTheme(),
      },
    ];

    const all = [...routeEntries, ...quickEntries];
    return q ? all.filter((e) => e.searchText.includes(q)) : all;
  }, [query, navigate, theme, toggleTheme]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, Math.max(0, entries.length - 1)));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      }
      if (e.key === "Enter" && entries[selectedIndex]) {
        e.preventDefault();
        entries[selectedIndex].run();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, entries, selectedIndex, onClose]);

  if (!open) return null;

  return (
    <div className="overlay-scrim-center" onClick={onClose}>
      <div
        className="cmd-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cmd-input-row">
          <MagnifyingGlassIcon />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page or action..."
          />
        </div>
        <div className="cmd-list">
          {entries.length === 0 ? (
            <div className="table-empty">No matching command.</div>
          ) : (
            entries.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                className="cmd-item"
                data-selected={idx === selectedIndex}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => {
                  entry.run();
                  onClose();
                }}
              >
                <span>{entry.label}</span>
                <span style={{ fontSize: 11.5, opacity: 0.7 }}>
                  {entry.meta}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
