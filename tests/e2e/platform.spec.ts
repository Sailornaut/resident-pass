import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

test("owner creates sites, limits event parking and revokes a printable pass", async ({
  page,
  browser,
}) => {
  page.setDefaultTimeout(7000);
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  const app = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
  if (![url, app].every((u) => ["localhost", "127.0.0.1"].includes(u.hostname)))
    throw Error("Local test only");
  const db = createClient(url.origin, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const id = randomUUID();
  const email = id + "@example.com";
  const password = randomUUID();
  const { data: auth, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const user = auth.user.id;
  try {
    const { data: site, error: siteError } = await db
      .from("communities")
      .insert({
        name: "Test Apartments",
        slug: id,
        is_test: true,
      })
      .select()
      .single();
    if (siteError) throw siteError;
    await db.from("users").insert({ id: user, email }).throwOnError();
    await db
      .from("memberships")
      .insert({ user_id: user, community_id: site.id, role: "admin", status: "active" })
      .throwOnError();
    await page.goto("/auth/sign-in");
    await page.getByRole("tab", { name: "Request account" }).click();
    await expect(
      page.locator("#request_community_id option", { hasText: "Test Apartments" }),
    ).toHaveCount(0);
    await page.getByRole("tab", { name: "Sign in" }).click();
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/admin\/dashboard$/);
    await page.goto("/platform/communities");
    await expect(page).toHaveURL(/admin\/dashboard$/);
    await expect(page.getByRole("button", { name: "Add site" })).toHaveCount(0);
    await db
      .from("memberships")
      .insert({ user_id: user, community_id: site.id, role: "platform_admin", status: "active" })
      .throwOnError();
    await page.goto("/");
    await expect(page).toHaveURL(/platform\/communities$/);
    await page.getByRole("button", { name: "Add site" }).click();
    await page.getByLabel("Site type").selectOption("venue");
    await page.getByLabel("Site name").fill("Demo Hall");
    await page.getByLabel("URL slug").fill("hall-" + id);
    await page.getByLabel("Time zone").selectOption("America/Chicago");
    await page.getByRole("button", { name: "Create site" }).click();
    await expect(page.getByText("Demo Hall", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Open Demo Hall" }).click();
    await expect(page.getByRole("heading", { name: "Demo Hall" })).toBeVisible();
    await page.getByRole("link", { name: "All sites" }).click();
    await page.getByRole("button", { name: "New event" }).click();
    await page
      .getByRole("combobox", { name: "Site", exact: true })
      .selectOption({ label: "Demo Hall" });
    await page.getByLabel("Event name").fill("Winter market");
    await page.getByLabel("Parking lot").fill("Lot B");
    await page.getByLabel("Vehicle capacity").fill("1");
    const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await page.getByLabel("Starts").fill(day + "T14:00");
    await page.getByLabel("Ends").fill(day + "T16:00");
    await page.getByRole("button", { name: "Schedule event" }).click();
    await expect(page.getByRole("heading", { name: "Winter market" })).toBeVisible();
    await expect(page.getByText(/2:00 PM/)).toBeVisible();
    const details = page.url();
    await page.getByRole("link", { name: "Parking operations" }).click();
    await page.getByRole("button", { name: /^Events / }).click();
    await expect(page.getByText("0 / 1 issued")).toBeVisible();
    await page.getByRole("link", { name: "Manage event" }).click();
    await expect(page).toHaveURL(details);
    await page.getByRole("button", { name: "Pause issuance" }).click();
    await expect(page.getByRole("button", { name: "Issue pass", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Resume issuance" }).click();
    await page.getByLabel("License plate").fill("OP123");
    await page.getByLabel("State or province").selectOption("IL");
    await page.getByRole("button", { name: "Issue pass", exact: true }).click();
    await expect(page.getByText("Capacity reached.")).toBeVisible();
    const code = (await page.getByText(/^RP-[A-Z0-9]{4}-[A-Z0-9]{4}$/).innerText()).trim();
    await page.getByRole("link", { name: "Print pass", exact: true }).click();
    await page.emulateMedia({ media: "print" });
    await expect(page.getByText(email)).not.toBeVisible();
    await expect(page.locator("img")).toBeVisible();
    await page.emulateMedia({ media: "screen" });
    await page.getByRole("link", { name: "← Event" }).click();
    const visitor = await browser.newPage({ baseURL: app.origin });
    await visitor.goto("/verify/" + code);
    await expect(visitor.getByText("Lot B")).toBeVisible();
    await expect(visitor.getByText("Winter market")).toBeVisible();
    await page.getByRole("button", { name: "Revoke this pass" }).click();
    await page.getByRole("button", { name: "Confirm revoke" }).click();
    await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByRole("heading", { name: "REVOKED" })).toBeVisible();
    await visitor.close();
    const event = page.url().split("/").pop();
    const results = await Promise.all(
      ["AA11", "BB22"].map((vehicle) =>
        db.rpc("issue_event_pass", {
          actor: user,
          event_key: event,
          vehicle,
          region: "IL",
          code: "RP-" + vehicle + "-TEST",
        }),
      ),
    );
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.message).toBe("Event full");
  } finally {
    const { data: created } = await db
      .from("communities")
      .select("id")
      .in("slug", [id, "hall-" + id]);
    for (const s of created ?? []) {
      await db.from("parking_passes").delete().eq("community_id", s.id).throwOnError();
      await db.from("parking_events").delete().eq("community_id", s.id).throwOnError();
      await db.from("communities").delete().eq("id", s.id).throwOnError();
    }
    await db.from("users").delete().eq("id", user);
    await db.auth.admin.deleteUser(user);
  }
});
