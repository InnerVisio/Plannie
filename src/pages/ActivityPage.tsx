import React, { useMemo, useState } from 'react';
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { formatDistanceToNow } from 'date-fns';
import { cs } from 'date-fns/locale';
import { Bell, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db } from '../firebase';
import type { Activity } from '../types';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { describeActivity } from '../lib/activity';
import { useAgencyData } from '../hooks/useAgencyData';
import { useActivity } from '../hooks/useActivity';
import { useToast } from '../contexts/ToastContext';
import { Card, CardHeader, CardBody, Select, Avatar, EmptyState, SkeletonRow, IconButton, Button } from '../components/ui';

export default function ActivityPage() {
  const { clientMap, clients } = useAgencyData();
  const { markRead, deleteActivity, deleteRead } = useActivity();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [clientFilter, setClientFilter] = useState('all');
  const [activity, setActivity] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);

  React.useEffect(() => {
    const q = query(collection(db, 'activity'), orderBy('createdAt', 'desc'), limit(200));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setActivity(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as Activity[]);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'activity');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const filtered = useMemo(
    () => (clientFilter === 'all' ? activity : activity.filter((a) => a.clientId === clientFilter)),
    [activity, clientFilter]
  );

  const handleRowClick = async (item: Activity) => {
    await markRead(item.id);
    let exists = false;
    try {
      exists = (await getDoc(doc(db, 'posts', item.postId))).exists();
    } catch {
      exists = false;
    }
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

  const hasRead = activity.some((a) => !!a.readAt);

  return (
    <Card>
      <CardHeader
        title="Aktivita"
        count={filtered.length}
        actions={
          <div className="flex items-center gap-2">
            {hasRead && <Button variant="ghost" size="sm" onClick={handleDeleteRead}>Smazat přečtená</Button>}
          <Select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className="w-auto min-w-[160px]">
            <option value="all">Všichni klienti</option>
            {[...clients].sort((a, b) => a.name.localeCompare(b.name, 'cs')).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          </div>
        }
      />
      <CardBody className="p-0">
        {loading ? (
          <div className="divide-y divide-subtle-border">
            <SkeletonRow /><SkeletonRow /><SkeletonRow />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={Bell} title="Žádná oznámení" description="Aktivita klientů se zobrazí zde." />
          </div>
        ) : (
          <div className="divide-y divide-subtle-border">
            {filtered.map((item) => {
              const unread = !item.readAt;
              const client = clientMap[item.clientId];
              const text = describeActivity(item);
              return (
                <div
                  key={item.id}
                  className={`flex items-start transition-colors hover:bg-hover ${unread ? 'bg-subtle' : ''}`}
                >
                <button
                  onClick={() => handleRowClick(item)}
                  className="min-w-0 flex-1 text-left flex items-start gap-3 pl-5 py-4"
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
                  className="shrink-0 mt-2.5 mr-2"
                  onClick={() => handleDelete(item.id)}
                />
                </div>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
