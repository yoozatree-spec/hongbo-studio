import { FileText, FolderOpen, Images, PenTool, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fill, useLang, useStrings } from '../i18n';
import { navigate } from '../router';
import { deleteProject, importProjectFile, isProjectFile, listProjects, type ProjectSummary } from '../storage/db';
import { Button, IconButton, toast } from '../ui';
import { strings } from './strings';

function ToolCard({ href, icon, title, desc }: { href: string; icon: ReactNode; title: string; desc: string }) {
  return (
    <a className="card card-link" href={href}>
      <span className="tool-icon">{icon}</span>
      <h3>{title}</h3>
      <p className="muted">{desc}</p>
    </a>
  );
}

export default function HomePage() {
  const t = useStrings(strings);
  const lang = useLang((s) => s.lang);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => listProjects().then(setProjects, () => setProjects([]));
  useEffect(() => {
    void refresh();
  }, []);

  const openFile = async (file: File) => {
    try {
      const data: unknown = JSON.parse(await file.text());
      if (!isProjectFile(data)) throw new Error('not a project file');
      const project = await importProjectFile(data);
      navigate(`/edit/${project.id}`);
    } catch {
      toast(t.openFileFailed, 'error');
    }
  };

  const remove = async (p: ProjectSummary) => {
    const name = p.name || t.untitled;
    if (!window.confirm(fill(t.deleteConfirm, { name }))) return;
    await deleteProject(p.id);
    toast(t.deleted);
    void refresh();
  };

  const dateFmt = new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t.homeTitle}</h1>
        <p className="muted">{t.homeLead}</p>
      </header>

      <div className="card-grid">
        <ToolCard href="#/new" icon={<PenTool size={22} />} title={t.toolDesign} desc={t.toolDesignDesc} />
        <ToolCard href="#/images" icon={<Images size={22} />} title={t.toolImages} desc={t.toolImagesDesc} />
        <ToolCard href="#/pdf" icon={<FileText size={22} />} title={t.toolPdf} desc={t.toolPdfDesc} />
      </div>

      <section className="stack">
        <div className="row-center home-recent-head">
          <h2>{t.recent}</h2>
          <Button icon={<FolderOpen size={16} />} onClick={() => fileRef.current?.click()}>
            {t.openFile}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void openFile(file);
            }}
          />
        </div>

        {projects === null ? (
          <p className="muted">{t.loading}</p>
        ) : projects.length === 0 ? (
          <div className="empty">{t.recentEmpty}</div>
        ) : (
          <div className="card-grid">
            {projects.map((p) => (
              <div key={p.id} className="card recent-card">
                <a className="recent-link" href={`#/edit/${p.id}`}>
                  <span className="recent-thumb">{p.thumb && <img src={p.thumb} alt="" />}</span>
                  <strong className="recent-name">{p.name || t.untitled}</strong>
                  <span className="muted recent-meta">
                    {p.width} × {p.height} · {fill(t.pagesCount, { n: p.pageCount })}
                  </span>
                  <span className="muted recent-meta">{dateFmt.format(p.updatedAt)}</span>
                </a>
                <IconButton label={fill(t.deleteDesign, { name: p.name || t.untitled })} className="btn-danger recent-delete" onClick={() => void remove(p)}>
                  <Trash2 size={16} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
