import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/app.css';
// 화면 글꼴과 캔버스 글꼴을 처음부터 등록해 둔다. (실제 파일은 쓰일 때 내려온다)
import './editor/fonts';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
