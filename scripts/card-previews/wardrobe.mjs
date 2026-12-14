// Use Drifmaker's own renderer to regenerate the wardrobe previews. Run from
// the repository root against a local server with the avatar models present.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { characterCategories } from '../../drifmaker-config.mjs';

const url = process.argv[2] || 'http://localhost:8000/drifmaker/';
const output = 'assets/drifmaker/wardrobe';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  // Bypass every stored thumbnail, including the initially selected tab.
  await page.route('**/assets/drifmaker/wardrobe/*.json*', route => route.fulfill({json:{}}));
  await page.goto(url, {waitUntil:'domcontentloaded'});
  await mkdir(output, {recursive:true});
  for (const character of ['drifella','drilady']) {
    const button = '[data-character="' + character + '"]';
    await page.locator(button).click();
    await page.waitForSelector(button + '[aria-pressed="true"]');
    for (const [category, options] of Object.entries(characterCategories({character}))) {
      await page.locator('#tab-' + category).click();
      const ids = options.map(option => option.id).filter(id => id !== 'none');
      const data = await page.waitForFunction(({category,ids}) => {
        const panel = document.getElementById('category-' + category);
        if (!panel || panel.hidden) return false;
        const entries = {};
        for (const id of ids) {
          const image = panel.querySelector('[data-option="' + id + '"] .option-art img');
          if (!image?.naturalWidth || !image.src.startsWith('data:image/webp;base64,')) return false;
          entries[id] = image.src;
        }
        return entries;
      }, {category,ids}, {polling:250});
      const file = output + '/' + character + '-' + category + '.json';
      await writeFile(file, JSON.stringify(await data.jsonValue()));
      await data.dispose();
      console.log(file, ids.length);
    }
  }
} finally {
  await browser.close();
}
