import { useState } from "react";
import { Button } from "./Primitives";
import { SlideOver } from "./SlideOver";

export const STANDARD_REASON_CODES = [
  { code: "inappropriate_or_adult", label: "Adult or explicit material" },
  {
    code: "anti_islamic_or_blasphemy",
    label: "Anti-Islamic or disrespectful content",
  },
  { code: "hate_or_harassment", label: "Hate speech, slurs, or harassment" },
  {
    code: "impersonation_or_reserved",
    label: "Impersonation or reserved name violation",
  },
  {
    code: "copyright_or_unauthorized",
    label: "Unauthorized or copyrighted upload",
  },
  { code: "spam_or_abuse", label: "Spam, raid, or platform abuse" },
  {
    code: "content_accuracy_fix",
    label: "Text, translation, or audio accuracy fix",
  },
  {
    code: "operational_maintenance",
    label: "Operational or storage maintenance",
  },
] as const;

export interface ReasonSubmission {
  reasonCode: string;
  publicReason: string;
  internalNote: string;
  durationHours: number | null; // null = permanent
}

interface ReasonDrawerProps {
  open: boolean;
  actionTitle: string;
  targetSummary: string;
  allowDuration?: boolean;
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (payload: ReasonSubmission) => Promise<void> | void;
}

export function ReasonDrawer({
  open,
  actionTitle,
  targetSummary,
  allowDuration = false,
  submitting = false,
  onClose,
  onConfirm,
}: ReasonDrawerProps) {
  const [reasonCode, setReasonCode] = useState<string>(
    STANDARD_REASON_CODES[0].code
  );
  const [publicReason, setPublicReason] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [durationHours, setDurationHours] = useState<string>("permanent");
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setError(null);
    const selected = STANDARD_REASON_CODES.find((r) => r.code === reasonCode);
    try {
      await onConfirm({
        reasonCode,
        publicReason: publicReason.trim() || selected?.label || reasonCode,
        internalNote: internalNote.trim(),
        durationHours:
          durationHours === "permanent" ? null : Number(durationHours),
      });
      setPublicReason("");
      setInternalNote("");
      setDurationHours("permanent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  };

  return (
    <SlideOver
      open={open}
      title={actionTitle}
      subtitle={`Target: ${targetSummary} — sends in-app & email notice automatically`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleConfirm} disabled={submitting}>
            {submitting ? "Applying..." : "Confirm Action"}
          </Button>
        </>
      }
    >
      {error && (
        <div className="inline-notice" role="alert">
          {error}
        </div>
      )}

      <div className="field">
        <label className="field-label" htmlFor="reason-code">
          Audit Reason Code
        </label>
        <select
          id="reason-code"
          className="select"
          value={reasonCode}
          onChange={(e) => setReasonCode(e.target.value)}
        >
          {STANDARD_REASON_CODES.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      {allowDuration && (
        <div className="field">
          <label className="field-label" htmlFor="action-duration">
            Duration
          </label>
          <select
            id="action-duration"
            className="select"
            value={durationHours}
            onChange={(e) => setDurationHours(e.target.value)}
          >
            <option value="24">24 hours</option>
            <option value="72">3 days</option>
            <option value="168">7 days</option>
            <option value="720">30 days</option>
            <option value="permanent">Permanent (until reversed)</option>
          </select>
        </div>
      )}

      <div className="field">
        <label className="field-label" htmlFor="public-reason">
          Exact Reason Sent to User (In-App & Email)
        </label>
        <textarea
          id="public-reason"
          className="textarea"
          value={publicReason}
          onChange={(e) => setPublicReason(e.target.value)}
          placeholder="Leave blank to use the standard reason label above..."
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="internal-note">
          Internal Audit Note (Admin Only)
        </label>
        <textarea
          id="internal-note"
          className="textarea"
          value={internalNote}
          onChange={(e) => setInternalNote(e.target.value)}
          placeholder="Optional context for future appeal reviews..."
        />
      </div>
    </SlideOver>
  );
}
