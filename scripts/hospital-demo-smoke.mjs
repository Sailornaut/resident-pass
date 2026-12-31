import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
await mkdir("test-results", { recursive: true });
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
try {
  await page.goto(process.env.DEMO_URL ?? "http://127.0.0.1:3100/demo/hospital", { timeout: 120000 });
  await page.getByRole("heading", { name: "Hospital parking", exact: true }).waitFor();
  await page.screenshot({ path: "test-results/hospital-demo-overview.png", fullPage: true });
  await page.getByRole("button", { name: "Issue permit", exact: true }).click();
  await page.getByLabel("License plate").fill("DEMO909");
  await page.getByRole("button", { name: "Issue digital permit" }).click();
  await page.getByRole("heading", { name: "Permit created" }).waitFor();
  await page.getByRole("button", { name: "Verify this vehicle" }).click();
  await page.getByRole("button", { name: "Check vehicle" }).click();
  await page.getByRole("heading", { name: "Authorized" }).waitFor();
  await page.screenshot({ path: "test-results/hospital-demo-verify.png", fullPage: true });
  await page.getByRole("button", { name: "Permits", exact: true }).click();
  await page.getByLabel("Search permits").fill("DEMO909");
  await page.getByRole("button", { name: "Revoke", exact: true }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByRole("button", { name: "Check vehicle" }).click();
  await page.getByRole("heading", { name: "Revoked" }).waitFor();
  await page.getByRole("button", { name: "Wrong area · DEMO202" }).click();
  await page.getByRole("button", { name: "Check vehicle" }).click();
  await page.getByRole("heading", { name: "Wrong parking area" }).waitFor();
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  await page.getByRole("heading", { name: "Session activity" }).waitFor();
  if (await page.locator("tbody tr").count() !== 5) throw new Error("Expected five audit events");
  await page.getByRole("button", { name: "Reset demo" }).click();
  await page.getByRole("heading", { name: "Hospital parking", exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/hospital-demo-mobile.png", fullPage: true });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("Mobile page overflows viewport");
  if (errors.length) throw new Error(errors.join("\n"));
  console.log("Hospital demo browser smoke passed");
} finally {
  await browser.close();
}
