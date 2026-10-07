import React, { useMemo, useState } from 'react';
import { format, subMonths } from 'date-fns';
import { cs } from 'date-fns/locale';
import type { Post, VideoCategory } from '../../types';
import { pluralize } from '../../lib/text';
import {
  NO_CATEGORY, UNCATEGORIZED_COLOR, UNCATEGORIZED_LABEL, capitalize, categoryColorVar, countByCategory,
  monthKey, monthKeyToDate,
} from '../../lib/videos';
import { cn } from '../../lib/cn';

interface VideoTrendChartProps {
  /** All video posts, not period-filtered. */
  posts: Post[];
  categories: VideoCategory[];
  /** Last month shown: the selected month, or the default period's month in "all" mode. */
  anchorKey: string;
  /** Highlighted month; null in "all" mode. */
  selectedKey: string | null;
  onSelectMonth: (key: string) => void;
}

const MONTHS = 6;
const PLOT_HEIGHT = 128;
const SEGMENT_GAP = 2;
const TOTAL_LABEL_HEIGHT = 16;
const MONTH_LABEL_HEIGHT = 24;

interface Segment {
  key: string;
  name: string;
  color: string;
  count: number;
}

interface Month {
  key: string;
  date: Date;
  total: number;
  segments: Segment[];
}

export default function VideoTrendChart({ posts, categories, anchorKey, selectedKey, onSelectMonth }: VideoTrendChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);

  const { months, unit, hasUncategorized } = useMemo(() => {
    const anchor = monthKeyToDate(anchorKey);
    const byMonth = new Map<string, Post[]>();
    for (const post of posts) {
      const key = monthKey(post.scheduledDate);
      const list = byMonth.get(key);
      if (list) list.push(post);
      else byMonth.set(key, [post]);
    }

    const months: Month[] = Array.from({ length: MONTHS }, (_, i) => {
      const date = subMonths(anchor, MONTHS - 1 - i);
      const monthVideos = byMonth.get(format(date, 'yyyy-MM')) ?? [];
      const counts = countByCategory(monthVideos, categories);
      const segments: Segment[] = categories.map((c) => ({
        key: c.id, name: c.name, color: categoryColorVar(c.color), count: counts[c.id] ?? 0,
      }));
      segments.push({ key: NO_CATEGORY, name: UNCATEGORIZED_LABEL, color: UNCATEGORIZED_COLOR, count: counts[NO_CATEGORY] ?? 0 });
      return { key: format(date, 'yyyy-MM'), date, total: monthVideos.length, segments: segments.filter((s) => s.count > 0) };
    });

    const maxTotal = Math.max(1, ...months.map((m) => m.total));
    const maxSegments = Math.max(1, ...months.map((m) => m.segments.length));
    // Same scale for every month; the gaps between segments are reserved so the tallest column still fits the plot.
    const unit = (PLOT_HEIGHT - SEGMENT_GAP * (maxSegments - 1)) / maxTotal;
    const hasUncategorized = months.some((m) => m.segments.some((s) => s.key === NO_CATEGORY));
    return { months, unit, hasUncategorized };
  }, [posts, categories, anchorKey]);

  const empty = months.every((m) => m.total === 0);
  const columnHeight = (month: Month) =>
    month.segments.reduce((sum, s) => sum + Math.max(2, s.count * unit), 0) + SEGMENT_GAP * Math.max(0, month.segments.length - 1);

  const hoveredMonth = hovered === null ? null : months[hovered];
  const tooltipStyle = (index: number, month: Month): React.CSSProperties => {
    const bottom = MONTH_LABEL_HEIGHT + columnHeight(month) + (month.total > 0 ? TOTAL_LABEL_HEIGHT : 0) + 6;
    if (index <= 1) return { bottom, left: `${(index / MONTHS) * 100}%` };
    if (index >= MONTHS - 2) return { bottom, right: `${((MONTHS - 1 - index) / MONTHS) * 100}%` };
    return { bottom, left: `${((index + 0.5) / MONTHS) * 100}%`, transform: 'translateX(-50%)' };
  };

  return (
    <div className="relative">
      <div className="relative grid grid-cols-6 gap-2 items-end">
        {months.map((month, index) => {
          const selected = month.key === selectedKey;
          const monthLabel = capitalize(format(month.date, 'LLLL yyyy', { locale: cs }));
          const topIndex = month.segments.length - 1;
          return (
            <button
              key={month.key}
              type="button"
              aria-label={`${monthLabel}: ${pluralize(month.total, 'video', 'videa', 'videí')}`}
              aria-pressed={selected}
              onClick={() => onSelectMonth(month.key)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(index)}
              onPointerLeave={() => setHovered(null)}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && setHovered(index)}
              onBlur={() => setHovered(null)}
              className={cn(
                'flex flex-col items-center justify-end min-w-0 cursor-pointer rounded-xl transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                selected && 'bg-subtle'
              )}
              style={{ height: PLOT_HEIGHT + TOTAL_LABEL_HEIGHT + MONTH_LABEL_HEIGHT }}
            >
              {month.total > 0 && (
                <span className="text-[11px] font-semibold text-secondary tabular-nums leading-4">{month.total}</span>
              )}
              <div className="mx-auto w-full max-w-6 flex flex-col-reverse" style={{ gap: SEGMENT_GAP }}>
                {month.segments.map((segment, i) => (
                  <div
                    key={segment.key}
                    className={cn(i === topIndex && 'rounded-t-[4px]')}
                    style={{ height: Math.max(2, segment.count * unit), background: segment.color }}
                  />
                ))}
              </div>
              <span
                className={cn('flex items-center text-[11px]', selected ? 'text-primary font-bold' : 'text-muted')}
                style={{ height: MONTH_LABEL_HEIGHT }}
              >
                {format(month.date, 'LLL', { locale: cs })}
              </span>
            </button>
          );
        })}

        <div
          className="absolute inset-x-0 border-t border-subtle-border pointer-events-none"
          style={{ bottom: MONTH_LABEL_HEIGHT }}
        />

        {empty && (
          <p
            className="absolute inset-x-0 text-center text-xs text-muted pointer-events-none"
            style={{ bottom: MONTH_LABEL_HEIGHT + PLOT_HEIGHT / 2 - 8 }}
          >
            Zatím žádná data
          </p>
        )}
      </div>

      {hoveredMonth && hovered !== null && (
        <div
          className="absolute bg-surface border border-subtle-border shadow-[var(--shadow-pop)] rounded-xl p-3 text-xs min-w-40 max-w-56 pointer-events-none z-10"
          style={tooltipStyle(hovered, hoveredMonth)}
        >
          <p className="font-bold text-primary capitalize">{format(hoveredMonth.date, 'LLLL yyyy', { locale: cs })}</p>
          <p className="text-secondary mt-0.5">{pluralize(hoveredMonth.total, 'video', 'videa', 'videí')}</p>
          {hoveredMonth.segments.length > 0 && (
            <div className="mt-2 space-y-1">
              {hoveredMonth.segments.map((segment) => (
                <div key={segment.key} className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: segment.color }} />
                  <span className="text-secondary truncate flex-1 min-w-0">{segment.name}</span>
                  <span className="text-primary font-semibold tabular-nums">{segment.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <table className="sr-only">
        <caption>Počet videí za posledních 6 měsíců podle kategorií</caption>
        <thead>
          <tr>
            <th scope="col">Měsíc</th>
            {categories.map((c) => (
              <th key={c.id} scope="col">{c.name}</th>
            ))}
            {hasUncategorized && <th scope="col">{UNCATEGORIZED_LABEL}</th>}
            <th scope="col">Celkem</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.key}>
              <th scope="row">{capitalize(format(month.date, 'LLLL yyyy', { locale: cs }))}</th>
              {categories.map((c) => (
                <td key={c.id}>{month.segments.find((s) => s.key === c.id)?.count ?? 0}</td>
              ))}
              {hasUncategorized && <td>{month.segments.find((s) => s.key === NO_CATEGORY)?.count ?? 0}</td>}
              <td>{month.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
