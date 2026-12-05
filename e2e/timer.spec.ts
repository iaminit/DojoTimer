import { expect, test, type Page } from '@playwright/test';

/** Secondi rimanenti letti dall'etichetta accessibile del timer. */
async function remainingSeconds(page: Page): Promise<number> {
  const label = await page.getByRole('timer').first().getAttribute('aria-label');
  const match = label?.match(/(\d+) minuti e (\d+) secondi/);
  if (!match) throw new Error(`Etichetta timer inattesa: ${label}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'la pagina non deve scorrere in orizzontale').toBeLessThanOrEqual(1);
}

async function expectInViewport(page: Page, name: string | RegExp) {
  const box = await page.getByRole('button', { name }).first().boundingBox();
  const viewport = page.viewportSize();
  expect(box, `pulsante "${name}" visibile`).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 1);
}

let pageErrors: string[];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/');
});

test.afterEach(() => {
  expect(pageErrors, 'nessun errore JavaScript in pagina').toEqual([]);
});

test('la Home mostra Judo e BJJ e sta nello schermo', async ({ page }) => {
  await expect(page.getByRole('button', { name: /^Avvia Randori Judo/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Avvia Sparring BJJ/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apri impostazioni JUDO' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apri impostazioni BJJ' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('avvio, pausa, ripresa e uscita dal timer', async ({ page }) => {
  await page.getByRole('button', { name: /^Avvia Randori Judo/ }).click();

  const timer = page.getByRole('timer').first();
  await expect(timer).toBeVisible();
  await expect.poll(() => remainingSeconds(page), { timeout: 5_000 }).toBeLessThan(180);
  await expectInViewport(page, 'Metti in pausa');
  await expectNoHorizontalOverflow(page);

  // Pausa: il tempo si ferma.
  await page.getByRole('button', { name: 'Metti in pausa' }).click();
  await expect(page.getByRole('button', { name: 'Riprendi timer' }).first()).toBeVisible();
  const pausedAt = await remainingSeconds(page);
  await page.waitForTimeout(1_500);
  expect(await remainingSeconds(page)).toBe(pausedAt);

  // Ripresa: il tempo riparte.
  await page.getByRole('button', { name: 'Riprendi timer' }).first().click();
  await expect.poll(() => remainingSeconds(page), { timeout: 5_000 }).toBeLessThan(pausedAt);

  // Uscita con conferma.
  await page.getByRole('button', { name: 'Torna alle impostazioni' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Uscire dalla sessione?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Torna alle impostazioni e ferma il timer' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^INIZIA$/i })).toBeVisible();
});

test('modifica dei round in Setup e avvio del programma', async ({ page }) => {
  await page.getByRole('button', { name: 'Apri impostazioni JUDO' }).click();
  await expect(page.getByRole('textbox', { name: 'Nome workout personalizzato' })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.getByRole('button', { name: 'Aumenta Round' }).click();
  await expectInViewport(page, /^INIZIA$/i);
  await page.getByRole('button', { name: /^INIZIA$/i }).click();

  await expect(page.getByRole('timer').first()).toBeVisible();
  await expect(page.getByText(/ROUND\s*1\s*\/\s*7/i).first()).toBeVisible();
});

test('la sessione in corso sopravvive al ricaricamento della pagina', async ({ page }) => {
  await page.getByRole('button', { name: /^Avvia Sparring BJJ/ }).click();
  await expect.poll(() => remainingSeconds(page), { timeout: 5_000 }).toBeLessThan(240);
  await page.reload();
  await expect(page.getByRole('timer').first()).toBeVisible();
  expect(await remainingSeconds(page)).toBeLessThan(240);
});
