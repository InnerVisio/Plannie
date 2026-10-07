import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import type { Comment } from '../types';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';

interface CommentsContextValue {
  unresolvedByPost: Record<string, number>;
  unresolvedComments: Comment[];
  /** All client comments regardless of resolution — backs the inbox's "Vše" tab. */
  allClientComments: Comment[];
  totalUnresolved: number;
  loading: boolean;
  resolveComment: (id: string) => Promise<void>;
  /** Throws on failure so call sites can surface an error toast. */
  resolvePost: (postId: string) => Promise<void>;
  deleteComment: (id: string) => Promise<void>;
  /** Deletes every comment (client and agency replies) of the given posts. */
  deletePostComments: (postId: string) => Promise<void>;
  deletePostsComments: (postIds: string[]) => Promise<void>;
}

const CommentsContext = createContext<CommentsContextValue>({
  unresolvedByPost: {},
  unresolvedComments: [],
  allClientComments: [],
  totalUnresolved: 0,
  loading: true,
  resolveComment: async () => {},
  resolvePost: async () => {},
  deleteComment: async () => {},
  deletePostComments: async () => {},
  deletePostsComments: async () => {},
});

export const useComments = () => useContext(CommentsContext);

/**
 * Provider for unresolved client comments — mount inside AppShell only (authenticated routes).
 * The public client portal must never subscribe to this.
 */
export const CommentsProvider = ({ children }: { children: React.ReactNode }) => {
  const [allClientComments, setAllClientComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Single `where` needs no composite index. Do NOT add `orderBy('createdAt')` alongside it —
    // that would require a composite index that doesn't exist, and the listener would fail
    // silently. Sort in JS instead, mirroring the precedent in PostModal's comment query.
    const q = query(collection(db, 'comments'), where('authorType', '==', 'client'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setAllClientComments(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as Comment[]);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'comments');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const resolveComment = async (id: string) => {
    try {
      await updateDoc(doc(db, 'comments', id), { resolvedAt: Date.now() });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `comments/${id}`);
      throw error;
    }
  };

  const resolvePost = async (postId: string) => {
    // Missing resolvedAt on older documents is treated as unresolved.
    const toResolve = allClientComments.filter((c) => c.postId === postId && !c.resolvedAt);
    try {
      // A batch containing an update to a deleted post fails as a whole, so only touch the post
      // when it still exists.
      const postSnap = await getDoc(doc(db, 'posts', postId));
      const batch = writeBatch(db);
      const resolvedAt = Date.now();
      toResolve.forEach((c) => batch.update(doc(db, 'comments', c.id), { resolvedAt }));
      if (postSnap.exists()) {
        batch.update(doc(db, 'posts', postId), { requiresAction: false, updatedAt: resolvedAt });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}`);
      throw error;
    }
  };

  const deleteComment = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'comments', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `comments/${id}`);
      throw error;
    }
  };

  const deletePostsComments = async (postIds: string[]) => {
    try {
      const refs: ReturnType<typeof doc>[] = [];
      const livePostRefs: ReturnType<typeof doc>[] = [];
      for (const postId of postIds) {
        const snap = await getDocs(query(collection(db, 'comments'), where('postId', '==', postId)));
        snap.docs.forEach((d) => refs.push(d.ref));
        const postSnap = await getDoc(doc(db, 'posts', postId));
        if (postSnap.exists()) livePostRefs.push(postSnap.ref);
      }
      const now = Date.now();
      const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [
        ...refs.map((r) => (b: ReturnType<typeof writeBatch>) => b.delete(r)),
        ...livePostRefs.map((r) => (b: ReturnType<typeof writeBatch>) => b.update(r, { requiresAction: false, updatedAt: now })),
      ];
      // Firestore caps a batch at 500 writes.
      for (let i = 0; i < ops.length; i += 450) {
        const batch = writeBatch(db);
        ops.slice(i, i + 450).forEach((op) => op(batch));
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'comments');
      throw error;
    }
  };

  const deletePostComments = (postId: string) => deletePostsComments([postId]);

  const value = useMemo<CommentsContextValue>(() => {
    // Missing resolvedAt on older documents is treated as unresolved.
    const unresolved = allClientComments.filter((c) => !c.resolvedAt);

    const unresolvedByPost: Record<string, number> = {};
    unresolved.forEach((c) => {
      unresolvedByPost[c.postId] = (unresolvedByPost[c.postId] ?? 0) + 1;
    });
    const unresolvedComments = [...unresolved].sort((a, b) => b.createdAt - a.createdAt);

    return {
      unresolvedByPost,
      unresolvedComments,
      allClientComments,
      totalUnresolved: unresolved.length,
      loading,
      resolveComment,
      resolvePost,
      deleteComment,
      deletePostComments,
      deletePostsComments,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allClientComments, loading]);

  return <CommentsContext.Provider value={value}>{children}</CommentsContext.Provider>;
};
