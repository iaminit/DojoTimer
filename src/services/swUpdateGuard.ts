export interface WaitingServiceWorkerLike {
  postMessage: (message: unknown) => void;
}

export interface SwUpdateGuard {
  setTimerSessionActive: (active: boolean) => void;
  notifyWaitingWorker: (worker: WaitingServiceWorkerLike) => void;
  notifyControllerChange: () => void;
  isTimerSessionActive: () => boolean;
  hasPendingReload: () => boolean;
  hasWaitingWorker: () => boolean;
}

/**
 * Evita che un aggiornamento del Service Worker attivi o ricarichi la pagina mentre
 * è in corso un incontro: rinvia sia `SKIP_WAITING` sia il reload all'uscita dalla schermata TIMER.
 */
export function createSwUpdateGuard(onReload: () => void): SwUpdateGuard {
  let timerActive = false;
  let pendingReload = false;
  let reloaded = false;
  let waitingWorker: WaitingServiceWorkerLike | null = null;

  const triggerReloadOnce = () => {
    if (reloaded) return;
    reloaded = true;
    pendingReload = false;
    waitingWorker = null;
    onReload();
  };

  const activateWaitingWorker = () => {
    if (reloaded || !waitingWorker) return;
    const worker = waitingWorker;
    waitingWorker = null;
    try {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      // Ignore postMessage failures on detached worker
    }
  };

  return {
    setTimerSessionActive(active: boolean) {
      timerActive = active;
      if (!active) {
        if (pendingReload) {
          triggerReloadOnce();
          return;
        }
        if (waitingWorker) {
          activateWaitingWorker();
        }
      }
    },
    notifyWaitingWorker(worker: WaitingServiceWorkerLike) {
      if (reloaded) return;
      waitingWorker = worker;
      if (!timerActive) {
        activateWaitingWorker();
      }
    },
    notifyControllerChange() {
      if (reloaded) return;
      if (timerActive) {
        pendingReload = true;
        return;
      }
      triggerReloadOnce();
    },
    isTimerSessionActive: () => timerActive,
    hasPendingReload: () => pendingReload,
    hasWaitingWorker: () => waitingWorker !== null,
  };
}

const defaultGuard = createSwUpdateGuard(() => {
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
});

export function setTimerSessionActive(active: boolean): void {
  defaultGuard.setTimerSessionActive(active);
}

export function notifySwWaitingWorker(worker: WaitingServiceWorkerLike): void {
  defaultGuard.notifyWaitingWorker(worker);
}

export function notifySwControllerChange(): void {
  defaultGuard.notifyControllerChange();
}
