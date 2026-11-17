import { createRoot } from 'react-dom/client';
import App from './App';
import { isDesktop } from './platform/bridge';
import './styles.css';

const root = document.documentElement;
if (isDesktop()) {
  root.classList.add('is-wails');
}
root.classList.add('dark');

const container = document.getElementById('root');
if (container) createRoot(container).render(<App />);
