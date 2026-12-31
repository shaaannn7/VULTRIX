import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("direct workspace posture overview, org creation, API key, audit log, and WCAG a11y pass", async ({
  page,
}) => {
  // Open root directly — no login or registration required
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Overview$/i })).toBeVisible();
  await expect(page.getByText("Your organization's security posture at a glance.")).toBeVisible();
  await expect(page.getByText("Scanning: Active").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Confidence & Age/i })).toBeVisible();

  // Check accessibility on dark Overview page
  const overviewA11y = await new AxeBuilder({ page }).analyze();
  expect(overviewA11y.violations).toEqual([]);

  // Switch to light mode on Overview and verify AA accessibility
  await page.getByRole("button", { name: /Switch to light mode/i }).click();
  const overviewLightA11y = await new AxeBuilder({ page }).analyze();
  expect(overviewLightA11y.violations).toEqual([]);
  await page.getByRole("button", { name: /Switch to dark mode/i }).click();

  // Create a new organization via tenant selector dropdown in sidebar
  await page.getByRole("button", { name: /Active organization:/i }).click();
  await page.getByRole("menuitem", { name: /Create organization/i }).click();
  await page.getByLabel(/Organization Name/i).fill(`Vultrix E2E ${Date.now()}`);
  await page.getByRole("button", { name: /^Create$/i }).click();
  await expect(page.getByRole("heading", { name: /^Overview$/i })).toBeVisible();

  // Navigate to Scoped API Keys & create one
  await page.getByRole("link", { name: /Scoped API Keys/i }).click();
  await page.getByLabel(/Key Name/i).fill("Playwright CI");
  await page.getByRole("button", { name: /Create API Key/i }).click();
  await expect(page.locator("code").filter({ hasText: /vlt_live_/ })).toBeVisible();

  // Navigate to Audit Log & verify actions logged
  await page.getByRole("link", { name: /^Audit Log$/i }).click();
  await expect(page.getByText("organizations.org.created")).toBeVisible();
  await expect(page.getByText("organizations.api_key.created")).toBeVisible();

  // Check accessibility in both dark and light themes on Audit Log
  const auditDarkA11y = await new AxeBuilder({ page }).analyze();
  expect(auditDarkA11y.violations).toEqual([]);

  await page.getByRole("button", { name: /Switch to light mode/i }).click();
  const auditLightA11y = await new AxeBuilder({ page }).analyze();
  expect(auditLightA11y.violations).toEqual([]);
});

test("audited kill-switch pause banner, command palette, governance health, members RBAC, and WCAG a11y", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Overview$/i })).toBeVisible();

  // Command palette opens and passes accessibility
  await page.getByRole("button", { name: /Search console/i }).click();
  await expect(
    page.getByRole("searchbox", { name: /Search commands, routes, and workspaces/i })
  ).toBeVisible();
  const paletteA11y = await new AxeBuilder({ page }).analyze();
  expect(paletteA11y.violations).toEqual([]);
  await page.keyboard.press("Escape");

  // Engage kill switch with mandatory >=10 char reason
  await page.getByRole("button", { name: /Engage Kill Switch/i }).click();
  const confirmPause = page.getByRole("button", { name: "Pause Scanning" });
  await expect(confirmPause).toBeDisabled();
  await page.getByLabel(/Reason for pause/i).fill("Scheduled incident verification pause window");
  await confirmPause.click();

  // Verify persistent paused banner and status state
  await expect(page.getByText(/All scanning is paused/i)).toBeVisible();
  await expect(page.getByText("Scheduled incident verification pause window")).toBeVisible();
  await expect(page.getByText("Scanning: Paused").first()).toBeVisible();

  // Resume scanning from persistent banner with mandatory reason
  await page.getByRole("button", { name: /Resume scanning/i }).first().click();
  const confirmResume = page.getByRole("button", { name: "Resume Scanning" });
  await expect(confirmResume).toBeDisabled();
  await page.getByLabel(/Reason for resume/i).fill("Incident verification window closed safely");
  await confirmResume.click();
  await expect(page.getByText("Scanning: Active").first()).toBeVisible();

  // Verify Governance & Policy + System Health section (both themes a11y)
  await page.getByRole("link", { name: /Governance & Policy/i }).click();
  await expect(page.getByRole("heading", { name: /Governance & Policy/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /System Health/i })).toBeVisible();
  const govDarkA11y = await new AxeBuilder({ page }).analyze();
  expect(govDarkA11y.violations).toEqual([]);

  await page.getByRole("button", { name: /Switch to light mode/i }).click();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const govLightA11y = await new AxeBuilder({ page }).analyze();
  expect(govLightA11y.violations).toEqual([]);

  // Verify Members & RBAC route renders & passes WCAG a11y
  await page.getByRole("link", { name: /Members & RBAC/i }).click();
  await expect(page.getByRole("heading", { name: /Members & RBAC/i })).toBeVisible();
  await expect(page.getByRole("cell", { name: "operator@vultrix.local", exact: true })).toBeVisible();
  const membersA11y = await new AxeBuilder({ page }).analyze();
  expect(membersA11y.violations).toEqual([]);

  // Enable Demo Mode, verify Overview & Findings dark/light WCAG a11y, then exit cleanly
  await page.getByRole("link", { name: /^Overview$/i }).click();
  await page.getByRole("button", { name: /Demo Mode/i }).click();
  await expect(page.getByText(/Demo Mode active/i)).toBeVisible();
  await expect(
    page.getByText("Container Runtime Path Traversal Leakage on Edge Portal")
  ).toBeVisible();

  const demoOverviewLightA11y = await new AxeBuilder({ page }).analyze();
  expect(demoOverviewLightA11y.violations).toEqual([]);

  await page.getByRole("button", { name: /Switch to dark mode/i }).click();
  const demoOverviewDarkA11y = await new AxeBuilder({ page }).analyze();
  expect(demoOverviewDarkA11y.violations).toEqual([]);

  await page.getByRole("link", { name: /Findings\s+Demo/i }).click();
  await expect(page.getByRole("heading", { name: /^Findings$/i })).toBeVisible();
  const demoFindingsA11y = await new AxeBuilder({ page }).analyze();
  expect(demoFindingsA11y.violations).toEqual([]);

  await page.getByRole("button", { name: /Exit Demo/i }).click();
  await expect(page.getByText(/Demo Mode active/i)).not.toBeVisible();
});
