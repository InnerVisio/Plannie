import React, { useState } from 'react';
import { format } from 'date-fns';
import { cs } from 'date-fns/locale';
import { Clapperboard, Link2 } from 'lucide-react';
import type { Client, Post, VideoCategory } from '../../types';
import { useSharePost } from '../../hooks/useSharePost';
import { StatusBadge, IconButton } from '../ui';
import CategoryChip from './CategoryChip';

interface VideoRowProps {
  post: Post;
  client: Client;
  categories: VideoCategory[];
  isAdmin: boolean;
  onOpen: (post: Post) => void;
  onManageCategories: () => void;
}

const driveThumb = (url?: string) => {
  if (!url || !url.includes('google.com')) return null;
  const id = url.match(/\/d\/([-\w]{25,})/)?.[1] ?? url.match(/[?&]id=([-\w]{25,})/)?.[1];
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w200` : null;
};

export default function VideoRow({ post, client, categories, isAdmin, onOpen, onManageCategories }: VideoRowProps) {
  const sharePost = useSharePost();
  const thumb = driveThumb(post.mediaUrls?.[0]);
  const [thumbFailed, setThumbFailed] = useState(false);

  return (
    <div
      onClick={() => onOpen(post)}
      className="flex items-center gap-3 px-5 sm:px-7 py-3 cursor-pointer hover:bg-hover transition-colors"
    >
      <div className="w-10 h-14 rounded-lg overflow-hidden bg-subtle shrink-0 flex items-center justify-center">
        {thumb && !thumbFailed ? (
          <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={() => setThumbFailed(true)} />
        ) : (
          <Clapperboard className="w-4 h-4 text-muted" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <button type="button" className="block w-full text-left text-sm font-semibold text-primary line-clamp-2 leading-snug outline-none focus-visible:underline">
          {post.title}
        </button>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <CategoryChip post={post} categories={categories} editable={isAdmin} onManageCategories={onManageCategories} />
          <span className="text-xs text-muted">{format(new Date(post.scheduledDate), "d. M. 'v' H:mm", { locale: cs })}</span>
        </div>
      </div>

      <div className="hidden sm:block shrink-0">
        <StatusBadge post={post} size="sm" />
      </div>

      <IconButton
        icon={Link2}
        label="Kopírovat odkaz na příspěvek"
        variant="ghost"
        size="sm"
        onClick={(e) => {
          e.stopPropagation();
          sharePost(client, post);
        }}
      />
    </div>
  );
}
