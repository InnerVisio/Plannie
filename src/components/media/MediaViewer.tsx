import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Folder, FolderOpen, Info, Loader2, Palette, Play,
  type LucideIcon,
} from 'lucide-react';
import type { Post } from '../../types';
import { cn } from '../../lib/cn';
import { isVideoType } from '../../lib/status';
import { getDriveThumbnailUrl, getDriveDownloadUrl, parseMediaUrl, type MediaInfo } from '../../lib/media';

interface MediaViewerProps {
  urls: string[];
  postType: Post['postType'];
  isAdmin: boolean;
}

/** Drive ids whose direct stream failed this session — no point retrying when the user flips back. */
const nativeFailed = new Set<string>();

const NATIVE_START_TIMEOUT_MS = 12000;

const IFRAME_ALLOW = 'autoplay; fullscreen; encrypted-media';

function Spinner({ className }: { className: string }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      <Loader2 className={cn('w-6 h-6 animate-spin', className)} />
    </div>
  );
}

/** Drive's player lays itself out for a desktop-width page; in a narrow frame it crops the video
 * off-centre. Render it at least this wide and scale it down to fit. */
const DRIVE_MIN_WIDTH = 640;

function EmbedFrame({ src, spinnerClass, minWidth }: { src: string; spinnerClass: string; minWidth?: number }) {
  const [loading, setLoading] = useState(true);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!minWidth || !boxRef.current) return;
    const el = boxRef.current;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [minWidth]);

  const scale = minWidth && box && box.w > 0 && box.w < minWidth ? box.w / minWidth : 1;
  const frameStyle: React.CSSProperties =
    scale < 1 && box
      ? { width: minWidth, height: box.h / scale, transform: `scale(${scale})`, transformOrigin: 'top left' }
      : { width: '100%', height: '100%' };

  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      {loading && <Spinner className={spinnerClass} />}
      <iframe
        src={src}
        title="Náhled média"
        className="absolute top-0 left-0 border-0"
        style={frameStyle}
        allow={IFRAME_ALLOW}
        allowFullScreen
        referrerPolicy="no-referrer"
        onLoad={() => setLoading(false)}
      />
    </div>
  );
}

function StageImage({ src, spinnerClass, onError }: { src: string; spinnerClass: string; onError: () => void }) {
  const [loading, setLoading] = useState(true);
  return (
    <>
      {loading && <Spinner className={spinnerClass} />}
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-contain"
        onLoad={() => setLoading(false)}
        onError={onError}
      />
    </>
  );
}

/**
 * Plays a Drive video with a native <video>, so iOS shows exactly one set of controls. The element is
 * always mounted and play() runs inside the click handler — iOS only allows playback with sound from
 * within the user gesture, so autoPlay on a freshly mounted element would need a second tap.
 */
function VideoStage({ info, onThumbFailed }: { info: MediaInfo; onThumbFailed: (url: string) => void }) {
  const id = info.driveId as string;
  const videoRef = useRef<HTMLVideoElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const aliveRef = useRef(true);
  const [started, setStarted] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [posterOk, setPosterOk] = useState(true);
  const [useIframe, setUseIframe] = useState(() => nativeFailed.has(id));

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      window.clearTimeout(timerRef.current);
    };
  }, []);

  const fallback = useCallback(() => {
    // A play() rejected only because the stage was torn down says nothing about the file.
    if (!aliveRef.current) return;
    window.clearTimeout(timerRef.current);
    nativeFailed.add(id);
    setUseIframe(true);
  }, [id]);

  const handlePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    const playing = video.play();
    setStarted(true);
    setWaiting(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (videoRef.current && videoRef.current.readyState === 0) fallback();
    }, NATIVE_START_TIMEOUT_MS);
    playing?.catch((err: unknown) => {
      if ((err as DOMException | undefined)?.name === 'NotAllowedError') {
        // Keep the native controls up so the user can press Apple's own play button.
        if (aliveRef.current) setWaiting(false);
        return;
      }
      fallback();
    });
  };

  if (useIframe) return <EmbedFrame src={info.embedUrl} spinnerClass="text-white/70" minWidth={DRIVE_MIN_WIDTH} />;

  return (
    <>
      <video
        ref={videoRef}
        src={getDriveDownloadUrl(id)}
        playsInline
        preload="metadata"
        controls={started}
        className="absolute inset-0 w-full h-full object-contain"
        onError={fallback}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onWaiting={() => setWaiting(true)}
      />
      {started && waiting && <Spinner className="text-white/70" />}
      {!started && (
        <button
          type="button"
          onClick={handlePlay}
          aria-label="Přehrát video"
          className="group/play absolute inset-0 z-10 flex items-center justify-center bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
        >
          {posterOk && (
            <img
              src={getDriveThumbnailUrl(id, 1080)}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-contain"
              onError={() => {
                setPosterOk(false);
                onThumbFailed(info.url);
              }}
            />
          )}
          <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
          <span className="relative w-16 h-16 rounded-full bg-white/90 text-black shadow-[var(--shadow-pop)] flex items-center justify-center transition-transform group-hover/play:scale-105 group-active/play:scale-95">
            <Play className="w-7 h-7 ml-1" fill="currentColor" />
          </span>
        </button>
      )}
    </>
  );
}

function Stage({
  info, isVideo, onThumbFailed,
}: { info: MediaInfo; isVideo: boolean; onThumbFailed: (url: string) => void; key?: React.Key }) {
  const [imageFailed, setImageFailed] = useState(false);
  const spinnerClass = isVideo ? 'text-white/70' : 'text-muted';

  if (info.kind === 'drive-file' && info.driveId) {
    if (isVideo) return <VideoStage info={info} onThumbFailed={onThumbFailed} />;
    if (!imageFailed) {
      return (
        <StageImage
          src={getDriveThumbnailUrl(info.driveId, 1600)}
          spinnerClass={spinnerClass}
          onError={() => {
            setImageFailed(true);
            onThumbFailed(info.url);
          }}
        />
      );
    }
  }
  return (
    <EmbedFrame
      src={info.embedUrl}
      spinnerClass={spinnerClass}
      minWidth={info.kind === 'drive-file' || info.kind === 'google-doc' ? DRIVE_MIN_WIDTH : undefined}
    />
  );
}

function Thumb({
  info, number, active, onSelect, onFailed, buttonRef,
}: {
  info: MediaInfo;
  number: number;
  active: boolean;
  onSelect: () => void;
  onFailed: (url: string) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  key?: React.Key;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = info.kind === 'drive-file' && !!info.driveId && !failed;
  const Icon: LucideIcon | null =
    info.kind === 'drive-folder' ? Folder : info.kind === 'canva' ? Palette : info.kind === 'google-doc' ? FileText : null;

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onSelect}
      aria-label={`Médium ${number}`}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'relative w-12 h-12 rounded-xl overflow-hidden bg-subtle border border-subtle-border shrink-0 flex items-center justify-center text-muted',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--bg-surface)]',
        active && 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[color:var(--bg-surface)]'
      )}
    >
      {showImage ? (
        <img
          src={getDriveThumbnailUrl(info.driveId as string, 200)}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => {
            setFailed(true);
            onFailed(info.url);
          }}
        />
      ) : Icon ? (
        <Icon className="w-5 h-5" />
      ) : (
        <span className="text-sm font-bold">{number}</span>
      )}
    </button>
  );
}

function LinkButton({
  href, icon: Icon, download, children,
}: { href: string; icon: LucideIcon; download?: boolean; children: React.ReactNode; key?: React.Key }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      download={download ? '' : undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-field)] font-semibold transition-colors active:scale-[.98]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-app)]',
        'h-9 px-3 text-[13px] bg-surface border border-subtle-border text-primary hover:bg-hover',
        'w-full min-w-0'
      )}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className="truncate">{children}</span>
    </a>
  );
}

const NAV_BUTTON_CLASS = cn(
  'absolute top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full flex items-center justify-center',
  'bg-black/45 text-white backdrop-blur-sm transition-opacity',
  '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'
);

export default function MediaViewer({ urls, postType, isAdmin }: MediaViewerProps) {
  const [rawIndex, setRawIndex] = useState(0);
  const [thumbFailed, setThumbFailed] = useState<ReadonlySet<string>>(() => new Set());
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastScrolledIndex = useRef(0);

  const count = urls.length;
  const index = Math.min(rawIndex, Math.max(count - 1, 0));
  const info = parseMediaUrl(urls[index] ?? '');
  const isVideo = isVideoType(postType);
  const multiple = count > 1;

  const step = useCallback((delta: number) => {
    setRawIndex((i) => (Math.min(i, count - 1) + delta + count) % count);
  }, [count]);

  const handleThumbFailed = useCallback((url: string) => {
    setThumbFailed((prev) => (prev.has(url) ? prev : new Set(prev).add(url)));
  }, []);

  useEffect(() => {
    if (count < 2) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        // A focused <video> uses the arrows to seek.
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'VIDEO' || target.isContentEditable) return;
      }
      step(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [count, step]);

  useEffect(() => {
    // Compared against the last index rather than a first-run flag so StrictMode's second effect pass
    // does not scroll the modal on mount.
    if (lastScrolledIndex.current === index) return;
    lastScrolledIndex.current = index;
    thumbRefs.current[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index]);

  if (count === 0) return null;

  const actions: Array<{ href: string; icon: LucideIcon; label: string; download?: boolean }> = [];
  if (info.kind === 'drive-file') {
    if (info.downloadUrl) {
      actions.push({ href: info.downloadUrl, icon: Download, label: isVideo ? 'Stáhnout video' : 'Stáhnout', download: true });
    }
    actions.push({ href: info.openUrl, icon: ExternalLink, label: info.openLabel });
  } else if (info.kind === 'drive-folder') {
    actions.push({ href: info.openUrl, icon: FolderOpen, label: info.openLabel });
  } else {
    actions.push({ href: info.openUrl, icon: ExternalLink, label: info.openLabel });
  }

  const showSharingHint = isAdmin && info.kind === 'drive-file' && thumbFailed.has(info.url);

  return (
    <div className="min-w-0">
      <div
        className={cn(
          'group relative mx-auto max-w-full overflow-hidden rounded-[var(--radius-field)]',
          // md+: the column is sticky inside a 90dvh modal, so the stage plus strip plus action row
          // must fit the modal body (90dvh minus header, footer and padding) or the actions fall
          // below the fold. Mobile stacks and scrolls, so it can use more of the screen.
          isVideo
            ? cn(
                'bg-black h-[clamp(280px,calc(100dvh-300px),600px)]',
                multiple ? 'md:h-[clamp(240px,calc(90dvh-350px),600px)]' : 'md:h-[clamp(280px,calc(90dvh-270px),600px)]'
              )
            : cn(
                'bg-subtle h-[clamp(240px,calc(100dvh-300px),425px)]',
                multiple ? 'md:h-[clamp(200px,calc(90dvh-350px),425px)]' : 'md:h-[clamp(240px,calc(90dvh-270px),425px)]'
              )
        )}
        style={{ aspectRatio: isVideo ? '9 / 16' : '4 / 5' }}
      >
        <Stage key={`${index}:${info.url}`} info={info} isVideo={isVideo} onThumbFailed={handleThumbFailed} />

        {multiple && (
          <>
            <span
              aria-live="polite"
              className="absolute top-2 left-2 z-20 bg-black/45 text-white text-[11px] font-bold rounded-full px-2 py-0.5 pointer-events-none"
            >
              {index + 1} / {count}
            </span>
            <button type="button" aria-label="Předchozí médium" onClick={() => step(-1)} className={cn(NAV_BUTTON_CLASS, 'left-2')}>
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button type="button" aria-label="Další médium" onClick={() => step(1)} className={cn(NAV_BUTTON_CLASS, 'right-2')}>
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {multiple && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar mt-1.5 -mx-1.5 px-1.5 py-1.5">
          {urls.map((url, i) => (
            <Thumb
              key={`${i}:${url}`}
              info={parseMediaUrl(url)}
              number={i + 1}
              active={i === index}
              onSelect={() => setRawIndex(i)}
              onFailed={handleThumbFailed}
              buttonRef={(el) => { thumbRefs.current[i] = el; }}
            />
          ))}
        </div>
      )}

      <div className={cn('mt-3 grid gap-2', actions.length === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
        {actions.map((action) => (
          <LinkButton key={action.label} href={action.href} icon={action.icon} download={action.download}>
            {action.label}
          </LinkButton>
        ))}
      </div>

      {showSharingHint && (
        <p className="mt-3 text-xs text-secondary flex gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>Náhled se nenačetl. Zkontrolujte, že je soubor na Disku sdílený pro „Kdokoli s odkazem“.</span>
        </p>
      )}
    </div>
  );
}
