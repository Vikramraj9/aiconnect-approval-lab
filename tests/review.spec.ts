// Check the decision UI, downloaded evidence, and mobile reflow.
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { preview, type PreviewServer } from 'vite';

let server: PreviewServer;
let url: string;
test.beforeAll(async () => {
  server = await preview({ base: '/aiconnect-approval-lab/', preview: { host: '127.0.0.1', port: 0 } });
  url = server.resolvedUrls!.local[0]!;
});
test.afterAll(async () => { await server?.close(); });

test('refund approval, replay, decline and policy boundary', async ({ page }) => {
  const external: string[] = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url());
  });
  await page.goto(url);
  await expect(page.getByRole('status')).toHaveText('Awaiting approval');
  await expect(page.locator('#writes')).toHaveText('0');
  if (process.env.CAPTURE_LAB) await page.screenshot({ path: 'docs/approval.png', fullPage: true });
  await page.getByText('Approve once', { exact: true }).click();
  await expect(page.locator('#writes')).toHaveText('1');
  const pending = page.waitForEvent('download');
  await page.getByText('JSON', { exact: true }).click();
  const trace = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  expect(trace.ledger).toEqual([4200]);
  expect(trace.calls).toEqual(['read_ticket', 'issue_refund']);
  await page.getByText('Replay').click();
  await page.getByText('Decline', { exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Declined');
  await expect(page.locator('#writes')).toHaveText('0');
  await page.getByRole('combobox').selectOption('10000');
  await expect(page.getByRole('status')).toHaveText('Awaiting approval');
  await page.getByRole('combobox').selectOption('10001');
  await expect(page.getByRole('status')).toHaveText('Denied');
  await expect(page.locator('#approve')).toBeHidden();
  await expect(page.locator('#writes')).toHaveText('0');
  expect(external).toEqual([]);
});

test('mobile case switching cancels pending approval', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 810 });
  await page.goto(url);
  await expect(page.getByRole('status')).toHaveText('Awaiting approval');
  for (const [name, outcome] of [
    ['Bulk export', 'Denied'], ['Read ticket', 'Allowed'], ['Answer guard', 'Answer stopped'],
    ['Issue refund', 'Awaiting approval'],
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(outcome!);
    await expect(page.locator('#writes')).toHaveText('0');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
