import type { Client } from '../types';

export const getClientPortalUrl = (client: Pick<Client, 'shareableLinkId'>) =>
  `${window.location.origin}/client/${client.shareableLinkId}`;

/** Opens the client portal with one post already open — CalendarView consumes `?post=`. */
export const getPostShareUrl = (client: Pick<Client, 'shareableLinkId'>, postId: string) =>
  `${getClientPortalUrl(client)}?post=${encodeURIComponent(postId)}`;

export type ShareResult = 'shared' | 'copied' | 'manual' | 'cancelled';

/** Touch devices get the native share sheet (it includes Copy and sends straight to WhatsApp or
 * Messages); everything else copies to the clipboard. */
export async function shareOrCopy(data: { url: string; title?: string; text?: string }): Promise<ShareResult> {
  const preferShareSheet =
    typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;

  if (preferShareSheet) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      if ((error as DOMException)?.name === 'AbortError') return 'cancelled';
      // any other failure falls through to the clipboard
    }
  }

  try {
    await navigator.clipboard.writeText(data.url);
    return 'copied';
  } catch {
    // clipboard rejects on non-HTTPS origins and when permission is denied
    window.prompt('Zkopírujte odkaz ručně:', data.url);
    return 'manual';
  }
}
