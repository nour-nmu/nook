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
  await page.mouse.move(720, 2);
  await expect(page.locator('.notch.open')).toBeVisible();
  if (tab) await page.locator('.notch nav').getByRole('button', { name: tab, exact: true }).click();
};

test('a look changes scene, material, weather and cat, leaves the cursor alone, and survives a reload', async ({ page }) => {
  await go(page, 'Looks');
  await page.locator('.look').filter({ hasText: 'Crimson wood' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-material', 'midnight');
  expect(await saved(page)).toMatchObject({ scene: 'crimson-wood', effect: 'calm', cursor: null, cat: { breed: 'black' } });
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

test('the music bar makes room for a window under it and never takes its clicks', async ({ page }) => {
  const notch = page.locator('.notch');
  await expect(notch).toHaveClass(/live/);
  await page.getByRole('button', { name: 'Maximise' }).click();
  await expect(notch).toHaveClass(/slim/);
  await expect.poll(async () => (await notch.boundingBox())!.height).toBeLessThan(5);
  await expect(notch).not.toHaveAttribute('data-hit');
  // Passing over the edge does nothing, resting on it opens the notch.
  await page.mouse.move(720, 2);
  await page.mouse.move(720, 60);
  await page.waitForTimeout(600);
  await expect(page.locator('.notch.open')).toHaveCount(0);
  await openNotch(page);
  await page.mouse.move(720, 700);
  await expect(notch).toHaveClass(/slim/);
  await page.getByRole('button', { name: 'Maximise' }).click();
  await expect(notch).toHaveClass(/live/);
});

test('the notch can hide from windows, stay, or wait for a click', async ({ page }) => {
  await go(page, 'Settings');
  const set = (group: string, name: string) => main(page).getByRole('group', { name: group }).getByRole('button', { name }).click();
  await set('When a window is under it', 'Stay');
  await page.getByRole('button', { name: 'Maximise' }).click();
  await expect(page.locator('.notch')).toHaveClass(/live/);
  await set('When a window is under it', 'Hide');
  await expect(page.locator('.notch')).toHaveClass(/gone/);
  await page.getByRole('button', { name: 'Maximise' }).click();
  await set('Opens when I', 'Click it');
  await page.mouse.move(720, 2);
  await page.waitForTimeout(600);
  await expect(page.locator('.notch.open')).toHaveCount(0);
  await page.mouse.click(720, 4);
  await expect(page.locator('.notch.open')).toBeVisible();
});

const picture = (page: Page) => page.evaluate(() => {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const g = c.getContext('2d')!;
  g.fillStyle = '#103040'; g.fillRect(0, 0, 640, 360);
  g.fillStyle = '#ff2040'; g.fillRect(200, 100, 200, 160);
  return c.toDataURL('image/png').split(',')[1];
}).then((data) => Buffer.from(data, 'base64'));

test('my own picture becomes the wallpaper, colours the theme and can be deleted', async ({ page }) => {
  await go(page, 'Looks');
  await page.getByLabel(/^Use my own ?Picture/).setInputFiles({ name: 'beach.png', mimeType: 'image/png', buffer: await picture(page) });
  await expect(page.locator('.wallpaper .scene.ready img')).toBeVisible();
  const s = await saved(page);
  expect(s).toMatchObject({ look: null, own: [{ name: 'beach', kind: 'image' }], scene: s.own[0].id });
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))).toMatch(/^#[d-f]/);
  await page.getByRole('button', { name: 'Delete beach' }).click();
  expect(await saved(page)).toMatchObject({ own: [], scene: 'lantern-lake' });
  await expect(page.locator('.wallpaper .scene.ready canvas')).toBeVisible();
});

test('a file that is not a picture is refused with a reason', async ({ page }) => {
  await go(page, 'Looks');
  await page.getByLabel(/^Use my own ?Picture/).setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await expect(page.getByRole('alert')).toContainText('JPG, PNG');
  expect((await saved(page)).own).toEqual([]);
});

test('the cursor is mine until I pick a shape or a file, and comes back', async ({ page }) => {
  await go(page, 'Looks');
  expect((await saved(page)).cursor).toBeNull();
  await page.getByRole('button', { name: 'Paw cursor' }).click();
  await expect(page.getByRole('button', { name: 'Paw cursor' })).toHaveAttribute('aria-pressed', 'true');
  expect((await saved(page)).cursor).toMatchObject({ shape: 'paw', size: 32, file: expect.stringMatching(/\.png$/) });
  await page.getByRole('button', { name: 'Huge' }).click();
  await page.getByLabel('Use my own file').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: await picture(page) });
  await page.getByRole('button', { name: 'The middle' }).click();
  expect((await saved(page)).cursor).toMatchObject({ size: 72, hotX: 0.5, hotY: 0.5 });
  await page.getByRole('button', { name: 'My Windows cursor' }).click();
  expect((await saved(page)).cursor).toBeNull();
});

test('style settings reach the desktop', async ({ page }) => {
  await go(page, 'Looks');
  await page.getByRole('slider', { name: 'Widget corners' }).fill('4');
  await page.getByRole('slider', { name: 'Darken the wallpaper' }).fill('40');
  await page.getByRole('switch', { name: 'Lock my widgets' }).check();
  await expect(page.locator('[data-widget=clock]')).toHaveCSS('border-radius', '4px');
  await expect(page.locator('.wallpaper .dim')).toHaveCSS('opacity', '0.4');
  await expect(page.locator('.widget .remove')).toHaveCount(0);
  await go(page, 'Settings');
  await main(page).getByRole('group', { name: 'Clock' }).getByRole('button', { name: '12 hours' }).click();
  expect(await saved(page)).toMatchObject({ style: { radius: 4, dim: 0.4, locked: true, hour12: true } });
});

test('every widget can be placed, and a widget changes size where it stands', async ({ page }) => {
  await go(page, 'Widgets');
  for (const button of await page.locator('.cover-all[aria-pressed=false]').all().then((l) => Promise.all(l.map((b) => b.getAttribute('aria-label'))))) {
    await page.getByRole('button', { name: button!, exact: true }).and(page.locator('.cover-all')).click();
  }
  await expect(page.locator('[data-widget]')).toHaveCount(20);
  await closeApp(page);
  const clock = page.locator('[data-widget=moon]');
  const before = (await clock.boundingBox())!;
  await clock.hover({ position: { x: 20, y: 12 } });
  await clock.getByRole('button', { name: 'Change the size of Moon' }).click();
  await expect.poll(async () => Math.round(((await clock.boundingBox())!.width / before.width) * 100)).toBe(125);
});

test('the sticky note keeps what is written on it', async ({ page }) => {
  await go(page, 'Widgets');
  await page.getByRole('button', { name: 'Sticky note', exact: true }).click();
  await closeApp(page);
  await page.locator('[data-widget=note] textarea').fill('call mum');
  await expect.poll(async () => (await saved(page)).note).toBe('call mum');
});

test('starting with Windows is the first switch in Settings', async ({ page }) => {
  await go(page, 'Settings');
  const first = main(page).getByRole('switch').first();
  await expect(first).toHaveAccessibleName(/Start Nook with Windows/);
  await first.check();
  expect((await saved(page)).parts.autostart).toBe(true);
});

test('a new version is announced, can wait, and installs on a click', async ({ page }) => {
  await page.goto('/?update');
  const popup = page.getByRole('dialog', { name: 'New version' });
  await expect(popup).toContainText('Nook 9.9.9 is here');
  await expect(popup.getByRole('listitem')).toHaveText(['A surprise for your cat', 'Fewer bugs']);
  await popup.getByRole('button', { name: 'Later' }).click();
  await expect(popup).toHaveCount(0);
  expect((await saved(page)).later.version).toBe('9.9.9');
  await page.reload();
  await expect(main(page).locator('.banner')).toContainText('Nook 9.9.9 is here');
  await expect(popup).toHaveCount(0);
  await main(page).locator('.banner').getByRole('button', { name: 'Update' }).click();
  await expect(popup).toContainText('Downloading');
  await expect(popup).toContainText('Nook comes back by itself');
  await expect(popup.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('looking for updates by hand says when there is none', async ({ page }) => {
  await go(page, 'Settings');
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(main(page).getByText('Looking…')).toBeVisible();
  await expect(main(page).getByText('This is the newest version')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'New version' })).toHaveCount(0);
});

test('the window stays where it is when a file dialog closes', async ({ page }) => {
  for (const tab of ['Looks', 'Widgets']) {
    await go(page, tab);
    for (const input of await main(page).locator('input[type=file]').all()) {
      const dialog = page.waitForEvent('filechooser');
      await input.evaluate((e) => { e.parentElement!.scrollIntoView({ block: 'center' }); e.parentElement!.click(); });
      await dialog;
      // What the browser does after Cancel.
      await input.evaluate((e: HTMLElement) => { e.blur(); e.focus(); });
      expect(await main(page).evaluate((e) => e.scrollTop)).toBe(0);
      await expect(main(page).locator('.tabs')).toBeInViewport();
      await expect(input.locator('..')).toBeInViewport();
    }
  }
});

test('my own Windows wallpaper stays, and the widgets take its colours', async ({ page }) => {
  const css = (name: string) => page.evaluate((n) => document.documentElement.style.getPropertyValue(n), name);
  await go(page, 'Looks');
  const [accent, glass] = [await css('--accent'), await css('--blurred')];
  const mine = page.getByRole('button', { name: /^None/ });
  await mine.click();
  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.wallpaper')).toHaveCount(0);
  await expect(page.locator('.widget').first()).toBeVisible();
  await expect.poll(() => css('--accent')).not.toBe(accent);
  await expect.poll(() => css('--blurred')).not.toBe(glass);
  await page.locator('.look').nth(5).click();
  expect((await saved(page)).parts.wallpaper).toBe(false);
  await main(page).getByRole('button', { name: 'Teal Wood', exact: true }).click();
  await expect(page.locator('.wallpaper .scene.ready')).toBeVisible();
  expect(await saved(page)).toMatchObject({ scene: 'teal-wood', parts: { wallpaper: true } });
});

test('a new user can keep the Windows wallpaper at once', async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Keep my own wallpaper' }).click();
  await expect(main(page).locator('.tabs')).toBeVisible();
  expect(await saved(page)).toMatchObject({ onboarded: true, parts: { wallpaper: false, widgets: true } });
});

test('over another program’s live wallpaper the widgets become see-through', async ({ page }) => {
  await page.goto('/?live');
  await go(page, 'Settings');
  await page.getByRole('switch', { name: /^Nook’s wallpaper/ }).click();
  await expect(page.locator('.wallpaper')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--blurred'))).toMatch(/^linear-gradient/);
  await page.getByRole('switch', { name: /^Nook’s wallpaper/ }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--blurred'))).toMatch(/^url/);
});

test('the cat can be removed and brought back on its own page', async ({ page }) => {
  await go(page, 'Cat');
  const toggle = page.getByRole('switch', { name: /^Cat on my desktop/ });
  await expect(page.locator('.overlay canvas').first()).toBeVisible();
  await toggle.click();
  await expect(page.locator('.overlay canvas')).toHaveCount(0);
  await toggle.click();
  await expect(page.locator('.overlay canvas').first()).toBeVisible();
});

test('the notch switches the speaker and the microphone', async ({ page }) => {
  await closeApp(page);
  await openNotch(page, 'Volume');
  for (const [now, next] of [['Speaker: Speakers (Realtek Audio)', 'Headphones (Cat Ears 3)'], ['Microphone: Microphone Array (Realtek Audio)', 'Headset (Cat Ears 3)']] as const) {
    await page.getByRole('button', { name: now }).click();
    await page.getByRole('button', { name: next, exact: true }).click();
    await expect(page.getByRole('button', { name: `${now.split(':')[0]}: ${next}` })).toBeVisible();
  }
  await expect(page.getByRole('slider', { name: 'Everything volume' })).toBeVisible();
});

test('a Discord call shows its channel and can be muted, deafened and left', async ({ page }) => {
  await page.goto('/?call');
  await closeApp(page);
  await openNotch(page, 'Call');
  const tab = page.locator('.n-call');
  await expect(tab).toContainText('Late night / Cat club');
  for (const name of ['Mute', 'Unmute', 'Deafen', 'Undeafen']) await tab.getByRole('button', { name, exact: true }).click();
  await expect(tab.getByRole('button', { name: 'Deafen', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await tab.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByText('No call right now.')).toBeVisible();
});

test('somebody who calls takes over the notch, also above a window', async ({ page }) => {
  await page.goto('/?ring');
  await page.getByRole('button', { name: 'Maximise' }).click();
  const bell = page.getByRole('alertdialog', { name: 'Biscuit’s vet is calling' });
  await expect(bell).toBeVisible();
  await expect(bell).toContainText('WhatsApp call');
  await bell.getByRole('button', { name: 'Decline' }).click();
  await expect(bell).toHaveCount(0);
  await page.reload();
  await bell.getByRole('button', { name: 'Accept' }).click();
  await expect(bell).toHaveCount(0);
});

test('over a game there is only the notch, which opens by its shortcut and never blocks clicks', async ({ page }) => {
  await page.goto('/?game');
  await expect(page.locator('.cat')).toHaveCount(0);
  const notch = page.locator('.notch');
  await expect(notch).toHaveClass(/slim|live/);
  await expect(notch).not.toHaveAttribute('data-hit');
  await page.mouse.move(300, 400);
  await page.keyboard.press('Control+Alt+KeyN');
  await expect(page.locator('.notch.open')).toBeVisible();
  await page.waitForTimeout(700);
  await expect(page.locator('.notch.open')).toBeVisible();
  await page.keyboard.press('Control+Alt+KeyN');
  await expect(page.locator('.notch.open')).toHaveCount(0);
});

test('a chosen wallpaper is painted before the thumbnails that wait', async ({ page }) => {
  await page.evaluate(() => {
    const order: string[] = [];
    Object.assign(window, { order });
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, job: { key: string }) { order.push(job.key); send.call(this, job); } as typeof send;
  });
  await go(page, 'Looks');
  await main(page).getByRole('button', { name: 'Teal Wood', exact: true }).click();
  // Thumbnails are still sent after the wallpaper, so it did not wait for them.
  await expect.poll(() => page.evaluate(() => {
    const { order } = window as unknown as { order: string[] };
    const at = order.findIndex((key) => key.startsWith('teal-wood/') && !key.endsWith('/320x180'));
    return at >= 0 && order.slice(at + 1).some((key) => key.endsWith('/320x180'));
  })).toBe(true);
});
