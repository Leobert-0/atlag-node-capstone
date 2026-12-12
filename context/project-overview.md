# Project Overview

Read this file first for product scope. Chapters 1–3 of the Group 5 capstone establish the requirements. Chapter 1 defines the drainage-condition rules, Chapter 2 specifies the system and dashboard, and Chapter 3 selects Design 3.

---

## About the Project

The client is Barangay Atlag in the City of Malolos, Bulacan, represented by its officials and Barangay Disaster Risk Reduction and Management Committee (BDRRMC). One solar-powered prototype observes visible solid waste and local water level at an authorized drainage section. It can be moved between sites. Each installation has its own location, reference elevations and fixed camera view.

## The Problem It Solves

A rising water level alone gives a crew little information about whether there is visible waste to inspect. A camera image alone gives no calibrated water level. The system reports both observations, their time and quality, and a priority for human review. Rainfall, tidal influence and other factors can also raise the water.

## Users and Roles

Chapter 2, Table 2.24 defines the role workflows. Item 12 implements the [signed-in simulation](../docs/telemetry-contract.md#signed-in-operator-api). Field-user grants still need confirmation.

| Role | Primary workflow | Authority |
|---|---|---|
| Officer — barangay officials and BDRRMC | Overview, node detail, maintenance list and history | Review evidence, acknowledge an alert and add a note. Personnel decide whether to inspect, clear or escalate. |
| Maintenance — field personnel | Maintenance list and node detail | Read priority, location and available evidence. |
| Viewer — CDRRMO focal person | Overview, alerts and history | Read escalated Critical alerts and their history. |
| Administrator — project team | Administration | Manage accounts, registered nodes, deployments and site thresholds. Operational write privileges require an explicit role grant. |

**Open:** confirm CSV-export permissions and any overlapping roles. Restrict undecided actions at the API until resolved.

## The Monitoring Model

The classifier reports **Clear**, **Partially Blocked** or **Severely Blocked** for an assessable view. The node combines valid results with local level and a fixed 15-minute change. The ordered outcomes are **Critical**, **Warning**, **Maintenance Alert** and **Normal**. **Undetermined** means the valid inputs cannot establish a condition. Stale, offline, degraded power and faults describe device health or data age. See the [telemetry contract](../docs/telemetry-contract.md) for exact rules and examples.

| Reported condition | Intended action (Chapter 1, Table 1.1) |
|---|---|
| Normal | Continue routine monitoring of this section. |
| Maintenance Alert | Schedule inspection of visible waste and consider clearing after verification. |
| Warning | Review elevated or rising water and inspect when safe. Look for evidence before recommending clearing. |
| Critical | Notify designated barangay or disaster-management personnel immediately when delivery is possible. They decide whether to escalate or dispatch. |
| Undetermined or lost contact | Show what is missing, when the last valid observation occurred and which fault or contact issue needs review. |

## Pages and Navigation

| Destination | What the operator can learn or do | Chapter 2 |
|---|---|---|
| Sign in | Enter username and password, then reach a permitted landing screen | Figs. 2.19–2.20 |
| Overview | Check four summary tiles, locate the active site on a map, open a prioritized item | Fig. 2.21 |
| Node detail | Compare the trend with a time-stamped verification image, inspect health and alert history, acknowledge if permitted | Fig. 2.22 |
| Maintenance | Inspect sites by severity and time open, with evidence or history links and visible offline devices | Fig. 2.23 |
| History and CSV | Filter by node/deployment and time, including earlier installations | Fig. 2.19, FR-17 |
| Administration (future protected views) | Manage site configuration, nodes and accounts | Fig. 2.19, Table 2.24 |

## Core User Flows

1. An officer opens a Warning, reads the level and change, checks when the image was taken and records an acknowledgement. A high-water result alone warrants review. Clearing requires verification of an obstruction.
2. A maintenance worker opens the highest-priority permitted row and checks the site and evidence. An acknowledgement records who saw the alert. Inspection and dispatch remain human decisions.
3. On loss of contact, the dashboard shows data age and last contact. A late record goes into history under its measurement time. Relocation closes the old deployment and starts a newly calibrated one.

## Data Architecture

The node measures and classifies, the backend persists and organizes, and the dashboard renders. Each layer uses the [same contract](../docs/telemetry-contract.md). Evidence has its own capture time. Philippine time is used in the UI.

## Features In Scope

One ESP32-S3 prototype with PSRAM, a camera, waterproof ultrasonic sensor, energy monitor, solar/battery supply, persistent queue and LTE Cat-1 link. Include event evidence, adaptive sampling, device health, prioritized alerts, history, CSV and a future authenticated, role-aware website. Test multi-node support with simulations. Real-data operation includes access controls.

## Features Out of Scope

Barangay-wide simultaneous field deployment, flood forecasting, estimating hydraulic capacity, attributing a rise to waste, automatic dispatch, continuous video and audio collection. Dataset or field metrics become results only after evaluation. Site names, coordinates, accounts and readings in the wireframes are illustrative.

## Success Criteria

An operator can identify the highest-priority node and state within the paper's 30-second usability target. The prototype is evaluated against all 17 functional and 16 non-functional requirements, including classifier accuracy, sensor error, energy, data budget and delivery reliability. The [validation plan](../docs/validation-plan.md) defines evidence and acceptance.
