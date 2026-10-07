export const getEmbedUrl = (url: string) => {
  if (!url) return '';
  
  // Google Drive File
  const driveFileRegex = /(?:https?:\/\/)?(?:drive|docs)\.google\.com\/(?:(?:file|presentation|document|spreadsheets)\/d\/|open\?id=)([-\w]{25,})/;
  const fileMatch = url.match(driveFileRegex);
  if (fileMatch && fileMatch[1]) {
    return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
  }

  // Google Drive Folder
  const driveFolderRegex = /(?:https?:\/\/)?drive\.google\.com\/(?:drive\/)?folders\/([-\w]{25,})/;
  const folderMatch = url.match(driveFolderRegex);
  if (folderMatch && folderMatch[1]) {
    return `https://drive.google.com/embeddedfolderview?id=${folderMatch[1]}#grid`;
  }

  // Canva
  const canvaRegex = /(?:https?:\/\/)?(?:www\.)?canva\.com\/design\/([a-zA-Z0-9]+)\/([a-zA-Z0-9_-]+)\/(?:edit|view)/;
  const canvaMatch = url.match(canvaRegex);
  if (canvaMatch && canvaMatch[1]) {
    // Return Canva embed URL
    return `https://www.canva.com/design/${canvaMatch[1]}/${canvaMatch[2]}/view?embed`;
  }

  // If it's already an embed link from Canva
  if (url.includes('canva.com') && url.includes('view?embed')) {
    return url;
  }

  return url;
};

export type MediaKind = 'drive-file' | 'google-doc' | 'drive-folder' | 'canva' | 'other';

export interface MediaInfo {
  url: string;
  kind: MediaKind;
  driveId?: string;
  embedUrl: string;
  openUrl: string;
  openLabel: string;
  downloadUrl?: string;
}

export const getDriveThumbnailUrl = (id: string, width: number) =>
  `https://drive.google.com/thumbnail?id=${id}&sz=w${width}`;

/** `confirm=t` skips Drive's "can't scan this file for viruses" page, which large files (≈100 MB+)
 * otherwise get instead of the file — that page broke both the download and native playback. */
export const getDriveDownloadUrl = (id: string) =>
  `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;

const DRIVE_FILE_PATH_RE = /drive\.google\.com\/file\/(?:u\/\d+\/)?d\/([-\w]{25,})/;
const DRIVE_FILE_QUERY_RE = /drive\.google\.com\/(?:open|uc|thumbnail)?\?(?:[^#]*&)?id=([-\w]{25,})/;
const GOOGLE_DOC_RE = /docs\.google\.com\/(?:document|presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([-\w]{25,})/;
const DRIVE_FOLDER_RE = /drive\.google\.com\/(?:drive\/)?folders\/([-\w]{25,})/;
const CANVA_RE = /(?:^|\/\/|\.)canva\.com(?:[/?#]|$)/i;

export const parseMediaUrl = (url: string): MediaInfo => {
  const embedUrl = getEmbedUrl(url);

  const fileMatch = url.match(DRIVE_FILE_PATH_RE) ?? url.match(DRIVE_FILE_QUERY_RE);
  if (fileMatch) {
    const id = fileMatch[1];
    return {
      url,
      kind: 'drive-file',
      driveId: id,
      // Built from the id so share-link shapes getEmbedUrl does not know (uc?id=, thumbnail?id=) still embed.
      embedUrl: `https://drive.google.com/file/d/${id}/preview`,
      openUrl: `https://drive.google.com/file/d/${id}/view`,
      openLabel: 'Otevřít na Disku',
      downloadUrl: getDriveDownloadUrl(id),
    };
  }

  const docMatch = url.match(GOOGLE_DOC_RE);
  if (docMatch) {
    return { url, kind: 'google-doc', driveId: docMatch[1], embedUrl, openUrl: url, openLabel: 'Otevřít zdroj' };
  }

  const folderMatch = url.match(DRIVE_FOLDER_RE);
  if (folderMatch) {
    return { url, kind: 'drive-folder', driveId: folderMatch[1], embedUrl, openUrl: url, openLabel: 'Otevřít složku' };
  }

  if (CANVA_RE.test(url)) {
    return { url, kind: 'canva', embedUrl, openUrl: url, openLabel: 'Otevřít v Canvě' };
  }

  return { url, kind: 'other', embedUrl, openUrl: url, openLabel: 'Otevřít zdroj' };
};
