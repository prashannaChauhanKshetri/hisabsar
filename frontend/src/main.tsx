// Mantine's CSS goes into the `mantine` cascade layer so our own CSS overrides it cleanly.
import '@mantine/core/styles.layer.css';
import './app/fonts';
import './app/i18n';
import './app/global.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { Providers } from './app/providers';

const root = document.getElementById('root');
if (!root) throw new Error('index.html is missing <div id="root">');

createRoot(root).render(
  <StrictMode>
    <Providers>
      <main>Hisabsar</main>
    </Providers>
  </StrictMode>,
);
