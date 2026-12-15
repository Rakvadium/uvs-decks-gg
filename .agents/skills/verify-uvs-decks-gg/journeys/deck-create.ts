import type { DriveContext } from "../scripts/verify";

export default async function deckCreate({ page, baseUrl, log, shot }: DriveContext): Promise<void> {
  page.setDefaultTimeout(60000);
  const suffix = Math.random().toString(36).slice(2, 8);
  const username = `verify${suffix}`;
  const password = `Verify-${suffix}-pass9A!`;
  const deckName = `Verify deck ${suffix}`;

  await page.goto(`${baseUrl}/sign-up`);
  await page.getByLabel("Username").waitFor({ timeout: 180000 });
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email").fill(`verify-${suffix}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await shot("sign-up-filled");
  await page.locator("form").filter({ has: page.getByLabel("Confirm password") }).getByRole("button", { name: "Create account" }).click();

  await page.getByRole("heading", { name: `Welcome back, ${username}` }).waitFor();
  log(`signed up: ${username} -> ${new URL(page.url()).pathname}`);
  await shot("home-signed-in");

  await page.getByRole("navigation").getByRole("link", { name: "Decks" }).click();
  await page.getByRole("heading", { name: "Decks", level: 1 }).waitFor();
  await page.getByText("No decks yet").waitFor();
  log("decks list: No decks yet");

  await page.getByRole("button", { name: "New Deck" }).click();
  const dialog = page.getByRole("dialog", { name: "Create New Deck" });
  await dialog.getByRole("textbox", { name: "Deck name" }).fill(deckName);
  await dialog.getByRole("button", { name: "Create Deck" }).click();

  await page.waitForURL(/\/decks\/[a-z0-9]+$/);
  await page.getByRole("heading", { name: deckName, level: 1 }).waitFor();
  log(`deck page: ${new URL(page.url()).pathname} heading "${deckName}"`);
  await shot("deck-created");

  await page.goto(`${baseUrl}/decks`);
  await page.getByText(deckName).first().waitFor();
  await page.reload();
  await page.getByText(deckName).first().waitFor();
  log(`decks list after reload: "${deckName}" present`);
  await shot("decks-list-persisted");
}
