import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { doc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import type { CategoryColor, Client, Post, VideoCategory } from '../../types';
import { useToast } from '../../contexts/ToastContext';
import { handleFirestoreError, OperationType } from '../../lib/firestore-errors';
import { pluralize } from '../../lib/text';
import {
  CATEGORY_COLORS, CATEGORY_COLOR_LABELS, CATEGORY_PRESETS, MAX_CATEGORIES, categoryColorVar, nextCategoryColor,
  newCategoryId,
} from '../../lib/videos';
import { Button, IconButton, Input, Menu, Modal, useConfirm } from '../ui';

interface CategoryManagerModalProps {
  client: Client;
  /** The client's video posts — to count usage and clear deleted categories. */
  posts: Post[];
  onClose: () => void;
}

const normalizeName = (name: string) => name.trim().toLowerCase();

export default function CategoryManagerModal({ client, posts, onClose }: CategoryManagerModalProps) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const original = useMemo(() => client.videoCategories ?? [], [client.videoCategories]);
  // Edits a local draft; nothing is written until "Uložit".
  const [draft, setDraft] = useState<VideoCategory[]>(() => original.map((c) => ({ ...c })));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const atLimit = draft.length >= MAX_CATEGORIES;
  const usage = (id: string) => posts.filter((p) => p.videoCategoryId === id).length;
  const presets = CATEGORY_PRESETS.filter((p) => !draft.some((c) => normalizeName(c.name) === normalizeName(p)));

  const update = (id: string, patch: Partial<VideoCategory>) => {
    setError('');
    setDraft((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const add = (name: string, focus: boolean) => {
    if (draft.length >= MAX_CATEGORIES) return;
    const category: VideoCategory = { id: newCategoryId(), name, color: nextCategoryColor(draft) };
    setError('');
    setDraft((prev) => [...prev, category]);
    setFocusId(focus ? category.id : null);
  };

  const handleSave = async () => {
    const names = draft.map((c) => normalizeName(c.name));
    if (names.some((n) => n === '')) {
      setError('Vyplňte název u všech kategorií.');
      return;
    }
    if (new Set(names).size !== names.length) {
      setError('Názvy kategorií se nesmí opakovat.');
      return;
    }

    const cleaned = draft.map((c) => ({ id: c.id, name: c.name.trim(), color: c.color }));
    const removedIds = original.filter((c) => !draft.some((d) => d.id === c.id)).map((c) => c.id);
    const affected = posts.filter((p) => p.videoCategoryId && removedIds.includes(p.videoCategoryId));

    if (affected.length > 0) {
      const n = affected.length;
      const ok = await confirm({
        title: 'Odebrat kategorie?',
        description: `${pluralize(n, 'video', 'videa', 'videí')} ${n >= 2 && n <= 4 ? 'zůstanou' : 'zůstane'} bez kategorie.`,
        confirmLabel: 'Odebrat',
        variant: 'danger',
      });
      if (!ok) return;
    }

    setSubmitting(true);
    try {
      const now = Date.now();
      const batch = writeBatch(db);
      batch.update(doc(db, 'clients', client.id), { videoCategories: cleaned });
      affected.forEach((p) => batch.update(doc(db, 'posts', p.id), { videoCategoryId: null, updatedAt: now }));
      await batch.commit();
      toast({ title: 'Kategorie uloženy', variant: 'success' });
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `clients/${client.id}`);
      toast({ title: 'Nepodařilo se uložit kategorie.', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Kategorie videí"
      subtitle="Klient je uvidí v přehledu videí."
      footer={
        <div>
          {error && (
            <p className="text-sm mb-3" style={{ color: 'var(--status-revision-fg)' }}>{error}</p>
          )}
          <div className="flex gap-3">
            <Button variant="ghost" fullWidth onClick={onClose}>Zrušit</Button>
            <Button variant="primary" fullWidth loading={submitting} onClick={handleSave}>Uložit</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {draft.length > 0 && (
          <div className="space-y-3">
            {draft.map((category, index) => {
              const label = category.name.trim() || String(index + 1);
              const used = usage(category.id);
              return (
                <div key={category.id} className="flex items-center gap-2">
                  <Menu
                    align="start"
                    width={200}
                    label={`Barva kategorie ${label}`}
                    items={CATEGORY_COLORS.map((c: CategoryColor) => ({
                      label: CATEGORY_COLOR_LABELS[c],
                      swatch: categoryColorVar(c),
                      checked: c === category.color,
                      onSelect: () => update(category.id, { color: c }),
                    }))}
                    trigger={(props) => (
                      <button
                        type="button"
                        {...props}
                        aria-label={`Barva kategorie ${label}`}
                        title={CATEGORY_COLOR_LABELS[category.color]}
                        className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center bg-subtle border border-subtle-border cursor-pointer hover:bg-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        <span className="w-3.5 h-3.5 rounded-full" style={{ background: categoryColorVar(category.color) }} />
                      </button>
                    )}
                  />
                  <Input
                    value={category.name}
                    placeholder="Název kategorie"
                    aria-label={`Název kategorie ${index + 1}`}
                    autoFocus={category.id === focusId}
                    onChange={(e) => update(category.id, { name: e.target.value })}
                  />
                  <span className="text-xs text-muted whitespace-nowrap hidden sm:block">
                    {pluralize(used, 'video', 'videa', 'videí')}
                  </span>
                  <IconButton
                    icon={Trash2}
                    variant="danger"
                    label="Odebrat kategorii"
                    onClick={() => {
                      setError('');
                      setDraft((prev) => prev.filter((c) => c.id !== category.id));
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button variant="ghost" icon={Plus} disabled={atLimit} onClick={() => add('', true)}>
            Přidat kategorii
          </Button>
          {atLimit && <p className="text-xs text-muted">Nejvýše 8 kategorií — barvy musí zůstat rozlišitelné.</p>}
        </div>

        {!atLimit && presets.length > 0 && (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2">Rychle přidat</p>
            <div className="flex flex-wrap gap-2">
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => add(preset, false)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-subtle-border text-xs font-semibold text-secondary hover:bg-hover cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <Plus className="w-3 h-3" />
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
