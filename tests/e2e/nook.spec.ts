import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Keep this one' }).click();
});
test.afterEach(() => expect(errors).toEqual([]));

const main = (page: Page) => page.locator('.main');
const go = (page: Page, tab: string) => page.locator('.tabs').getByRole('button', { name: tab, exact: true }).click();
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('nook-state') ?? '{}'));
const closeApp = (page: Page) => page.getByRole('button', { name: 'Close', exact: true }).click();
const openNotch = async (page: Page, tab?: string) => {
  await page.mouse.move(720, 4);
  await expect(page.locator('.notch.open')).toBeVisible();
  if (tab) await page.locator('.notch nav').getByRole('button', { name: tab, exact: true }).click();
};

test('a look changes scene, material, weather, cursor and cat, and survives a reload', async ({ page }) => {
  await go(page, 'Looks');
  await page.locator('.look').filter({ hasText: 'Crimson wood' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-material', 'midnight');
  expect(await saved(page)).toMatchObject({ scene: 'crimson-wood', effect: 'calm', cursor: '#ff4f8b', cat: { breed: 'black' } });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-material', 'midnight');
});

test('the welcome screen waits until it is answered', async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText('Welcome. Pick a look.')).toBeVisible();
  await page.reload();
  await page.locator('.look').filter({ hasText: 'Northern sky' }).click();
  await expect(page.locator('.tabs')).toBeVisible();
  expect(await saved(page)).toMatchObject({ onboarded: true, scene: 'aurora' });
});

test('mixing your own leaves the preset', async ({ page }) => {
  await go(page, 'Looks');
  await page.getByRole('button', { name: 'Neon', exact: true }).click();
  await page.getByRole('button', { name: 'Snow', exact: true }).click();
  expect(await saved(page)).toMatchObject({ look: null, material: 'neon', effect: 'snow' });
});

for (const [width, height] of [[1280, 720], [1536, 864], [1920, 1080]]) {
  test(`first widgets leave the desktop icons free and never overlap at ${width}x${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height }, screen: { width, height } });
    await page.goto('/');
    await expect(page.locator('[data-widget]')).toHaveCount(6);
    const boxes = await page.locator('[data-widget]').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    expect(Math.min(...boxes.map((b) => b.left))).toBeGreaterThan(width / 2);
    expect(Math.max(...boxes.map((b) => b.bottom))).toBeLessThan(height - 48);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).toBe(false);
    }));
    await page.close();
  });
}

test('widgets are added, dragged and removed by holding', async ({ page }) => {
  await go(page, 'Widgets');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await closeApp(page);
  const w = page.locator('[data-widget=today]');
  const box = (await w.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 24);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 124, { steps: 5 });
  await page.mouse.up();
  const moved = (await w.boundingBox())!;
  expect(Math.round(moved.x - box.x)).toBe(100);
  expect(Math.round(moved.y - box.y)).toBe(100);
  await w.hover();
  await w.locator('.remove').click();
  await expect(w).toBeVisible();
  await w.locator('.remove').click({ delay: 850 });
  await expect(w).toHaveCount(0);
});

test('the notch opens, plays, shows lyrics and closes when the mouse leaves', async ({ page }) => {
  await closeApp(page);
  await openNotch(page);
  const notch = page.locator('.notch');
  await expect(notch).toContainText('Window Seat');
  await notch.getByRole('button', { name: 'Next' }).click();
  await expect(notch).toContainText('Slow Kettle');
  await notch.getByRole('button', { name: 'Pause' }).click();
  await expect(notch.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(notch.locator('.n-lyric')).toBeVisible();
  await page.mouse.move(720, 700);
  await expect(page.locator('.notch.open')).toHaveCount(0);
});

test('tasks are shared by the notch and the app', async ({ page }) => {
  await openNotch(page, 'Tasks');
  await page.locator('.notch').getByLabel('Add something, like gym at 6').fill('buy oat milk');
  await page.keyboard.press('Enter');
  const row = main(page).locator('li', { hasText: 'buy oat milk' });
  await expect(row).toBeVisible();
  await row.getByRole('checkbox').check();
  await expect(page.locator('.notch li.done')).toHaveText(/buy oat milk/);
});

test('volume and shortcuts tabs work', async ({ page }) => {
  await openNotch(page, 'Volume');
  const slider = page.getByRole('slider', { name: 'Everything volume' });
  await slider.fill('30');
  await expect(slider).toHaveValue('30');
  await page.locator('.notch nav').getByRole('button', { name: 'Shortcuts' }).click();
  const before = (await saved(page)).look;
  await page.getByRole('button', { name: 'New look' }).click();
  expect((await saved(page)).look).not.toBe(before);
});

test('the focus timer counts down and the cat announces the end', async ({ page }) => {
  await page.clock.install();
  await page.reload();
  await go(page, 'Focus');
  await main(page).getByRole('button', { name: '15 min' }).click();
  await main(page).getByRole('button', { name: 'Start' }).click();
  await page.clock.fastForward(61_000);
  await expect(main(page).getByRole('img', { name: /^13:5\d$/ })).toBeVisible();
  await page.clock.fastForward(15 * 60_000);
  await page.clock.runFor(1500);
  await expect(page.locator('.notch')).toContainText('Time’s up');
});

test('notes and boards are kept', async ({ page }) => {
  await go(page, 'Space');
  await page.getByRole('button', { name: 'New page' }).first().click();
  await page.getByLabel('Page title').fill('Window garden');
  await page.getByLabel('Page text').fill('Basil, mint, thyme.');
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  const area = (await page.getByLabel('Drawing area').boundingBox())!;
  await page.mouse.move(area.x + 100, area.y + 120);
  await page.mouse.down();
  await page.mouse.move(area.x + 300, area.y + 220, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.list')).toContainText('1 thing');
  await page.waitForTimeout(600);
  await page.reload();
  await go(page, 'Space');
  await expect(page.getByLabel('Page title')).toHaveValue('Window garden');
  await page.getByRole('button', { name: 'Delete page' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Page title')).toHaveValue('Window garden');
  await page.getByRole('button', { name: 'Delete page' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('This is your space')).toBeVisible();
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect(page.locator('.list')).toContainText('1 thing');
  await page.getByRole('button', { name: 'Eraser' }).click();
  await page.mouse.move(area.x + 200, area.y + 170);
  await page.mouse.click(area.x + 200, area.y + 170);
  await expect(page.locator('.list')).toContainText('Empty');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.list')).toContainText('1 thing');
});

test('a picture on the board loses its background', async ({ page }) => {
  await go(page, 'Space');
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 200, height: 200 });
    const x = c.getContext('2d')!;
    x.fillStyle = '#eee'; x.fillRect(0, 0, 200, 200); x.fillStyle = '#c33'; x.fillRect(60, 60, 80, 80);
    return c.toDataURL().split(',')[1];
  });
  await page.locator('.board input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.locator('.list')).toContainText('1 thing');
  const area = (await page.getByLabel('Drawing area').boundingBox())!;
  await page.mouse.click(area.x + 150, area.y + 160);
  await page.getByRole('button', { name: 'Remove background' }).click();
  await expect(page.getByRole('status')).toHaveText('Background removed');
  await page.waitForTimeout(600);
  const alpha = await page.evaluate(async () => {
    const img = new Image();
    img.src = JSON.parse(localStorage.getItem('nook-board')!)[0].items[0].src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const x = c.getContext('2d')!;
    x.drawImage(img, 0, 0);
    return [x.getImageData(4, 4, 1, 1).data[3], x.getImageData(100, 100, 1, 1).data[3]];
  });
  expect(alpha).toEqual([0, 255]);
});

test('week plans, reminders, downloads and clean up', async ({ page }) => {
  await go(page, 'Space');
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await page.locator('.days .today').getByLabel('Plan').fill('Cinema');
  await page.keyboard.press('Enter');
  await expect(page.locator('.days .today figure')).toContainText('Cinema');
  await go(page, 'Tools');
  await page.getByLabel('Video link').fill('not a link');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('full link');
  await page.getByLabel('Video link').fill('https://example.com/clip');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(main(page)).toContainText('Saved to Downloads');
  await page.getByLabel('Remind me to').fill('stretch');
  await page.keyboard.press('Enter');
  await expect(main(page).locator('li', { hasText: 'stretch' })).toBeVisible();
  await go(page, 'Boost');
  await page.getByRole('button', { name: /^Free/ }).click();
  await expect(page.getByRole('status')).toContainText('freed');
});

test('search finds by keyboard and the quick panel asks before shutting down', async ({ page }) => {
  await page.keyboard.press('Alt+Space');
  await page.getByLabel('Search', { exact: true }).fill('rainy');
  await expect(page.locator('.search li')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.search')).toHaveCount(0);
  await openNotch(page, 'Quick settings');
  await page.getByRole('button', { name: 'Power' }).click();
  await page.getByRole('button', { name: 'Shut down' }).click();
  await expect(page.getByRole('button', { name: 'Shut down now?' })).toBeVisible();
});

test('the dock is optional, and nothing is out of reach without it', async ({ page }) => {
  await closeApp(page);
  await expect(page.locator('.dock')).toHaveCount(0);
  await openNotch(page, 'Open Nook');
  await go(page, 'Settings');
  const taskbar = main(page).getByRole('switch', { name: 'Hide the Windows taskbar' });
  await expect(taskbar).toHaveCount(0);
  await main(page).getByRole('switch', { name: 'Nook’s dock' }).check();
  await expect(page.locator('.dock')).toBeVisible();
  await expect(taskbar).not.toBeChecked();
  await main(page).getByRole('switch', { name: 'Nook’s dock' }).uncheck();
  await expect(page.locator('.dock')).toHaveCount(0);
});

test('every part has its own switch', async ({ page }) => {
  await go(page, 'Settings');
  for (const [label, sel] of [['Notch at the top of the screen', '.notch'], ['Cat on my desktop', '.cat'], ['Widgets', '.desktop']] as const) {
    await expect(page.locator(sel)).toHaveCount(1);
    await main(page).getByRole('switch', { name: label, exact: true }).uncheck();
    await expect(page.locator(sel)).toHaveCount(0);
  }
});
