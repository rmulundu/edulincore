export interface BarDatum {
  label: string;
  value: number;
  sublabel?: string;
}

export function HorizontalBarChart({
  data,
  unit = '%',
  maxVal = 100,
  barColorClass = 'bg-blue-600 dark:bg-blue-500',
}: {
  data: BarDatum[];
  unit?: string;
  maxVal?: number;
  barColorClass?: string;
}) {
  return (
    <div className="space-y-3.5">
      {data.map((item) => {
        const pct = Math.max(2, Math.min(100, maxVal > 0 ? (item.value / maxVal) * 100 : 0));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                {item.label}
                {item.sublabel && (
                  <span className="text-slate-500 dark:text-slate-400 font-normal">
                    {' · '}
                    {item.sublabel}
                  </span>
                )}
              </span>
              <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                {item.value}
                {unit}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-md transition-all duration-500 ease-out ${barColorClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface TrendPoint {
  label: string;
  value: number;
}

export function TermTrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length === 0) return null;

  const width = 460;
  const height = 160;
  const padX = 36;
  const padY = 22;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((pt, i) => {
    const x = points.length === 1 ? width / 2 : padX + (i / (points.length - 1)) * innerW;
    const y = padY + (1 - Math.max(0, Math.min(100, pt.value)) / 100) * innerH;
    return { ...pt, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPoints = `${coords[0].x},${height - padY} ${polylinePoints} ${coords[coords.length - 1].x},${height - padY}`;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44 select-none"
        role="img"
        aria-label="Academic performance trend chart"
      >
        {[25, 50, 75, 100].map((tick) => {
          const y = padY + (1 - tick / 100) * innerH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono-num"
              >
                {tick}
              </text>
            </g>
          );
        })}

        <polygon points={areaPoints} className="fill-blue-500/12 dark:fill-blue-400/15" />
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-blue-600 dark:text-blue-400"
          points={polylinePoints}
        />

        {coords.map((c) => (
          <g key={c.label}>
            <circle
              cx={c.x}
              cy={c.y}
              r="4.5"
              className="fill-white dark:fill-slate-900 stroke-blue-600 dark:stroke-blue-400"
              strokeWidth="2.5"
            />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              className="fill-slate-900 dark:fill-slate-100 text-[11px] font-semibold font-mono-num"
            >
              {c.value}%
            </text>
            <text
              x={c.x}
              y={height - 4}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[11px]"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export interface GroupedSeriesItem {
  label: string;
  values: { name: string; value: number; colorClass: string }[];
}

export function GroupedComparisonChart({
  items,
  unit = '',
  maxVal,
}: {
  items: GroupedSeriesItem[];
  unit?: string;
  maxVal?: number;
}) {
  if (items.length === 0) return null;
  const computedMax =
    maxVal ??
    Math.max(
      1,
      ...items.flatMap((it) => it.values.map((v) => v.value))
    );

  const legend = items[0]?.values ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {legend.map((l) => (
          <div key={l.name} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className={`w-2.5 h-2.5 rounded-xs ${l.colorClass}`} />
            <span className="font-medium">{l.name}</span>
          </div>
        ))}
      </div>

      <div className="space-y-3.5">
        {items.map((item) => (
          <div key={item.label} className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
              {item.label}
            </p>
            <div className="space-y-1">
              {item.values.map((series) => {
                const pct = Math.max(1, Math.min(100, (series.value / computedMax) * 100));
                return (
                  <div key={series.name} className="flex items-center gap-2 text-[11px]">
                    <span className="w-20 text-slate-500 dark:text-slate-400 truncate shrink-0">
                      {series.name}
                    </span>
                    <div className="flex-1 h-2 rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-sm transition-all duration-500 ${series.colorClass}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono-num font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                      {series.value}
                      {unit}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface StackedSegment {
  label: string;
  count: number;
  colorClass: string;
}

export function StackedDistributionBar({ segments }: { segments: StackedSegment[] }) {
  const total = segments.reduce((sum, s) => sum + s.count, 0);
  if (total === 0) return null;

  return (
    <div className="space-y-3">
      <div className="h-4 w-full rounded-lg overflow-hidden flex bg-slate-100 dark:bg-slate-800">
        {segments.map((seg) => {
          const pct = (seg.count / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={seg.label}
              title={`${seg.label}: ${seg.count} (${pct.toFixed(1)}%)`}
              className={`h-full transition-all duration-500 ${seg.colorClass}`}
              style={{ width: `${pct}%` }}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
        {segments.map((seg) => {
          const pct = ((seg.count / total) * 100).toFixed(1);
          return (
            <div key={seg.label} className="inline-flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-xs ${seg.colorClass}`} />
              <span className="text-slate-600 dark:text-slate-300">{seg.label}:</span>
              <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                {seg.count} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

