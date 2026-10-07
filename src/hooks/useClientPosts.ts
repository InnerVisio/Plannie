import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import type { Post } from '../types';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';

const NONE: Post[] = [];

/** Every post of one client, with no date window — unlike the admin's global listener. */
export const useClientPosts = (clientId: string) => {
  const [state, setState] = useState<{ clientId: string; posts: Post[] } | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'posts'), where('clientId', '==', clientId));
    return onSnapshot(
      q,
      (snapshot) => {
        setState({ clientId, posts: snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as Post[] });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'posts');
        setState({ clientId, posts: NONE });
      }
    );
  }, [clientId]);

  const ready = state?.clientId === clientId;
  return { posts: ready ? state.posts : NONE, loading: !ready };
};
