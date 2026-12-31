async (page) => {
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.getByText("Synthetic data · Database history").waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("combobox", { name: "Node", exact: true }).selectOption("QUEUE");
    const critical = page.locator("tbody tr").filter({ hasText: "40 cm · 80%" });
    await critical.waitFor();
    check(await critical.getByText("Critical", { exact: true }).count() === 2, "Expected measured and held Critical");
    check(await critical.locator("time").first().getAttribute("datetime") === "2026-11-03T10:20:00+08:00",
      "Device timestamp changed");
    await critical.getByText("Changed from Warning", { exact: true }).waitFor();
    await critical.getByText("Record 000004", { exact: true }).waitFor();
    await critical.getByText("Camera fault · Missing 15-minute baseline", { exact: true }).waitFor();
    await page.getByText("15 min change · -0.5 cm", { exact: true }).first().waitFor();
    const queueRows = page.locator("tbody tr");
    check(await queueRows.count() === 9, "Missing or duplicate queue record");
    check(await queueRows.filter({ hasText: "QUEUE · DEMO-A · Closed" }).count() === 8,
      "The old installation should retain all eight readings");
    const moved = queueRows.filter({ hasText: "QUEUE · DEMO-B" });
    check(await moved.count() === 1 && await moved.getByText("Record 000009", { exact: true }).count() === 1,
      "Only the reading at the relocation boundary belongs to the new installation");
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "History overflows viewport");
    await page.getByRole("combobox", { name: "Node", exact: true }).selectOption("ARCHIVE");
    await page.getByRole("combobox", { name: "Deployment", exact: true }).selectOption("DEMO-A");
    await page.getByLabel("From", { exact: true }).fill("2026-11-03");
    await page.getByLabel("Through", { exact: true }).fill("2026-11-03");
    await page.getByText("ARCHIVE · DEMO-A · Closed").first().waitFor();
    check(await page.locator("tbody tr").count() === 3, "Expected all three retired readings");
    const exportLink = page.getByRole("link", { name: "Export demo CSV" });
    const query = new URL(await exportLink.getAttribute("href"), page.url()).searchParams;
    check(query.get("node") === "ARCHIVE" && query.get("dep") === "DEMO-A", "Export dropped the selected deployment");
    check(Date.parse(query.get("from")) === Date.parse("2026-11-02T16:00:00Z") &&
      Date.parse(query.get("until")) === Date.parse("2026-11-03T16:00:00Z"),
      "Export must cover the entire Philippine calendar day");
    const [download] = await Promise.all([page.waitForEvent("download"),
      exportLink.click()]);
    check(download.suggestedFilename() === "atlag-synthetic-history.csv", "Incorrect export");
    await page.getByLabel("Through", { exact: true }).fill("2026-11-02");
    await page.getByRole("alert").filter({ hasText: "The end date must be on or after the start date." }).waitFor();
    check(await exportLink.count() === 0, "Invalid range offered a download");
    await page.getByRole("button", { name: "Reset filters" }).click();
  }
  await page.getByRole("combobox", { name: "Node", exact: true }).selectOption("PAGES");
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByText("Page 2", { exact: true }).waitFor();
  const full = new URL(await page.getByRole("link", { name: "Export demo CSV" }).getAttribute("href"), page.url());
  check(full.search === "?node=PAGES", "Export should include the whole result from page two");
  await page.getByRole("button", { name: "Previous page" }).click();
  await page.getByText("Page 1", { exact: true }).waitFor();
  await page.route("**/v1/demo/history?**", route => route.fulfill({ status: 503, body: "{}" }));
  await page.getByRole("combobox", { name: "Node", exact: true }).selectOption("QUEUE");
  await page.getByRole("alert").filter({ hasText: "Could not load database history." }).waitFor();
  await page.unroute("**/v1/demo/history?**");
  await page.getByRole("button", { name: "Retry history" }).click();
  await page.getByText("40 cm · 80%").waitFor();
  check(!errors.length, errors.join("\n"));
  return "Verified database history on desktop and phone";
}
