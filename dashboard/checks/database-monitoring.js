async page => {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const errors = [];
  await page.route("https://tile.openstreetmap.org/**", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
  }));
  page.on("pageerror", e => errors.push(e.message));
  const nav = name => page.getByRole("navigation").getByRole("link", { name, exact: true }).click();
  const heading = name => page.getByRole("heading", { name, exact: true }).waitFor();
  const row = id => page.locator("tbody tr").filter({ hasText: id + " · DEMO-" });
  const fits = async () => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    "Monitoring view overflows viewport");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await nav("Overview");
    await heading("Monitoring overview");
    await fits();
    await page.locator(".map-outside").waitFor();
    await page.getByRole("button", {name:"Fit all sites"}).click();
    await page.locator(".map-outside").waitFor({state:"hidden"});
    const group = page.getByRole("button", {name:/simulated sites at this location/}).first();
    await group.press("Enter");
    await page.locator(".leaflet-popup a").first().waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name:"Atlag", exact:true }).click();
    await page.locator(".map-outside").waitFor();
    check(await page.locator("tbody tr").filter({ hasText: /LOAD-\d · DEMO-/ }).count() === 10, "Missing active installations");
    check(await row("LOAD-0").getByText("Relocated fixture").count() === 1, "Active installation mismatch");
    check(await row("PRIVATE").count() === 0, "Unexpected field node");
    await row("TIME-2").getByText("Online", { exact: true }).waitFor();
    await row("TIME-2").getByText("Last measured · stale reading").waitFor();
    await row("NEW").getByRole("link").click();
    await heading("Awaiting first reading");
    await page.getByRole("link", { name: "Back to overview" }).click();
    await row("UNCERT").getByRole("link").click();
    await heading("Awaiting trusted measurement");
    await page.getByText(/Uncertain clock/).waitFor();
    await nav("Maintenance");
    await heading("Maintenance list");
    await fits();
    const ranked = await page.locator("tbody tr").allTextContents();
    const earlyCritical = ranked.findIndex(s => s.includes("PHOTO · DEMO-A"));
    const laterCritical = ranked.findIndex(s => s.includes("LATER · DEMO-A"));
    const warning = ranked.findIndex(s => s.includes("LOAD-2 · DEMO-A"));
    check(earlyCritical >= 0 && laterCritical > earlyCritical && warning > laterCritical, "Incorrect severity or time-open order");
    await row("PHOTO").getByRole("link", { name: "View evidence" }).click();
    await page.locator("#evidence-title:focus").waitFor();
    await page.getByText("Earlier evidence", { exact: true }).waitFor();
    check(await page.locator("#evidence time").getAttribute("datetime") === "2026-11-03T02:14:58.000Z", "Wrong image capture time");
    check(await page.locator("#evidence img").count() === 0, "Fixture image substituted for database reference");
    await page.locator(".state-strip").getByText("Undetermined", { exact: true }).waitFor();
    await page.locator(".state-strip").getByText("Critical", { exact: true }).waitFor();
    await fits();
    await page.getByRole("link", { name: "Back to maintenance" }).click();
    await row("LOAD-3").getByRole("link", { name: "Synthetic site LOAD-3 · DEMO-A", exact: true }).click();
    await page.getByText("40 cm · 80%", { exact: true }).waitFor();
    check(page.url().endsWith("#detail/LOAD-3/DEMO-A"), "Wrong node with shared deployment ID");
  }
  await page.route("**/v1/demo/overview", route => route.fulfill({ status: 503, body: "{}" }));
  await nav("Overview");
  await page.getByRole("alert").waitFor();
  await page.unroute("**/v1/demo/overview");
  await page.getByRole("button", { name: "Retry monitoring data" }).click();
  await row("TIME-1").getByText("Offline", { exact: true }).waitFor();
  await page.clock.install();
  await row("TIME-1").getByRole("link").click();
  // The overview shows many Offline labels until the site page replaces it.
  await page.getByRole("heading", { name: "Synthetic site", exact: true, level: 1 }).waitFor();
  await page.getByText("Offline", { exact: true }).waitFor();
  check(errors.length === 0, errors.join("\n"));
  return "Verified database monitoring";
}
