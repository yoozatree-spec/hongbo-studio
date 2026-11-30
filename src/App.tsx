import { FileText, Home, Images, PenTool, Settings } from 'lucide-react';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useLang, useStrings } from './i18n';
import { useRoute, type Route } from './router';
import HomePage from './shell/HomePage';
import NewDesignPage from './shell/NewDesignPage';
import SettingsPage from './shell/SettingsPage';
import { strings } from './shell/strings';
import './shell/shell.css';
import { Toaster } from './ui';

// 무거운 화면은 들어갈 때 불러온다. (캔버스 라이브러리, PDF 라이브러리)
const EditorPage = lazy(() => import('./editor/EditorPage'));
const ImageBatchPage = lazy(() => import('./imagebatch/ImageBatchPage'));
const PdfToolsPage = lazy(() => import('./pdftools/PdfToolsPage'));

function NavLink({ href, active, icon, children }: { href: string; active: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <a href={href} aria-current={active ? 'page' : undefined}>
      {icon}
      <span className="nav-label">{children}</span>
    </a>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'new':
      return <NewDesignPage />;
    case 'edit':
      return <EditorPage key={route.id} id={route.id} />;
    case 'images':
      return <ImageBatchPage />;
    case 'pdf':
      return <PdfToolsPage />;
    case 'settings':
      return <SettingsPage />;
  }
}

export default function App() {
  const t = useStrings(strings);
  const lang = useLang((s) => s.lang);
  const route = useRoute();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.appName;
  }, [lang, t.appName]);

  return (
    <div className="app">
      <header className="app-header">
        <a className="app-brand" href="#/">
          {t.appName}
        </a>
        <nav className="app-nav" aria-label={t.appName}>
          <NavLink href="#/" active={route.name === 'home'} icon={<Home size={16} />}>
            {t.navHome}
          </NavLink>
          <NavLink href="#/new" active={route.name === 'new' || route.name === 'edit'} icon={<PenTool size={16} />}>
            {t.navDesign}
          </NavLink>
          <NavLink href="#/images" active={route.name === 'images'} icon={<Images size={16} />}>
            {t.navImages}
          </NavLink>
          <NavLink href="#/pdf" active={route.name === 'pdf'} icon={<FileText size={16} />}>
            {t.navPdf}
          </NavLink>
          <NavLink href="#/settings" active={route.name === 'settings'} icon={<Settings size={16} />}>
            {t.navSettings}
          </NavLink>
        </nav>
      </header>
      <div className={`app-main ${route.name === 'edit' ? 'app-main-fixed' : ''}`}>
        <Suspense fallback={<div className="page muted">{t.loading}</div>}>
          <Screen route={route} />
        </Suspense>
      </div>
      <Toaster />
    </div>
  );
}
