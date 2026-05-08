import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import App from './app/App';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <ThemeProvider attribute="class" defaultTheme="dark" storageKey="collocation-shooter-theme" enableSystem={false}>
    <App />
  </ThemeProvider>,
);
  