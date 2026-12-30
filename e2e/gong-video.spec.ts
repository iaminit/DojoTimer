import { expect, test, type Page } from '@playwright/test';

/** Registra, a ogni fotogramma, se una clip visibile non ha ancora un'immagine da mostrare. */
async function watchGongVideos(page: Page) {
  await page.addInitScript(() => {
    const log = { shown: 0, shownEmpty: 0 };
    (window as unknown as { gongLog: typeof log }).gongLog = log;
    const check = () => {
      for (const video of document.querySelectorAll<HTMLVideoElement>(
        '[data-testid="gong-video-backdrop"] video',
      )) {
        if (video.parentElement?.style.opacity !== '1') continue;
        log.shown += 1;
        if (video.readyState < 2) log.shownEmpty += 1;
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

const readLog = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { gongLog: { shown: number; shownEmpty: number } }).gongLog,
  );

test('se il video del gong non arriva in tempo, l’animazione viene saltata', async ({ page }) => {
  await page.route('**/*.mp4', () => {
    // Rete bloccata: la richiesta non riceve mai risposta.
  });
  await watchGongVideos(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Avvia Randori Judo/ }).click();
  await expect(page.getByRole('timer').first()).toBeVisible();
  await page.waitForTimeout(2_000);
  expect((await readLog(page)).shown).toBe(0);
});

test('l’animazione del gong non appare mai senza immagine', async ({ page }) => {
  await watchGongVideos(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Avvia Randori Judo/ }).click();
  await expect(page.getByRole('timer').first()).toBeVisible();

  // Con i video ormai caricati, riavvia la sessione (il gong risuona): stavolta l'animazione deve vedersi.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[data-testid="gong-video-backdrop"] video')].every(
      (video) => (video as HTMLVideoElement).readyState === 4,
    ),
  );
  await page.waitForTimeout(2_500);
  const shownBefore = (await readLog(page)).shown;
  await page.getByRole('button', { name: /round/i }).last().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /intera sessione/i }).click();
  await dialog.getByRole('button', { name: /conferm/i }).click();
  await expect.poll(async () => (await readLog(page)).shown).toBeGreaterThan(shownBefore);
  await page.waitForTimeout(1_000);
  expect((await readLog(page)).shownEmpty).toBe(0);
});
