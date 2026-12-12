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
    check(await page.locator("tbody tr").count() === 7, "Missing or duplicate queue record");
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "History overflows viewport");
    await page.getByRole("combobox", { name: "Node", exact: true }).selectOption("ARCHIVE");
    await page.getByRole("combobox", { name: "Deployment", exact: true }).selectOption("DEMO-A");
    await page.getByLabel("From", { exact: true }).fill("2026-11-03");
    await page.getByLabel("Through", { exact: true }).fill("2026-11-03");
    await page.getByText("ARCHIVE · DEMO-A · Closed").first().waitFor();
    const [download] = await Promise.all([page.waitForEvent("download"),
      page.getByRole("link", { name: "Export demo CSV" }).click()]);
    check(download.suggestedFilename() === "atlag-synthetic-history.csv", "Incorrect export");
    await page.getByRole("button", { name: "Reset filters" }).click();
  }
  await page.getByRole("combobox", { name: "Node", exact: true }).selectOption("PAGES");
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByText("Page 2", { exact: true }).waitFor();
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
