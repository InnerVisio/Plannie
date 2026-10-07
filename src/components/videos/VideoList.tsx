import React from 'react';
import { format } from 'date-fns';
import { cs } from 'date-fns/locale';
import { Clapperboard, Search } from 'lucide-react';
import type { Client, Post, VideoCategory } from '../../types';
import { NO_CATEGORY, UNCATEGORIZED_LABEL, monthKey } from '../../lib/videos';
import { Button, Card, CardHeader, EmptyState, Input, Tabs } from '../ui';
import VideoRow from './VideoRow';

interface VideoListProps {
  client: Client;
  categories: VideoCategory[];
  isAdmin: boolean;
  /** "Celé období" — rows are grouped by month. */
  grouped: boolean;
  /** Posts that passed the category filter and the search. */
  posts: Post[];
  /** Video posts in the period before any filter, and their per-category split. */
  periodCount: number;
  tabCounts: Record<string, number>;
  categoryFilter: string;
  search: string;
  onCategoryFilter: (key: string) => void;
  onSearch: (value: string) => void;
  onClearFilters: () => void;
  onOpen: (post: Post) => void;
  onManageCategories: () => void;
  /** Owner only: posts in the period saved as "Obrázek / Příspěvek" — likely mistyped videos. */
  imagePosts?: Post[];
  onConvertToVideos?: (posts: Post[]) => void;
}

export default function VideoList({
  client, categories, isAdmin, grouped, posts, periodCount, tabCounts, categoryFilter, search,
  onCategoryFilter, onSearch, onClearFilters, onOpen, onManageCategories, imagePosts = [], onConvertToVideos,
}: VideoListProps) {
  const uncategorizedCount = tabCounts[NO_CATEGORY] ?? 0;
  const tabItems = [
    { value: 'all', label: `Vše (${periodCount})` },
    ...categories.map((c) => ({ value: c.id, label: `${c.name} (${tabCounts[c.id] ?? 0})` })),
    ...(uncategorizedCount > 0 || categoryFilter === NO_CATEGORY
      ? [{ value: NO_CATEGORY, label: `${UNCATEGORIZED_LABEL} (${uncategorizedCount})` }]
      : []),
  ];

  const renderRow = (post: Post) => (
    <div key={post.id} className="border-t border-subtle-border">
      <VideoRow
        post={post}
        client={client}
        categories={categories}
        isAdmin={isAdmin}
        onOpen={onOpen}
        onManageCategories={onManageCategories}
      />
    </div>
  );

  const months: { key: string; date: number; posts: Post[] }[] = [];
  if (grouped) {
    for (const post of posts) {
      const key = monthKey(post.scheduledDate);
      const last = months[months.length - 1];
      if (last && last.key === key) last.posts.push(post);
      else months.push({ key, date: post.scheduledDate, posts: [post] });
    }
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Videa" count={posts.length} />

      <div className="px-5 sm:px-7 pt-4 flex flex-col gap-3">
        <Tabs size="sm" value={categoryFilter} onChange={onCategoryFilter} items={tabItems} className="self-start" />
        <Input
          icon={Search}
          placeholder="Hledat video…"
          aria-label="Hledat video"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          className="sm:max-w-xs"
        />
        {isAdmin && imagePosts.length > 0 && onConvertToVideos && (
          <div className="rounded-[var(--radius-field)] bg-subtle border border-subtle-border px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <p className="text-sm text-secondary flex-1 min-w-0">
              {imagePosts.length === 1 ? 'Další příspěvek je uložený' : 'Další příspěvky jsou uložené'} jako obrázek, proto tu nejsou:{' '}
              <span className="text-primary font-medium">{imagePosts.slice(0, 3).map((p) => p.title).join(', ')}</span>
              {imagePosts.length > 3 && ` a další ${imagePosts.length - 3}`}
            </p>
            <Button size="sm" variant="secondary" onClick={() => onConvertToVideos(imagePosts)}>
              {imagePosts.length === 1 ? 'Převést na video' : 'Převést na videa'}
            </Button>
          </div>
        )}
        {isAdmin && categories.length > 0 && uncategorizedCount > 0 && categoryFilter !== NO_CATEGORY && (
          <p className="text-sm text-secondary">
            Videa bez kategorie: {uncategorizedCount}.{' '}
            <button
              type="button"
              onClick={() => onCategoryFilter(NO_CATEGORY)}
              className="font-semibold text-primary hover:underline underline-offset-2 cursor-pointer"
            >
              Zobrazit a zařadit
            </button>
          </p>
        )}
      </div>

      {periodCount === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title="V tomto období nejsou v kalendáři žádná videa"
          description={isAdmin ? 'Videa se sem přidávají sama — stačí v kalendáři vytvořit příspěvek typu Video / Reel.' : undefined}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Žádná videa neodpovídají filtru"
          action={<Button variant="secondary" onClick={onClearFilters}>Zrušit filtry</Button>}
        />
      ) : grouped ? (
        <div className="mt-3 pb-2">
          {months.map((month) => (
            <section key={month.key}>
              <h3 className="px-5 sm:px-7 pt-5 pb-2 text-sm font-bold text-primary capitalize">
                {format(new Date(month.date), 'LLLL yyyy', { locale: cs })}
              </h3>
              {month.posts.map(renderRow)}
            </section>
          ))}
        </div>
      ) : (
        <div className="mt-3">{posts.map(renderRow)}</div>
      )}
    </Card>
  );
}
