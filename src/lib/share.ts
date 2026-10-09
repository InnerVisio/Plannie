import type { Client } from '../types';

export const getClientPortalUrl = (client: Pick<Client, 'shareableLinkId'>) =>
  `${window.location.origin}/client/${client.shareableLinkId}`;

/** Opens the client portal with one post already open — CalendarView consumes `?post=`. */
export const getPostShareUrl = (client: Pick<Client, 'shareableLinkId'>, postId: string) =>
  `${getClientPortalUrl(client)}?post=${encodeURIComponent(postId)}`;

export type ShareResult = 'shared' | 'copied' | 'manual' | 'cancelled';

/** Clipboard API needs HTTPS; the hidden-textarea fallback also works on plain-HTTP origins
 * (e.g. testing on a phone over the LAN) as long as it runs inside the tap. */
export async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, value.length); // iOS ignores select() alone
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  textarea.remove();
  return ok;
}

/** Touch devices get the native share sheet (it includes Copy and sends straight to WhatsApp or
 * Messages); everything else copies to the clipboard. Only the URL and a title are shared — with a
 * `text` field too, iOS "Copy" and several apps keep the text and drop the link. */
export async function shareOrCopy(data: { url: string; title?: string }): Promise<ShareResult> {
  const preferShareSheet =
    typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;

  if (preferShareSheet) {
    try {
      await navigator.share({ url: data.url, title: data.title });
      return 'shared';
    } catch (error) {
      if ((error as DOMException)?.name === 'AbortError') return 'cancelled';
      // any other failure falls through to copying
    }
  }

  if (await copyText(data.url)) return 'copied';
  window.prompt('Zkopírujte odkaz ručně:', data.url);
  return 'manual';
}
