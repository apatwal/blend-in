import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/figtree/index.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';

// Shop signs are painted onto textures once, so their typeface has to be there first.
const font = document.fonts.load('56px "Bagel Fat One"').catch(() => undefined);
void Promise.race([font, new Promise((r) => setTimeout(r, 2500))]).then(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
