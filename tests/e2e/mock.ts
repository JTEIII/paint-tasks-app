import type { Page } from "@playwright/test";
import { handleRequest } from "../../shared/handlers.ts";
import { makeRuntime, PAINTER_A_PIN } from "../unit/helpers.ts";

export { PAINTER_A_PIN };

export async function installMockApi(page: Page) {
  const runtime = makeRuntime();
  await page.route("**/__paint_api", async (route) => {
    const raw = route.request().postData() || "{}";
    const body = JSON.parse(raw) as Record<string, unknown>;
    const result = handleRequest(runtime, body);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(result),
    });
  });
  return runtime;
}

export async function signIn(page: Page, name: string, pin: string) {
  await page.getByLabel("Name").fill(name);
  for (const digit of pin) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
  await page.getByRole("button", { name: "Go", exact: true }).click();
}
