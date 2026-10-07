import { useCallback } from 'react';
import { format } from 'date-fns';
import { cs } from 'date-fns/locale';
import type { Client, Post } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { getPostShareUrl, shareOrCopy } from '../lib/share';

/** Share or copy a direct link to one post in the client portal. */
export const useSharePost = () => {
  const { currentUser } = useAuth();
  const { toast } = useToast();

  return useCallback(
    async (client: Client, post: Post) => {
      const result = await shareOrCopy({
        url: getPostShareUrl(client, post.id),
        title: `${client.name} – ${post.title}`,
        text: `${post.title} · ${format(new Date(post.scheduledDate), "d. MMMM 'v' H:mm", { locale: cs })}`,
      });
      if (result === 'cancelled' || result === 'manual') return;

      // The client cannot open a draft, so the link would land on "not found" — say so now.
      if (currentUser && post.status === 'draft') {
        toast({
          title: result === 'copied' ? 'Odkaz zkopírován' : 'Odkaz sdílen',
          description: 'Příspěvek je zatím koncept — klient ho uvidí až po odeslání.',
          variant: 'info',
        });
        return;
      }
      if (result === 'copied') {
        toast({ title: 'Odkaz zkopírován', description: 'Otevře přímo tento příspěvek.', variant: 'success' });
      }
    },
    [currentUser, toast]
  );
};
