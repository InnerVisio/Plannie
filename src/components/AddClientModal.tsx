import React, { useState } from 'react';
import { collection, addDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Users } from 'lucide-react';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { useToast } from '../contexts/ToastContext';
import { Modal, Button, Input, Avatar } from './ui';
import { BRAND_COLORS, getBrandColor } from '../lib/brand';
import { useTheme } from '../contexts/ThemeContext';
import { getClientThemeVars, isValidHex } from '../lib/theme';
import type { Client } from '../types';

const PRESETS = ['#7C3AED', '#2563EB', '#0891B2', '#059669', '#D97706', '#DC2626', '#DB2777', '#475569'];
const DEFAULT_THEME = '#7C3AED';
const PORTAL_GRADIENT =
  'radial-gradient(260px 120px at 10% -10%, color-mix(in srgb, var(--client-tint) 28%, transparent), transparent 70%), radial-gradient(200px 100px at 100% 0%, color-mix(in srgb, var(--client-tint) 16%, transparent), transparent 70%), var(--bg-app)';

interface AddClientModalProps {
  open: boolean;
  onClose: () => void;
  client?: Client;
  key?: React.Key;
}

export default function AddClientModal({ open, onClose, client }: AddClientModalProps) {
  const isEdit = !!client;
  const { resolved } = useTheme();
  const { toast } = useToast();
  const [name, setName] = useState(client?.name ?? '');
  const [driveLink, setDriveLink] = useState(client?.googleDriveLink ?? '');
  const [logoUrl, setLogoUrl] = useState(client?.logoUrl ?? '');
  const [brandColor, setBrandColor] = useState(client?.brandColor ?? 'slate');
  const [customTheme, setCustomTheme] = useState(!!client?.themeColor);
  const [themeHex, setThemeHex] = useState(client?.themeColor ?? DEFAULT_THEME);
  const hexValid = isValidHex(themeHex);
  const previewVars = hexValid ? getClientThemeVars(themeHex, resolved) : null;
  const [isSubmitting, setIsSubmitting] = useState(false);

  const reset = () => {
    setName('');
    setDriveLink('');
    setLogoUrl('');
    setBrandColor('slate');
    setCustomTheme(false);
    setThemeHex(DEFAULT_THEME);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || (customTheme && !hexValid)) return;

    setIsSubmitting(true);
    try {
      const fields = {
        name: name.trim(),
        googleDriveLink: driveLink.trim(),
        logoUrl: logoUrl.trim(),
        brandColor,
        themeColor: customTheme && hexValid ? themeHex.toUpperCase() : null,
      };
      if (client) {
        await updateDoc(doc(db, 'clients', client.id), fields);
        toast({ title: 'Klient uložen', variant: 'success' });
      } else {
        await addDoc(collection(db, 'clients'), {
          ...fields,
          shareableLinkId: crypto.randomUUID(),
          isActive: true,
          createdAt: Date.now(),
        });
        toast({ title: 'Klient přidán', variant: 'success' });
        reset();
      }
      onClose();
    } catch (error) {
      handleFirestoreError(error, client ? OperationType.UPDATE : OperationType.CREATE, client ? `clients/${client.id}` : 'clients');
      toast({ title: client ? 'Nepodařilo se uložit klienta.' : 'Nepodařilo se přidat klienta.', variant: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Upravit klienta' : 'Nový klient'}
      footer={
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={onClose}>Zrušit</Button>
          <Button variant="primary" loading={isSubmitting} disabled={!name.trim() || (customTheme && !hexValid)} onClick={handleSubmit}>
            {isEdit ? 'Uložit změny' : 'Přidat klienta'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" id="add-client-form">
        <div className="flex items-center gap-4">
          <Avatar src={logoUrl || undefined} name={name || 'Nový klient'} size="lg" />
          <div className="min-w-0">
            <p className="font-semibold text-primary truncate">{name || 'Náhled klienta'}</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="w-3 h-3 rounded-full shrink-0" style={{ background: getBrandColor(brandColor) }} />
              <span className="text-xs text-secondary">Barevný akcent</span>
            </div>
          </div>
        </div>

        <Input label="Název klienta" required value={name} onChange={(e) => setName(e.target.value)} placeholder="např. Acme s.r.o." />
        <Input label="Odkaz na Google Disk" type="url" value={driveLink} onChange={(e) => setDriveLink(e.target.value)} placeholder="https://drive.google.com/..." />
        <Input label="URL adresa loga" type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://example.com/logo.png" />

        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2">Barevný akcent</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(BRAND_COLORS).map(([id, hex]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBrandColor(id)}
                aria-label={id}
                className={`w-8 h-8 shrink-0 rounded-full transition-all border-2 ${
                  brandColor === id ? 'border-primary scale-110' : 'border-transparent hover:scale-105'
                }`}
                style={{ background: hex }}
              />
            ))}
          </div>
        </div>

        <div className="border-t border-subtle-border pt-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted mb-3">Barevné téma portálu</p>
          <label className="flex items-center gap-2.5 cursor-pointer w-fit">
            <input
              type="checkbox"
              checked={customTheme}
              onChange={(e) => setCustomTheme(e.target.checked)}
              className="w-4 h-4 rounded accent-[var(--accent)]"
            />
            <span className="text-sm font-medium text-primary">Vlastní barva</span>
          </label>

          {customTheme && (
            <div className="mt-4 space-y-4">
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Vybrat barvu"
                  value={hexValid ? themeHex.toLowerCase() : DEFAULT_THEME.toLowerCase()}
                  onChange={(e) => setThemeHex(e.target.value.toUpperCase())}
                  className="w-11 h-11 shrink-0 cursor-pointer rounded-full border border-subtle-border bg-transparent p-0 overflow-hidden [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-full [&::-moz-color-swatch]:border-0 [&::-moz-color-swatch]:rounded-full"
                />
                <Input
                  aria-label="Hex kód barvy"
                  value={themeHex}
                  onChange={(e) => setThemeHex(e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`)}
                  maxLength={7}
                  placeholder="#7C3AED"
                  error={hexValid ? undefined : 'Zadejte barvu ve formátu #RRGGBB.'}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setThemeHex(hex)}
                    aria-label={hex}
                    className={`w-8 h-8 shrink-0 rounded-full transition-all border-2 ${
                      themeHex.toUpperCase() === hex ? 'border-primary scale-110' : 'border-transparent hover:scale-105'
                    }`}
                    style={{ background: hex }}
                  />
                ))}
              </div>

              {previewVars && (
                <div
                  className="rounded-[var(--radius-field)] border border-subtle-border overflow-hidden"
                  style={{ ...previewVars, background: PORTAL_GRADIENT } as React.CSSProperties}
                >
                  <div className="p-4 flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 mr-auto min-w-0">
                      <span className="w-1 h-6 rounded-full shrink-0" style={{ background: 'var(--accent)' }} />
                      <span className="text-sm font-bold text-primary truncate">{name || 'Náhled portálu'}</span>
                    </div>
                    <span
                      className="text-xs font-semibold px-3 py-1.5 rounded-full"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      Kalendář
                    </span>
                    <span
                      className="text-sm font-semibold px-4 py-2 rounded-[var(--radius-field)]"
                      style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      Schválit příspěvek
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
          <p className="text-xs text-secondary mt-3">
            Barva se použije na klientském portálu pro tlačítka, zvýraznění a jemný přechod v pozadí.
          </p>
        </div>
      </form>
    </Modal>
  );
}
