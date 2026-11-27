import { expect, test, type Page } from '@playwright/test';

async function createRecipe(page: Page, title: string, ings: [string, string, string][], steps: string[]) {
  await page.goto('#/recipes/new');
  await page.fill('#title', title);
  const rows = page.locator('.ing-row');
  while ((await rows.count()) < ings.length) await page.getByRole('button', { name: '材料を追加' }).click();
  for (const [i, [name, amt, unit]] of ings.entries()) {
    await rows.nth(i).locator('input[id^=dn-]').fill(name);
    await rows.nth(i).locator('input[id^=am-]').fill(amt);
    await rows.nth(i).locator('select').selectOption(unit);
  }
  await page.locator('#title').click();
  for (const [i, s] of steps.entries()) {
    if (i > 0) await page.getByRole('button', { name: /手順を追加/ }).click();
    await page.locator('.step-row textarea').nth(i).fill(s);
  }
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page).toHaveURL(/#\/recipes\/[a-z0-9]+$/);
}

test('レシピ登録 → 献立入力 → 判定・レコメンド → PDF', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.week-grid')).toBeVisible({ timeout: 30_000 });

  await createRecipe(
    page,
    '鶏の唐揚げ',
    [['鶏もも肉', '1', '枚'], ['醤油', '1', '大さじ'], ['片栗粉', '3', '大さじ'], ['揚げ油', '', '適量']],
    ['鶏もも肉に醤油で下味をつける。', '片栗粉をまぶし、揚げ油で揚げる。'],
  );
  // 揚げ油は計算対象外、鶏肉は成分表の揚げ物データ（重量変化率）で計算
  await page.getByRole('button', { name: '編集' }).click();
  await expect(page.locator('.ing-row').nth(0)).toContainText('重量変化率');
  await expect(page.locator('.ing-row').nth(3)).toContainText('揚げ油(対象外)');
  await page.getByRole('button', { name: '閉じる' }).first().click();

  await createRecipe(page, 'ほうれん草のおひたし', [['ほうれん草', '200', 'g'], ['醤油', '2', '小さじ']], ['ほうれん草を茹でる。', '醤油をかける。']);

  // 献立へ追加
  await page.goto('./');
  await page.getByRole('button', { name: /夕食を編集/ }).first().click();
  await expect(page).toHaveURL(/#\/plan/);
  await page.locator('.dialog .list-item', { hasText: '鶏の唐揚げ' }).click();
  await page.getByRole('button', { name: '完了' }).click();
  await expect(page.locator('.dish-chip', { hasText: '鶏の唐揚げ' })).toBeVisible();

  // 1食だけでは目標に届かないので赤字 + レコメンド
  await expect(page.locator('.cell.total.issue')).toHaveCount(1);
  await page.getByRole('button', { name: 'レコメンド' }).click();
  await expect(page.locator('.sugg').first()).toContainText('ほうれん草のおひたし');
  await page.locator('.sugg').first().getByRole('button', { name: '適用' }).click();
  await expect(page.locator('.dish-chip', { hasText: 'ほうれん草' })).toBeVisible();

  // PDF
  await page.goto('#/recipes');
  await page.locator('.recipe-card', { hasText: '鶏の唐揚げ' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'A4 PDFで出力' }).click()]);
  const path = await dl.path();
  const { readFileSync } = await import('node:fs');
  const bytes = readFileSync(path!);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(10_000);
});

test('週送りで日付が補完される', async ({ page }) => {
  await page.goto('./?#/?y=2026&m=3&w=2026-03-29');
  await expect(page.locator('.day-head').first()).toContainText('29');
  await page.getByRole('button', { name: '次の週' }).click();
  await expect(page.getByRole('button', { name: '年月を選択' })).toContainText('2026年 4月');
  await expect(page.locator('.day-head').first()).toContainText('5');
});
