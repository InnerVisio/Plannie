import { format } from 'date-fns';
import type { CategoryColor, Post, VideoCategory } from '../types';
import { pluralForm } from './text';

/** Fixed order — validated so adjacent categories stay distinguishable, including for colour-blind
 * readers. New categories take the first unused slot. Never generate a ninth colour: the category
 * limit is the palette size. */
export const CATEGORY_COLORS: CategoryColor[] = ['blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red'];
export const MAX_CATEGORIES = CATEGORY_COLORS.length;

export const CATEGORY_COLOR_LABELS: Record<CategoryColor, string> = {
  blue: 'Modrá', orange: 'Oranžová', aqua: 'Tyrkysová', yellow: 'Žlutá',
  magenta: 'Růžová', green: 'Zelená', violet: 'Fialová', red: 'Červená',
};

export const UNCATEGORIZED_COLOR = 'var(--border-strong)';
export const UNCATEGORIZED_LABEL = 'Bez kategorie';

export const categoryColorVar = (color?: CategoryColor | null) => (color ? `var(--cat-${color})` : UNCATEGORIZED_COLOR);

export const CATEGORY_PRESETS = ['B2B', 'B2C', 'Trendy', 'Edukace', 'Zákulisí', 'Produkt'];

export const nextCategoryColor = (existing: VideoCategory[]): CategoryColor =>
  CATEGORY_COLORS.find((c) => !existing.some((cat) => cat.color === c)) ?? CATEGORY_COLORS[existing.length % MAX_CATEGORIES];

export const newCategoryId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);

/** Resolves a category id, treating a deleted category as uncategorized. */
export const findCategory = (categories: VideoCategory[], id: string | null | undefined) =>
  id ? categories.find((c) => c.id === id) ?? null : null;

/** The overview counts the calendar's video posts — there is no separate video record. */
export const isVideoPost = (post: Post) => post.postType === 'video' || post.postType === 'reel';

/** Key of the "Bez kategorie" bucket in breakdowns, counts and the list filter. */
export const NO_CATEGORY = 'none';

export const categoryKeyOf = (categories: VideoCategory[], post: Post) =>
  findCategory(categories, post.videoCategoryId)?.id ?? NO_CATEGORY;

export const countByCategory = (posts: Post[], categories: VideoCategory[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const post of posts) {
    const key = categoryKeyOf(categories, post);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
};

export const monthKey = (ms: number) => format(new Date(ms), 'yyyy-MM');

/** `yyyy-MM` → first day of that month, local time. */
export const monthKeyToDate = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1);
};

export const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('cs') + text.slice(1);

/** 1 video · 2–4 videa · 0, 5+ videí */
export const videoWord = (n: number) => pluralForm(n, 'video', 'videa', 'videí');
