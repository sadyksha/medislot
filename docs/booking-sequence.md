# MediSlot — Booking sequence diagram

**Diagram file:** [`booking-sequence.drawio`](./booking-sequence.drawio)

### Open correctly (avoids the `atob` error)

Do **not** use Insert → Advanced → Mermaid / PlantUML / From Text.

1. Go to [app.diagrams.net](https://app.diagrams.net/)
2. **File → Open from → Device…**
3. Choose `docs/booking-sequence.drawio`
4. Or drag the file onto an empty diagrams.net tab

Then **File → Export as → PNG** for the report.

Matches the Mermaid sequence in `docs/final-report.md` (Patient books a slot).

## Participants

| Lifeline | Role |
|---|---|
| Patient browser | Public user submitting the 5-step booking form |
| Web app | React / Vite front end |
| NestJS API | `POST /api/public/:slug/bookings` |
| MySQL | Transaction + doctor-row lock + unique slot constraint |

## Message flow

1. Patient → Web: Submit slot and details  
2. Web → API: `POST /api/public/:slug/bookings`  
3. API → MySQL: `BEGIN` + lock doctor row (`FOR UPDATE`)  
4. API → MySQL: Insert booking if slot free  
5. MySQL → API: Commit or unique conflict  
6. API → Web: Reference or error (`201` / `409`)  
7. Web → Patient: Confirmation screen  

## Export for report

1. Open `docs/booking-sequence.drawio` in diagrams.net  
2. **File → Export as → PNG** (2× or 3× scale)  
3. Paste as the booking sequence figure in the design section of the report  
