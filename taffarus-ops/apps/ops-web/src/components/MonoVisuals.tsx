export interface BarDatum {
  label: string;
  value: number;
  rightText: string;
  subText?: string;
}

export function MonoBarList({
  items,
  emptyText = "No telemetry yet.",
}: {
  items: BarDatum[];
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <div className="table-empty">{emptyText}</div>;
  }

  const max = Math.max(...items.map((i) => i.value), 1);

  return (
    <div className="bar-list">
      {items.map((item) => {
        const pct = Math.max(2, Math.round((item.value / max) * 100));
        return (
          <div key={item.label} className="bar-row">
            <div className="bar-row-meta">
              <span>
                {item.label}
                {item.subText && (
                  <span className="bar-row-sub"> · {item.subText}</span>
                )}
              </span>
              <span className="tabular">{item.rightText}</span>
            </div>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MonoTrendBars({
  points,
  emptyText = "Waiting for daily activity data.",
}: {
  points: { label: string; value: number; tooltip: string }[];
  emptyText?: string;
}) {
  if (points.length === 0) {
    return <div className="table-empty">{emptyText}</div>;
  }

  const max = Math.max(...points.map((p) => p.value), 1);
  const labelStep = points.length > 14 ? Math.ceil(points.length / 7) : 1;

  return (
    <div className="trend-bars">
      {points.map((pt, idx) => {
        const heightPct = Math.max(3, Math.round((pt.value / max) * 100));
        const showLabel = idx % labelStep === 0 || idx === points.length - 1;
        return (
          <div key={pt.label} className="trend-col" title={pt.tooltip}>
            <div className="trend-bar" style={{ height: `${heightPct}%` }} />
            <span className="trend-label tabular">
              {showLabel ? pt.label.slice(5) : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}
