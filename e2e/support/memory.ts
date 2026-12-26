import { appendFileSync } from 'node:fs';
import type { CDPSession, Page } from '@playwright/test';

/**
 * Memory the page's JavaScript still holds after a garbage collection (Chromium only). Measured
 * this way, growth over a long match means something is kept that shouldn't be: a leak.
 */
export async function memoryMeter(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  return async (): Promise<number> => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    return Math.round((usedSize / 1024 / 1024) * 10) / 10;
  };
}

/** A line in the GitHub job summary, when there is one. */
export function summaryLine(line: string) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${line}\n`);
}
