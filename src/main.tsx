import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './assets/mingcute/Mingcute.css';
import './styles/app.css';
import './styles/app-frame.css';
import { useApp } from './app/store';
import { watchToday } from './app/boot';
import { App, useTheme } from './ui/App';
import { Welcome } from './ui/Welcome';
import { start } from './main-boot';

function Root() {
  const s = useApp();
  useTheme();
  return s.ready ? <App /> : s.started ? <Welcome /> : null;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
watchToday();
void start();
