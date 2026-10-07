import React from 'react';
import { addMonths, format, subMonths } from 'date-fns';
import { cs } from 'date-fns/locale';
import { CalendarClock, ChevronLeft, ChevronRight, Send, Tag, Tags, type LucideIcon } from 'lucide-react';
import type { Post, VideoCategory } from '../../types';
import { pluralForm, pluralize } from '../../lib/text';
import { NO_CATEGORY, monthKeyToDate } from '../../lib/videos';
import { cn } from '../../lib/cn';
import { Button, Card, CardBody, IconButton, Tabs } from '../ui';
import VideoTrendChart from './VideoTrendChart';

export type Period = { kind: 'month'; key: string } | { kind: 'all' };

export interface BreakdownEntry {
  key: string;
  name: string;
  color: string;
  count: number;
}

interface VideoSummaryProps {
  isAdmin: boolean;
  categories: VideoCategory[];
  /** All video posts — the trend chart is not period-filtered. */
  posts: Post[];
  period: Period;
  defaultMonthKey: string;
  total: number;
  stageCounts: { published: number; planned: number };
  /** One entry per category in order, then "Bez kategorie" last. */
  breakdown: BreakdownEntry[];
  categoryFilter: string;
  onPeriodChange: (period: Period) => void;
  onFilterCategory: (key: string) => void;
  onManageCategories: () => void;
}

const SECTION_LABEL = 'text-[11px] font-bold uppercase tracking-wider text-muted';

type TileKey = 'published' | 'planned' | 'uncategorized';

// Invisible soft hyphens (U+00AD) mark where a narrow tile may break at 375px.
const TILES: { key: TileKey; label: string; breakable: string; Icon: LucideIcon }[] = [
  { key: 'published', label: 'Publikováno', breakable: 'Publi\u00ADko\u00ADvá\u00ADno', Icon: Send },
  { key: 'planned', label: 'Naplánováno', breakable: 'Na\u00ADplá\u00ADno\u00ADvá\u00ADno', Icon: CalendarClock },
  { key: 'uncategorized', label: 'Bez kategorie', breakable: 'Bez ka\u00ADte\u00ADgo\u00ADrie', Icon: Tag },
];

export default function VideoSummary({
  isAdmin, categories, posts, period, defaultMonthKey, total, stageCounts, breakdown, categoryFilter,
  onPeriodChange, onFilterCategory, onManageCategories,
}: VideoSummaryProps) {
  const monthKey = period.kind === 'month' ? period.key : null;
  const monthDate = monthKeyToDate(monthKey ?? defaultMonthKey);
  const uncategorized = breakdown.find((e) => e.key === NO_CATEGORY);
  const showBreakdown = categories.length > 0 || (!isAdmin && (uncategorized?.count ?? 0) > 0);
  const legend = breakdown.filter((e) => e.key !== NO_CATEGORY || e.count > 0);
  // "Bez kategorie" is an owner to-do, not something the client needs a tile for.
  const tiles = TILES.filter((t) => t.key !== 'uncategorized' || (isAdmin && categories.length > 0));
  const tileValue = (key: TileKey) => (key === 'uncategorized' ? uncategorized?.count ?? 0 : stageCounts[key]);
  const percent = (count: number) => (total === 0 ? '—' : `${Math.round((count / total) * 100)} %`);

  const stepMonth = (delta: 1 | -1) =>
    onPeriodChange({ kind: 'month', key: format(delta === 1 ? addMonths(monthDate, 1) : subMonths(monthDate, 1), 'yyyy-MM') });

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-7 border-b border-subtle-border">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            size="sm"
            value={period.kind}
            onChange={(v) => onPeriodChange(v === 'all' ? { kind: 'all' } : { kind: 'month', key: defaultMonthKey })}
            items={[
              { value: 'month', label: 'Měsíc' },
              { value: 'all', label: 'Celé období' },
            ]}
          />
          {period.kind === 'month' && (
            <div className="flex items-center bg-subtle rounded-full p-1 shrink-0">
              <IconButton icon={ChevronLeft} label="Předchozí měsíc" size="sm" variant="ghost" onClick={() => stepMonth(-1)} />
              <span className="min-w-28 px-1 text-center text-xs font-bold text-primary capitalize whitespace-nowrap">
                {format(monthDate, 'LLLL yyyy', { locale: cs })}
              </span>
              <IconButton icon={ChevronRight} label="Další měsíc" size="sm" variant="ghost" onClick={() => stepMonth(1)} />
            </div>
          )}
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" icon={Tags} onClick={onManageCategories}>Kategorie</Button>
          </div>
        )}
      </div>

      <CardBody className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-8">
        <div className="min-w-0">
          <p className="text-5xl font-bold tracking-tight text-primary leading-none">{total}</p>
          <p className="text-sm text-secondary mt-2">
            {pluralForm(total, 'natočené video', 'natočená videa', 'natočených videí')}
          </p>

          <div className={cn('grid gap-2 sm:gap-3 mt-5', tiles.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
            {tiles.map(({ key, label, breakable, Icon }) => (
              <div key={key} className="bg-subtle rounded-[var(--radius-field)] p-3 min-w-0">
                {/* Three columns at 375px leave ~70px — too narrow for "Nenaplánováno", so below sm the icon
                    stacks above the label and the label may break at a soft hyphen instead of truncating. */}
                <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-1.5 min-w-0">
                  <Icon className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted break-words sm:truncate sm:max-w-full" title={label}>
                    {breakable}
                  </span>
                </div>
                <p className="text-xl font-bold text-primary mt-1">{tileValue(key)}</p>
              </div>
            ))}
          </div>

          {showBreakdown ? (
            <>
              <p className={cn(SECTION_LABEL, 'mt-6 mb-3')}>Rozdělení podle kategorií</p>
              {total === 0 ? (
                <div className="h-2.5 w-full rounded-full bg-subtle" />
              ) : (
                <div className="flex h-2.5 w-full gap-[2px] rounded-full overflow-hidden">
                  {breakdown
                    .filter((e) => e.count > 0)
                    .map((e) => (
                      <div
                        key={e.key}
                        title={`${e.name} · ${pluralize(e.count, 'video', 'videa', 'videí')} · ${percent(e.count)}`}
                        style={{ flexGrow: e.count, background: e.color }}
                      />
                    ))}
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 mt-4">
                {legend.map((e) => (
                  <button
                    key={e.key}
                    type="button"
                    aria-pressed={categoryFilter === e.key}
                    onClick={() => onFilterCategory(e.key)}
                    className={cn(
                      'flex items-center gap-2.5 px-2 py-1.5 -mx-2 rounded-lg hover:bg-hover text-left cursor-pointer transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                      categoryFilter === e.key && 'bg-hover'
                    )}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: e.color }} />
                    <span className={cn('text-sm font-medium truncate flex-1 min-w-0', e.count === 0 ? 'text-muted' : 'text-primary')}>
                      {e.name}
                    </span>
                    <span className="text-sm font-semibold text-primary tabular-nums">{e.count}</span>
                    <span className="text-xs text-muted tabular-nums w-10 text-right">{percent(e.count)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            isAdmin && (
              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="text-sm text-muted">Zatím nemáte žádné kategorie.</p>
                <button
                  type="button"
                  onClick={onManageCategories}
                  className="text-sm font-semibold text-primary hover:underline underline-offset-2 cursor-pointer py-1"
                >
                  Nastavit kategorie
                </button>
              </div>
            )
          )}
        </div>

        <div className="min-w-0">
          <p className={cn(SECTION_LABEL, 'mb-3')}>Posledních 6 měsíců</p>
          <VideoTrendChart
            posts={posts}
            categories={categories}
            anchorKey={monthKey ?? defaultMonthKey}
            selectedKey={monthKey}
            onSelectMonth={(key) => onPeriodChange({ kind: 'month', key })}
          />
        </div>
      </CardBody>
    </Card>
  );
}
