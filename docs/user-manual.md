# User manual

For Officers, Maintenance staff and Viewers of the Barangay Atlag drainage dashboard. **The current dashboard shows simulated sites only.** Do not use it to decide on a real inspection. Administrators should read the [administrator manual](administrator-manual.md).

## Sign in

1. Open the address given by your administrator. Enter your username and password.
2. To change your password, select your account name at the top. Use at least 12 characters. All your devices are then signed out.
3. Sign out on shared computers. A session ends after eight hours.

If you forget your password, ask the administrator. There is no reset link. The way to confirm your identity is still being agreed.

## What each role can open

| Role | Screens | Actions |
|---|---|---|
| Officer | Overview, Maintenance, Node Detail, History, photos | Acknowledge an alert, add notes |
| Maintenance | Maintenance, Node Detail, photos | Read only |
| Viewer | Overview and History, limited to Critical alerts | Read only, no photos |

## Read a condition

Every condition has a text label. Color only supports it.

| Condition | What the device found | What to do |
|---|---|---|
| Critical | Water at 80% of the reference height or higher, or severe blockage with water at 50% or higher that keeps rising | Tell the designated personnel. They decide on dispatch |
| Warning | Water at 50% or higher, or a rise of 1 cm or more in 15 minutes | Review the readings and inspect when safe |
| Maintenance Alert | Low, steady water with waste partly or severely blocking the opening | Schedule an inspection |
| Normal | Low, steady water and a clear opening | Continue monitoring |
| Undetermined | A sensor or photo is missing, so no condition can be confirmed | Read the quality flags and the time of the last valid condition |

These limits are **Provisional**. An administrator can change the water percentages for each site.

**A held alert can differ from the current condition.** After water falls, the alert stays open until the lower condition lasts 30 minutes. If a sensor fails during an alert, the current condition becomes Undetermined and the alert stays. Treat it as open.

## Check how recent the information is

| Label | Meaning |
|---|---|
| Last measured | When the device took the reading |
| Last successful contact | When the device last reached the server |
| Stale | No contact, or no new reading, for longer than expected. With a reading every 15 minutes this is 37.5 minutes |
| Offline | No contact for much longer. With a reading every 15 minutes this is 90 minutes |
| Queued | Readings the device still had to send at that time |

A device can be in contact while its reading is old. The screen checks for updates about every 15 seconds while the tab is open. If an update fails, the readings disappear and **Retry** appears. That is a dashboard problem and does not show that a device is offline. All times are Philippine time.

## Review an alert as an Officer

1. Open **Overview**. The task list puts the most severe alert first, then the one open the longest.
2. Select a task or map marker to open **Node Detail**. Check the condition, water level, 15-minute change, quality flags and photo time. The photo can be older than the reading.
3. Select **Review officer actions**. Add a note if needed, then choose **Acknowledge alert**. If the alert becomes more severe, review and acknowledge it again.
4. Open **History** to find the reading with your name, note and time.

Acknowledging records that you have seen the alert. It does not close the alert, change the reading or send anyone. **Barangay or CDRRMO personnel decide whether to dispatch.** Keep names and private details out of notes.

## Use the maintenance list

**Maintenance** lists inspection tasks by priority and shows offline devices separately. Open a site to see its location, readings and photo. On a phone each row becomes a card. Report finished work through your usual channel, because the dashboard has no field for it.

Officers can choose **Review alert** on an open alert to go directly to its note field. Check the site, node, deployment, held alert and measurement time before saving. Opening the link leaves the alert unchanged. Choose **Back to maintenance** to return to the list.

## Find earlier records

In **History**, filter by site, installation, state and date, then use **Next page**. A former location of a device keeps its own records and is marked as closed. File export is off for signed-in users until the team agrees who may export.

## When something looks wrong

| What you see | What to do |
|---|---|
| Check your username and password | Retype both. After too many attempts wait one minute |
| No open drainage alerts | Check the stale and offline count. An offline site cannot raise a new alert |
| Photo upload pending | The reading arrived first. Decide using the reading and do not wait for the photo |
| Photo upload failed or image unavailable | Use **Retry image** if it is offered. Otherwise rely on the readings |
| Evidence expired | Photos are removed after 30 days (**Provisional**). The reading stays |
| Map tiles missing | Use the site list below the map. It has the same sites |
| The page signs you out | Your session ended, or your password, role or access changed |

If you see danger at a drainage site, follow barangay emergency procedures. Do not wait for the dashboard.
