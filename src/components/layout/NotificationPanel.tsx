import React from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { cs } from 'date-fns/locale';
import { doc, getDoc } from 'firebase/firestore';
import { Bell, X } from 'lucide-react';
import { db } from '../../firebase';
import { useActivity } from '../../hooks/useActivity';
import { useAgencyData } from '../../hooks/useAgencyData';
import { useToast } from '../../contexts/ToastContext';
import { describeActivity } from '../../lib/activity';
import { Avatar, EmptyState, IconButton } from '../ui';
import type { Activity } from '../../types';

interface NotificationPanelProps {
  onNavigateAway: () => void;
  onViewAll?: () => void;
  showHeader?: boolean;
}

export default function NotificationPanel({ onNavigateAway, onViewAll, showHeader = true }: NotificationPanelProps) {
  const { activity, unreadCount, loading, markRead, markAllRead, deleteActivity, deleteRead } = useActivity();
  const { clientMap } = useAgencyData();
  const { toast } = useToast();
  const navigate = useNavigate();

  const readCount = activity.length - unreadCount;

  const handleRowClick = async (item: Activity) => {
    await markRead(item.id);
    // Check Firestore rather than the 6-month in-memory window, so older posts still open.
    let exists = false;
    try {
      exists = (await getDoc(doc(db, 'posts', item.postId))).exists();
    } catch {
      exists = false;
    }
    onNavigateAway();
    if (!exists) {
      toast({ title: 'Příspěvek už neexistuje', variant: 'error' });
      return;
    }
    navigate(`/kalendar/${item.clientId}?post=${item.postId}`);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteActivity(id);
    } catch {
      toast({ title: 'Nepodařilo se smazat oznámení.', variant: 'error' });
    }
  };

  const handleDeleteRead = async () => {
    try {
      await deleteRead();
    } catch {
      toast({ title: 'Nepodařilo se smazat oznámení.', variant: 'error' });
    }
  };

  const actionClass = 'text-xs font-semibold text-secondary hover:text-primary transition-colors';
  const headerActions = (
    <div className="flex items-center gap-3">
      {readCount > 0 && (
        <button onClick={handleDeleteRead} className={actionClass}>Smazat přečtená</button>
      )}
      {unreadCount > 0 && (
        <button onClick={() => markAllRead()} className={actionClass}>Označit vše jako přečtené</button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col max-h-[480px]">
      {showHeader ? (
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-subtle-border">
          <h3 className="font-bold text-primary text-sm">Oznámení</h3>
          {headerActions}
        </div>
      ) : unreadCount > 0 || readCount > 0 ? (
        <div className="shrink-0 flex items-center justify-end px-4 py-2.5 border-b border-subtle-border">
          {headerActions}
        </div>
      ) : null}

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {loading ? (
          <div className="p-4 text-sm text-muted">Načítání…</div>
        ) : activity.length === 0 ? (
          <div className="p-2">
            <EmptyState icon={Bell} title="Žádná oznámení" description="Aktivita klientů se zobrazí zde." />
          </div>
        ) : (
          activity.map((item) => {
            const unread = !item.readAt;
            const client = clientMap[item.clientId];
            const text = describeActivity(item);
            return (
              <div
                key={item.id}
                className={`flex items-start border-b border-subtle-border transition-colors hover:bg-hover ${unread ? 'bg-subtle' : ''}`}
              >
              <button
                onClick={() => handleRowClick(item)}
                className="min-w-0 flex-1 text-left flex items-start gap-3 pl-4 py-3"
              >
                <span className="relative shrink-0 mt-0.5">
                  <Avatar src={client?.logoUrl} name={client?.name ?? item.clientName} size="sm" />
                  {unread && (
                    <span
                      className="absolute -top-0.5 -left-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--bg-surface)]"
                      style={{ background: 'var(--status-revision-fg)' }}
                    />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-primary leading-snug">{text}</p>
                  {item.type === 'comment' && item.preview && (
                    <p className="text-xs text-secondary mt-0.5 line-clamp-2">{item.preview}</p>
                  )}
                </div>
                <span className="text-[11px] text-muted shrink-0 whitespace-nowrap mt-0.5">
                  {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true, locale: cs })}
                </span>
              </button>
              <IconButton
                icon={X}
                label="Smazat oznámení"
                variant="ghost"
                size="sm"
                className="shrink-0 mt-1.5 mr-1"
                onClick={() => handleDelete(item.id)}
              />
              </div>
            );
          })
        )}
      </div>

      {onViewAll && (
        <div className="shrink-0 border-t border-subtle-border p-2">
          <button
            onClick={onViewAll}
            className="w-full text-center text-sm font-semibold text-secondary hover:text-primary py-2 rounded-[var(--radius-field)] hover:bg-hover transition-colors"
          >
            Zobrazit vše
          </button>
        </div>
      )}
    </div>
  );
}
