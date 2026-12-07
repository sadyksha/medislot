# MediSlot — Use Case Diagram

**Diagram file:** [`usecase-diagram.drawio`](./usecase-diagram.drawio)

Open via **File → Open from → Device…** (or drag the file onto the tab). Do **not** use Insert → Advanced → From Text / Mermaid — that causes the `atob` decode error. Export **PNG** or **SVG** for the report.

---

## How to use in the report

1. Open `docs/usecase-diagram.drawio` in diagrams.net (draw.io).
2. Adjust layout if needed (File → Page setup → landscape A4 works well).
3. **File → Export as → PNG** (transparent background optional; 2× or 3× scale).
4. Insert as **Figure: Use case overview** in the technical report (§ Requirements / Design).

The diagram is intentionally **report-sized**: 4 actors, 1 system boundary, 11 use cases (not every low-level CRUD). Detailed criteria stay in `docs/test-plan.md`.

---

## Actors

| Actor | Role |
|---|---|
| **Super Admin** | Onboard clinics; set demo / active / blocked |
| **Clinic Admin** | Configure clinic, doctors, schedules; bookings; attendance; invoices; audit |
| **Doctor** | Own queue, visit progress, geofenced check-in / out |
| **Patient (public)** | Book without an account; manage by booking reference; PDF slip; AI assistant |

---

## Use cases on the diagram

| Oval | Actor | Notes |
|---|---|---|
| Onboard / block clinic | Super Admin | Lifecycle of tenant clinics |
| Configure clinic, doctors & schedules | Clinic Admin | Settings, departments, weekly hours, overrides |
| Manage bookings & master calendar | Clinic Admin | List, walk-in, status, calendar |
| Invoices, earnings & audit trail | Clinic Admin | Money + accountability |
| Monitor doctor attendance | Clinic Admin | Geofence status, overrides |
| View own queue & progress visits | Doctor | Doctor portal |
| Geofenced check-in / check-out | Doctor | Server-side Haversine radius check |
| Book appointment (5-step public flow) | Patient | No account; concurrency-safe |
| View / reschedule / cancel by reference | Patient | Booking reference as ownership proof |
| Download PDF slip | Patient | «extend» booking |
| Ask AI booking assistant | Patient | «extend» booking (tool calling) |

---

## Relationships

- **Solid lines** — actor participates in the use case.
- **«extend»** (dashed) — PDF slip and AI assistant optionally extend the core book flow.

Cross-cutting (not drawn as extra ovals): tenant isolation (`clinic_id` / `404`), RBAC, three-layer double-booking prevention.

---

## Colour key

| Colour | Actor package |
|---|---|
| Blue | Super Admin |
| Green | Clinic Admin |
| Orange | Doctor |
| Purple | Patient |
