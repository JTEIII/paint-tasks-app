import { expect, test } from "@playwright/test";
import { installMockApi, PAINTER_A_PIN, signIn } from "./mock.ts";

test.use({ viewport: { width: 390, height: 844 } });

test("PIN screen is usable on a phone", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Paint Tasks" })).toBeVisible();
  await expect(page.getByLabel("Name")).toBeVisible();
  await expect(page.getByRole("button", { name: "Go" })).toBeVisible();
});

test("wrong PIN lockout after 5 tries", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/");
  const bad = PAINTER_A_PIN.replace(/.$/, (d) => String((Number(d) + 1) % 10));
  for (let i = 0; i < 5; i++) {
    await signIn(page, "Painter A", bad);
    if (i < 4) {
      await expect(page.getByRole("alert")).toContainText("Name or PIN is wrong.");
    }
  }
  await expect(page.getByRole("alert")).toContainText("Wait 15 minutes");
});

test("pick a house, set percent, done date fills, note appends", async ({ page }) => {
  const runtime = await installMockApi(page);
  await page.goto("/");
  await signIn(page, "Painter A", PAINTER_A_PIN);
  await expect(page.getByText("Signed in as Painter A")).toBeVisible();
  await expect(page.getByRole("button", { name: /Example Ave/ })).toBeVisible();
  await expect(page.getByText("Open 3")).toBeVisible();

  await page.getByRole("button", { name: /Example Ave/ }).click();
  await expect(page.getByRole("heading", { name: "Example Ave" })).toBeVisible();
  await expect(page.getByText("Pull to refresh")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Living room walls/ })).toBeVisible();
  await expect(page.getByText("Walls: Cashmere eggshell · Example White SW 0000")).toBeVisible();
  await expect(page.getByText("Deadline 9/24/2026")).toBeVisible();

  await page.getByRole("button", { name: /Living room walls/ }).click();
  await expect(page.getByRole("button", { name: "100%", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "100%", exact: true }).click();
  await expect(page.getByRole("button", { name: "100%", exact: true })).toHaveClass(/current/);
  expect(runtime.workbook.getCell("Example Ave", 3, 7)).toBe("9/30/2026");

  await page.getByRole("button", { name: "Add a note" }).click();
  await page.getByLabel("Add a note").fill("Need more tape");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: /Living room walls/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Show done/ }).click();
  await expect(page.getByText("Need more tape")).toBeVisible();
  expect(String(runtime.workbook.getCell("Example Ave", 3, 8))).toContain("Primer done");
  expect(String(runtime.workbook.getCell("Example Ave", 3, 8))).toContain("Painter A: Need more tape");
});

test("stale row shows refresh message", async ({ page }) => {
  const runtime = await installMockApi(page);
  await page.goto("/");
  await signIn(page, "Painter A", PAINTER_A_PIN);
  await page.getByRole("button", { name: /Example Ave/ }).click();
  await page.getByRole("button", { name: /Hall bath/ }).click();
  runtime.workbook.setCell("Example Ave", 4, 0, "Hall bath renamed");
  await page.getByRole("button", { name: "25%", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Sheet changed, refresh");
  await expect(page.getByRole("button", { name: "Refresh" }).first()).toBeVisible();
});
