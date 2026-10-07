import React, { useCallback, useMemo, useState } from 'react';
import { Clapperboard, Tags } from 'lucide-react';
import { doc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import type { Client, Post } from '../../types';
import { useToast } from '../../contexts/ToastContext';
import { handleFirestoreError, OperationType } from '../../lib/firestore-errors';
import { pluralize } from '../../lib/text';
import { useAuth } from '../../contexts/AuthContext';
import { useClientPosts } from '../../hooks/useClientPosts';
import { matchesSearch } from '../../lib/text';
import { filterForClient } from '../../lib/visibility';
import {
  NO_CATEGORY, UNCATEGORIZED_COLOR, UNCATEGORIZED_LABEL, categoryColorVar, categoryKeyOf, countByCategory,
  isVideoPost, monthKey,
} from '../../lib/videos';
import { Button, Card, EmptyState, SkeletonCard } from '../ui';
import PostModal from '../PostModal';
import ClientPostModal from '../ClientPostModal';
import CategoryManagerModal from './CategoryManagerModal';
import VideoSummary, { type BreakdownEntry, type Period } from './VideoSummary';
import VideoList from './VideoList';

/** Overview of the client's video posts from the calendar, split by owner-defined categories. */
export default function VideoOverview({ client, isAdmin }: { client: Client; isAdmin: boolean }) {
  const { currentUser } = useAuth();
  const { toast } = useToast();
  // Own listener: the admin's global post listener only reaches 6 months back.
  const { posts: allPosts, loading } = useClientPosts(client.id);

  const [periodState, setPeriodState] = useState<Period | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [managingCategories, setManagingCategories] = useState(false);
  const [openPostId, setOpenPostId] = useState<string | null>(null);
  const closeCategories = useCallback(() => setManagingCategories(false), []);

  const categories = useMemo(() => client.videoCategories ?? [], [client.videoCategories]);

  const videos = useMemo(
    () => filterForClient(allPosts, isAdmin).filter(isVideoPost).sort((a, b) => b.scheduledDate - a.scheduledDate),
    [allPosts, isAdmin]
  );

  const currentMonthKey = monthKey(Date.now());
  // Default to everything — opening on the current month hid most videos and read as missing data.
  const period: Period = periodState ?? { kind: 'all' };
  const periodKey = period.kind === 'month' ? period.key : null;

  const periodVideos = useMemo(
    () => (periodKey ? videos.filter((p) => monthKey(p.scheduledDate) === periodKey) : videos),
    [videos, periodKey]
  );

  // Posts saved as "Obrázek / Příspěvek" in the period — usually videos created with the wrong
  // type. Offered to the owner for a one-click fix instead of silently missing from the count.
  const imagePosts = useMemo(() => {
    if (!isAdmin) return [];
    return allPosts.filter(
      (p) => (p.postType === 'post' || p.postType === 'image') && (!periodKey || monthKey(p.scheduledDate) === periodKey)
    );
  }, [allPosts, isAdmin, periodKey]);

  const convertToVideos = async (posts: Post[]) => {
    try {
      const batch = writeBatch(db);
      const now = Date.now();
      posts.forEach((p) => batch.update(doc(db, 'posts', p.id), { postType: 'video', updatedAt: now }));
      await batch.commit();
      toast({ title: `Převedeno na video: ${pluralize(posts.length, 'příspěvek', 'příspěvky', 'příspěvků')}`, variant: 'success' });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'posts');
      toast({ title: 'Nepodařilo se převést příspěvky.', variant: 'error' });
    }
  };

  const stageCounts = useMemo(() => {
    const published = periodVideos.filter((p) => p.status === 'published').length;
    return { published, planned: periodVideos.length - published };
  }, [periodVideos]);

  const tabCounts = useMemo(() => countByCategory(periodVideos, categories), [periodVideos, categories]);

  const breakdown = useMemo<BreakdownEntry[]>(
    () => [
      ...categories.map((c) => ({ key: c.id, name: c.name, color: categoryColorVar(c.color), count: tabCounts[c.id] ?? 0 })),
      { key: NO_CATEGORY, name: UNCATEGORIZED_LABEL, color: UNCATEGORIZED_COLOR, count: tabCounts[NO_CATEGORY] ?? 0 },
    ],
    [categories, tabCounts]
  );

  // A filter on a category that has just been deleted falls back to "Vše" instead of an empty list.
  const effectiveFilter =
    categoryFilter === 'all' || categoryFilter === NO_CATEGORY || categories.some((c) => c.id === categoryFilter)
      ? categoryFilter
      : 'all';

  const filtered = useMemo(() => {
    const query = search.trim();
    return periodVideos.filter(
      (p) =>
        (effectiveFilter === 'all' || categoryKeyOf(categories, p) === effectiveFilter) &&
        (!query || matchesSearch(p.title, query))
    );
  }, [periodVideos, categories, effectiveFilter, search]);

  if (loading) {
    return (
      <div className="space-y-4 sm:space-y-6">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  // Resolved live on every render, so edits show up and a deleted post closes its modal.
  const openPost = openPostId ? videos.find((p) => p.id === openPostId) : undefined;
  const openCategories = () => setManagingCategories(true);

  return (
    <>
      {videos.length === 0 ? (
        <Card>
          <EmptyState
            icon={Clapperboard}
            title={isAdmin ? 'V kalendáři zatím nejsou žádná videa' : 'Přehled videí se připravuje'}
            description={
              isAdmin
                ? 'Každý příspěvek typu Video / Reel se tu objeví sám. Kategorie (např. B2B, B2C, Trendy) mu vyberete při vytváření nebo tady jedním klikem.'
                : 'Jakmile budou naplánovaná první videa, uvidíte je tady.'
            }
            action={
              isAdmin && categories.length === 0 ? (
                <Button variant="secondary" icon={Tags} onClick={openCategories}>Nastavit kategorie</Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <VideoSummary
            isAdmin={isAdmin}
            categories={categories}
            posts={videos}
            period={period}
            defaultMonthKey={currentMonthKey}
            total={periodVideos.length}
            stageCounts={stageCounts}
            breakdown={breakdown}
            categoryFilter={effectiveFilter}
            onPeriodChange={setPeriodState}
            onFilterCategory={setCategoryFilter}
            onManageCategories={openCategories}
          />

          <VideoList
            client={client}
            categories={categories}
            isAdmin={isAdmin}
            grouped={period.kind === 'all'}
            posts={filtered}
            periodCount={periodVideos.length}
            tabCounts={tabCounts}
            categoryFilter={effectiveFilter}
            search={search}
            onCategoryFilter={setCategoryFilter}
            onSearch={setSearch}
            onClearFilters={() => {
              setCategoryFilter('all');
              setSearch('');
            }}
            onOpen={(post: Post) => setOpenPostId(post.id)}
            imagePosts={imagePosts}
            onConvertToVideos={convertToVideos}
            onManageCategories={openCategories}
          />
        </div>
      )}

      {openPost &&
        (currentUser ? (
          <PostModal post={openPost} client={client} onClose={() => setOpenPostId(null)} />
        ) : (
          <ClientPostModal post={openPost} client={client} onClose={() => setOpenPostId(null)} />
        ))}

      {isAdmin && managingCategories && (
        <CategoryManagerModal client={client} posts={videos} onClose={closeCategories} />
      )}
    </>
  );
}
