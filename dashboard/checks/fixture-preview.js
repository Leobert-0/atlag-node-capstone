async (page) => {
  // Run with playwright-cli run-code --filename, against an open dashboard.
  const errors = [];
  // Never exercise a public tile service during automated map interactions.
  const tiles = "https://tile.openstreetmap.org/**";
  let offline = false;
  await page.route(tiles, route => offline ? route.abort() : route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
  }));
  page.on("pageerror", (error) => errors.push(error.message));
  const heading = (name) =>
    page.getByRole("heading", { name, exact: true }).waitFor();
  const select = (name, value) =>
    page.getByRole("combobox", { name, exact: true }).selectOption(value);
  const check = (value, message) => {
    if (!value) throw Error(message);
  };
  const fits = async () =>
    check(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Horizontal overflow",
    );
  await page.evaluate(() => {
    sessionStorage.clear();
    location.hash = "overview";
  });
  await page.reload();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await heading("Monitoring overview");
    await fits();
    await page.getByText("Device simulator", { exact:true }).click();
    await heading("Device simulator");
    await fits();
    await page.getByLabel("Water level (cm)").fill("42");
    await select("LTE link", "false");
    await page.getByText("Take reading").click();
    const result = page.locator(".simulation-result");
    await result.getByText(/1 queued/).waitFor();
    check(await result.getByText("Critical").count() === 2, "Condition and alert");
    await select("LTE link", "true");
    await select("Probe", "off");
    await page.getByText("Take reading").click();
    await result.getByText("Undetermined").waitFor();
    await result.getByText("Critical").waitFor();
    await result.getByText("2 sent").waitFor();
    await page.getByText("Replay example").click();
    await result.getByText("Maintenance Alert").waitFor();
    await page.getByText("Reset", { exact:true }).click();
    await result.getByText("Normal", {exact:true}).waitFor();
    await page.getByText("Back to Overview").click();
    await heading("Monitoring overview");
    await page.locator(".leaflet-tile-loaded").first().waitFor();
    await page.getByRole("link", {name: "OpenStreetMap contributors"}).waitFor();
    check(await page.locator(".site-pin").count() === 4, "Missing simulation markers");
    check(await page.locator(".map-outside").count() === 0, "Preview markers outside Atlag");
    await page.getByRole("button", { name: "Fit all sites" }).click();
    await page.getByRole("button", { name: "Atlag", exact: true }).click();
    await page.getByRole("button", { name: "Canal inlet · Critical" }).focus();
    await page.keyboard.press("Enter");
    await heading("Canal inlet");
    await page.getByText("Degraded", { exact: true }).waitFor();
    await fits();
    await select("Demo snapshot", "Sensor outage");
    await page.getByText("Invalid probe reading", { exact: false }).waitFor();
    check(
      await page
        .locator(".state-strip")
        .innerText()
        .then((t) => t.includes("Undetermined") && t.includes("Critical")),
      "Expected held Critical through invalid observation",
    );
    await select("Demo snapshot", "Recovery hold");
    await page
      .getByText("Maintenance Alert", { exact: true })
      .first()
      .waitFor();
    await page
      .getByLabel("Officer note (optional)")
      .fill("Synthetic inspection note");
    await page.getByRole("button", { name: "Acknowledge in demo" }).click();
    await page.getByText("Demo officer acknowledged").waitFor();
    await page.getByRole("link", { name: "Maintenance", exact: true }).click();
    await heading("Maintenance list");
    await fits();
    await page.getByRole("link", { name: "View evidence" }).click();
    await heading("West crossing");
    await page.getByText("Earlier evidence · synthetic image").waitFor();
    check(
      await page.locator("figure img").evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth > 0;
      }),
      "Missing fixture image",
    );
    await page.getByRole("link", { name: "Back to maintenance" }).click();
    await heading("Maintenance list");
    await page.getByRole("link", { name: "History", exact: true }).click();
    await heading("Observation history");
    await select("Node", "SIM-01");
    await select("Deployment", "DEMO-OLD");
    check(
      (await page.locator("tbody tr").count()) === 1,
      "Closed deployment filter",
    );
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export demo CSV" }).click();
    check(
      (await download).suggestedFilename().includes("synthetic"),
      "Synthetic CSV filename",
    );
    await page.getByLabel("From", { exact: true }).fill("2026-12-01");
    await page.getByText("No observations match these filters.").waitFor();
    await fits();
    await page.getByRole("link", { name: "Overview", exact: true }).click();
    await select("Demo snapshot", "Backlog upload");
    await page.getByText("Last valid · stale reading").waitFor();
    check(
      (await page.locator("tbody tr").innerText()).includes("Online"),
      "Recent contact with old sample",
    );
    await select("Demo snapshot", "Missed contact");
    await page.locator("tbody").getByText("Stale", { exact: true }).waitFor();
    await select("Demo snapshot", "Empty registry");
    await page.getByText("No open drainage alerts.").waitFor();
    await select("Demo snapshot", "High water");
  }
  offline = true;
  await page.reload();
  await page
    .getByRole("status")
    .filter({ hasText: "Map unavailable" })
    .waitFor();
  offline = false;
  await page.getByRole("button", {name:"Retry map"}).click();
  await page.locator(".leaflet-tile-loaded").first().waitFor();
  check(await page.locator(".map-notice").count() === 0, "Map retry failed");
  offline = true;
  await page.reload();
  await page.getByText(/Map unavailable/).waitFor();
  await page
    .locator("tbody")
    .getByRole("link", { name: /Canal inlet/ })
    .click();
  await heading("Canal inlet");
  offline = false;
  await select("Preview role", "Maintenance");
  await heading("Maintenance list");
  await page.getByRole("link", { name: "View history" }).first().click();
  await heading("Canal inlet");
  check(
    (await page
      .getByRole("button", { name: "Acknowledge in demo" })
      .count()) === 0,
    "Read-only maintenance",
  );
  await select("Preview role", "Viewer");
  await heading("Monitoring overview");
  check(
    (await page.locator("tbody tr").count()) === 2,
    "Viewer sees escalated sites",
  );
  await select("Preview role", "Administrator");
  await heading("Administration");
  await page.getByRole("button", { name: "Sign out of demo" }).click();
  await heading("Drainage Condition Dashboard");
  await select("Preview role", "Officer");
  await page.getByRole("button", { name: "Sign in to demo" }).click();
  await heading("Monitoring overview");
  check(!errors.length, errors.join("\n"));
  return "Passed desktop and phone fixture workflows, four role previews, and demo sign-out/sign-in.";
}
