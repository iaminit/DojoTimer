import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/plus-jakarta-sans/wght-italic.css';
import '@fontsource-variable/space-grotesk';
import './index.css';
import { App } from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { isNativeAndroidRuntime } from './services/nativeAndroid';
import { notifySwControllerChange, notifySwWaitingWorker } from './services/swUpdateGuard';
import { restoreOwnedTimerSession } from './services/timerSessionOwner';

const isCapacitorNative = isNativeAndroidRuntime();

// Disabilita pinch-zoom su Android WebView, PWA mobile (incl. iOS Safari) e trackpad desktop
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const preventGesture = (event: Event) => {
    event.preventDefault();
  };
  const preventMultiTouch = (event: TouchEvent) => {
    if (event.touches.length > 1) {
      event.preventDefault();
    }
  };
  const preventWheelPinch = (event: WheelEvent) => {
    if (event.ctrlKey) {
      event.preventDefault();
    }
  };

  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('gestureend', preventGesture, { passive: false });
  document.addEventListener('touchstart', preventMultiTouch, { passive: false });
  document.addEventListener('touchmove', preventMultiTouch, { passive: false });
  window.addEventListener('wheel', preventWheelPinch, { passive: false });
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  if (isCapacitorNative) {
    // Su APK Android gli asset sono già locali nel pacchetto: rimuove eventuali SW legacy
    // così un aggiornamento dell'APK non serve mai bundle obsoleti dalla cache WebView.
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
    if (typeof caches !== 'undefined') {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('workbox-'))
              .map((k) => caches.delete(k)),
          ),
        )
        .catch(() => {});
    }
  } else {
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) notifySwControllerChange();
      hadController = Boolean(navigator.serviceWorker.controller);
    });

    const watchRegistration = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && navigator.serviceWorker.controller) {
        notifySwWaitingWorker(reg.waiting);
      }
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            notifySwWaitingWorker(reg.waiting ?? installing);
          }
        });
      });
      void reg.update().catch(() => {});
    };

    const registerWebPwaSw = () => {
      if (!import.meta.env.PROD) {
        return;
      }
      const baseUrl = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
      navigator.serviceWorker
        .register(`${baseUrl}sw.js`, { scope: baseUrl })
        .then(watchRegistration)
        .catch(() => {});
    };

    if (document.readyState === 'complete') {
      registerWebPwaSw();
    } else {
      window.addEventListener('load', registerWebPwaSw, { once: true });
    }
  }
}

void restoreOwnedTimerSession().then((restoredSession) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppErrorBoundary>
        <App restoredSession={restoredSession} />
      </AppErrorBoundary>
    </StrictMode>,
  );
});
