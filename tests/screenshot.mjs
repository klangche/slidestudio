// The pull request picture: the app at 1440p, written to $OUT. Run by the
// Control Room screenshot workflow (.controlroom/screenshots.json). Control
// Room's own web shots are fixed at 1280x800. Expects the repo served at BASE_URL.
import { chromium } from 'playwright';

const url = process.env.BASE_URL || 'http://localhost:8000';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2560, height: 1440 } });
await page.goto(url, { waitUntil: 'networkidle' });
await page.screenshot({ path: process.env.OUT, fullPage: true });
await browser.close();
