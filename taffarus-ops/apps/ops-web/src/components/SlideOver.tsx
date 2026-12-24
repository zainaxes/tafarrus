import { XIcon } from "@phosphor-icons/react";
import { useEffect, type ReactNode } from "react";
import { Button } from "./Primitives";

interface SlideOverProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}

export function SlideOver({
  open,
  title,
  subtitle,
  onClose,
  footer,
  children,
}: SlideOverProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="overlay-scrim" onClick={onClose}>
      <section
        className="slideover-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="slideover-header">
          <div>
            <h2 className="page-title" style={{ fontSize: 17 }}>
              {title}
            </h2>
            {subtitle && <p className="page-subtitle">{subtitle}</p>}
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Close panel">
            <XIcon />
          </Button>
        </div>
        <div className="slideover-body">{children}</div>
        {footer && <div className="slideover-footer">{footer}</div>}
      </section>
    </div>
  );
}
