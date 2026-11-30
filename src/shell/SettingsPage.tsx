import { useRef } from 'react';
import { fill, useLang, useStrings, type Lang } from '../i18n';
import { downloadBlob } from '../lib/files';
import { exportBackup, importBackup, isBackupFile, removeUnusedAssets } from '../storage/db';
import { Button, Field, Select, toast } from '../ui';
import { strings } from './strings';

export default function SettingsPage() {
  const t = useStrings(strings);
  const { lang, setLang } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);

  const backup = async () => {
    const data = await exportBackup();
    if (data.projects.length === 0) return toast(t.backupEmpty);
    const day = new Date().toISOString().slice(0, 10);
    downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), `hongbo-backup-${day}.json`);
    toast(t.backupDone, 'success');
  };

  const restore = async (file: File) => {
    try {
      const data: unknown = JSON.parse(await file.text());
      if (!isBackupFile(data)) throw new Error('not a backup');
      const n = await importBackup(data);
      toast(fill(t.restoreDone, { n }), 'success');
    } catch {
      toast(t.restoreFailed, 'error');
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t.settingsTitle}</h1>
      </header>

      <section className="card stack settings-card">
        <Field label={t.language}>
          <Select<Lang>
            value={lang}
            onChange={setLang}
            options={[
              { value: 'ko', label: '한국어' },
              { value: 'en', label: 'English' },
            ]}
          />
        </Field>
      </section>

      <section className="card stack settings-card">
        <h2>{t.backupTitle}</h2>
        <p className="muted">{t.backupLead}</p>
        <div className="row-center">
          <Button variant="primary" onClick={() => void backup()}>
            {t.backupExport}
          </Button>
          <Button onClick={() => fileRef.current?.click()}>{t.backupImport}</Button>
          <Button onClick={async () => toast(fill(t.cleanupDone, { n: await removeUnusedAssets() }))}>{t.cleanup}</Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void restore(file);
            }}
          />
        </div>
      </section>

      <section className="card stack settings-card">
        <h2>{t.aboutTitle}</h2>
        <p className="muted">{t.aboutBody}</p>
      </section>
    </div>
  );
}
