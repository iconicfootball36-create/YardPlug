import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

registerSW({ immediate: true });

// Google's external recaptcha__en.js script throws a known harmless async
// TypeError ("Cannot read properties of null (reading 'style')") after failed
// or reset invisible challenges. Ignore only that specific third-party error
// so real application and Firebase errors remain fully visible.
window.addEventListener(
  'error',
  (event) => {
    const filename = event.filename || '';
    const stack = event.error instanceof Error ? event.error.stack || '' : '';
    const message = event.message || (event.error instanceof Error ? event.error.message : '');
    if (
      (filename.includes('www.gstatic.com/recaptcha') || stack.includes('www.gstatic.com/recaptcha')) &&
      message.includes("reading 'style'")
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(<App />);
