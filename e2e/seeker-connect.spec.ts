import { test, expect, type BrowserContext } from '@playwright/test';
import { Keypair } from '@solana/web3.js';
import { DEVNET_GENESIS } from '../lib/devnet-airdrop';

const android = 'Mozilla/5.0 (Linux; Android 16; Seeker) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';

async function mockWallets(context: BrowserContext, reject = false) {
  const publicKey = Keypair.generate().publicKey;
  await context.addInitScript(({ address, bytes, reject }) => {
    const state = { seekerConnects: 0, otherConnects: 0 };
    Object.assign(window, { seekerTestState: state });
    function mock(name: string, seeker: boolean) {
      const account = { address, publicKey: new Uint8Array(bytes), chains: ['solana:devnet'], features: ['solana:signTransaction'] };
      let connected = false;
      const listeners = new Set<(value: unknown) => void>();
      return { version: '1.0.0', name, icon: 'data:image/svg+xml;base64,PHN2Zy8+', chains: ['solana:devnet'],
        get accounts() { return connected ? [account] : []; }, features: {
          'standard:connect': { version: '1.0.0', connect: async () => {
            if (seeker) state.seekerConnects++; else state.otherConnects++;
            if (seeker && reject) throw Error('association-failed');
            connected = true; listeners.forEach(fn => fn({ accounts: [account] })); return { accounts: [account] };
          } },
          'standard:disconnect': { version: '1.0.0', disconnect: async () => { connected = false; listeners.forEach(fn => fn({ accounts: [] })); } },
          'standard:events': { version: '1.0.0', on: (_: string, fn: (value: unknown) => void) => { listeners.add(fn); return () => listeners.delete(fn); } },
          'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: async () => { throw Error('This test must never sign'); } },
        } };
    }
    window.addEventListener('wallet-standard:app-ready', event => {
      const api = (event as CustomEvent<{ register(...wallets: unknown[]): void }>).detail;
      api.register(mock('Seeker Connect', true), mock('NFTLab Other Wallet', false));
    }, { once: true });
  }, { address: publicKey.toBase58(), bytes: [...publicKey.toBytes()], reject });
  await context.route(/^https:\/\/api\.devnet\.solana\.com\/?$/, async route => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': '*' } });
      return;
    }
    const req = route.request().postDataJSON();
    const result = req.method === 'getGenesisHash' ? DEVNET_GENESIS : { context: { slot: 100 }, value: 2_000_000_000 };
    await route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ jsonrpc: '2.0', id: req.id, result }) });
  });
}

test.describe('Android Seeker connection', () => {
  test.use({ userAgent: android });
  test.skip(process.env.NEXT_PUBLIC_SEEKER_CONNECT_ENABLED !== 'true', 'Build with the opt-in enabled to exercise Seeker controls.');

  test('real SDK registers Devnet once without opening a relay and preserves the original MWA option', async ({ page, context }) => {
    let relayOpened = false;
    await context.routeWebSocket('wss://relay.solanamobile.com/**', () => { relayOpened = true; });
    await context.addInitScript(() => {
      Object.assign(window, { seekerRegistrations: [] });
      window.addEventListener('wallet-standard:register-wallet', event => {
        (event as CustomEvent<(api: unknown) => void>).detail({ register: (...wallets: { name: string; chains: string[] }[]) => {
          (window as unknown as { seekerRegistrations: unknown[] }).seekerRegistrations.push(...wallets.map(wallet => ({ name: wallet.name, chains: wallet.chains })));
        } });
      });
    });
    await page.goto('/?lang=en');
    await page.getByRole('button', { name: 'Try on Devnet ↗', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Connect with Seeker', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => (window as unknown as { seekerRegistrations: unknown[] }).seekerRegistrations)).toEqual([{ name: 'Seeker Connect', chains: ['solana:devnet'] }]);
    await page.getByRole('button', { name: 'Other wallets', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Seeker Connect', exact: false })).toHaveCount(1);
    await page.getByRole('button', { name: 'More options', exact: false }).click();
    await expect(page.getByRole('button', { name: 'Mobile Wallet Adapter', exact: false })).toBeVisible();
    expect(relayOpened).toBe(false);
  });

  for (const locale of ['ja', 'en'] as const) {
    test(`${locale}: one user click connects through WalletProvider; reload does not auto-connect`, async ({ page, context }) => {
      await mockWallets(context);
      await page.goto(`/?lang=${locale}`);
      await page.getByRole('button', { name: locale === 'en' ? 'Try on Devnet ↗' : 'Devnetで体験 ↗', exact: true }).click();
      const button = page.getByRole('button', { name: locale === 'en' ? 'Connect with Seeker' : 'Seekerで接続', exact: true });
      await expect(button).toBeEnabled();
      expect(await page.evaluate(() => (window as unknown as { seekerTestState: { seekerConnects: number } }).seekerTestState.seekerConnects)).toBe(0);
      await button.click();
      await expect(page.getByRole('button', { name: /Seeker Connect ·/ })).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { seekerTestState: { seekerConnects: number } }).seekerTestState.seekerConnects)).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.reload();
      await page.getByRole('button', { name: locale === 'en' ? 'Try on Devnet ↗' : 'Devnetで体験 ↗', exact: true }).click();
      await expect(button).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { seekerTestState: { seekerConnects: number } }).seekerTestState.seekerConnects)).toBe(0);
    });
  }

  test('failed association does not retry and the other-wallet route still connects', async ({ page, context }) => {
    await mockWallets(context, true);
    await page.goto('/?lang=en');
    await page.getByRole('button', { name: 'Try on Devnet ↗', exact: true }).click();
    await page.getByRole('button', { name: 'Connect with Seeker', exact: true }).click();
    await expect(page.getByText(/Seeker connection did not complete/)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { seekerTestState: { seekerConnects: number } }).seekerTestState.seekerConnects)).toBe(1);
    await page.getByRole('button', { name: 'Other wallets', exact: true }).click();
    await page.getByRole('button', { name: 'NFTLab Other Wallet', exact: false }).click();
    await page.getByRole('button', { name: 'Connect NFTLab Other Wallet', exact: false }).click();
    await expect(page.getByRole('button', { name: /NFTLab Other Wallet ·/ })).toBeVisible();
  });
});

for (const [device, userAgent] of [
  ['desktop', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/142.0.0.0 Safari/537.36'],
  ['iOS', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'],
] as const) {
  test.describe(`${device} discovery`, () => {
    test.use({ userAgent });
    test('keeps the ordinary button and never registers the SDK wallet', async ({ page }) => {
      await page.goto('/?lang=en');
      await page.getByRole('button', { name: 'Try on Devnet ↗', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Connect with Seeker', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Select wallet', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Seeker Connect', exact: false })).toHaveCount(0);
    });
  });
}
