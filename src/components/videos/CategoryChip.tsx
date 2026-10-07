import React from 'react';
import { ChevronDown, Tags } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import type { Post, VideoCategory } from '../../types';
import { useToast } from '../../contexts/ToastContext';
import { handleFirestoreError, OperationType } from '../../lib/firestore-errors';
import { UNCATEGORIZED_COLOR, UNCATEGORIZED_LABEL, categoryColorVar, findCategory } from '../../lib/videos';
import { cn } from '../../lib/cn';
import { Menu, type MenuEntry } from '../ui';

interface CategoryChipProps {
  post: Post;
  categories: VideoCategory[];
  /** Owner only — turns the chip into a category picker. */
  editable: boolean;
  onManageCategories: () => void;
}

const CHIP = 'inline-flex items-center gap-1.5 h-6 px-2 rounded-full bg-subtle text-[11px] font-semibold max-w-full';

export default function CategoryChip({ post, categories, editable, onManageCategories }: CategoryChipProps) {
  const { toast } = useToast();
  const category = findCategory(categories, post.videoCategoryId);

  const content = (
    <>
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: category ? categoryColorVar(category.color) : UNCATEGORIZED_COLOR }} />
      <span className={cn('truncate', category ? 'text-primary' : 'text-muted')}>{category ? category.name : UNCATEGORIZED_LABEL}</span>
    </>
  );

  if (!editable) return <span className={CHIP}>{content}</span>;

  const assign = async (categoryId: string | null) => {
    try {
      await updateDoc(doc(db, 'posts', post.id), { videoCategoryId: categoryId, updatedAt: Date.now() });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `posts/${post.id}`);
      toast({ title: 'Nepodařilo se změnit kategorii.', variant: 'error' });
    }
  };

  const items: MenuEntry[] = [
    ...categories.map((c) => ({
      label: c.name,
      swatch: categoryColorVar(c.color),
      checked: category?.id === c.id,
      onSelect: () => assign(c.id),
    })),
    { label: UNCATEGORIZED_LABEL, swatch: UNCATEGORIZED_COLOR, checked: !category, onSelect: () => assign(null) },
    'divider',
    { label: categories.length ? 'Upravit kategorie…' : 'Vytvořit kategorie…', icon: Tags, onSelect: onManageCategories },
  ];

  return (
    <Menu
      align="start"
      label="Změnit kategorii"
      items={items}
      className="max-w-full min-w-0"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={`Kategorie: ${category ? category.name : UNCATEGORIZED_LABEL}. Změnit`}
          title="Změnit kategorii"
          // The chip is 24px tall; the pseudo-element widens the touch target without moving the layout.
          className={cn(
            CHIP,
            'relative cursor-pointer hover:bg-hover transition-colors before:absolute before:-inset-y-2 before:-inset-x-1 before:content-[""]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]'
          )}
        >
          {content}
          <ChevronDown className="w-3 h-3 shrink-0 text-muted" />
        </button>
      )}
    />
  );
}
