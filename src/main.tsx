import {Privacy,Rhythm} from './ui/DeskTools';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/faces.css';
import './styles/base.css';
import './styles/brand.css';
import './styles/shell.css';
import './styles/today.css';
import './styles/days.css';
import './styles/editor.css';
import './styles/board.css';
import './styles/lists.css';
import './styles/keeps.css';
import './styles/organize.css';
import './styles/share.css';
import './styles/paper.css';
import './styles/export.css';
import './styles/people.css';
import './styles/git.css';
import './styles/records.css';
import './styles/settings.css';
import './styles/about.css';
import './styles/welcome.css';
import './styles/edges.css';
import './styles/rest.css';
import './styles/scene.css';
import { useApp } from './app/store';
import { watchToday } from './app/boot';
import { App, useTheme } from './ui/App';
import { Welcome, Launch } from './ui/Welcome';
import { start } from './main-boot';
import { fitToWindow } from './ui/fit';
import { pageMotion } from './ui/motion';
import { keepPresses } from './ui/press';

function Root() {
  const s = useApp();
  useTheme();
  return s.ready ? <App /> : s.started ? <Welcome /> : <Launch />;
}

pageMotion();
keepPresses();
createRoot(document.getElementById('root')!).render(<StrictMode><Rhythm /><Privacy><Root /></Privacy></StrictMode>);
watchToday();
void start();
void fitToWindow();
