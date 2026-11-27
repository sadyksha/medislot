# MEDISLOT

# Frontend Design System & UI/UX Implementation Specification

**Document type:** Product Design & Frontend Engineering Specification  
**Product:** MediSlot – Multi-Tenant Clinic Management & Appointment Booking Platform  
**Design reference:** [https://dribbble.com/shots/27088713-Patient-Booking-Engagement-Dashboard](https://dribbble.com/shots/27088713-Patient-Booking-Engagement-Dashboard)  
**Frontend:** React + TypeScript  
**Styling:** Tailwind CSS with centralized design tokens  
**Component architecture:** Reusable, accessible component system  
**Design philosophy:** Premium healthcare SaaS, editorial minimalism, functional clarity.

---

# PART 1 – DESIGN VISION

## 1.1 Product identity

MediSlot is a multi-tenant clinic management platform that enables clinics to manage doctors, schedules, appointments, staff and patient bookings.

The interface must communicate:

- Trust.
- Professionalism.
- Organization.
- Healthcare credibility.
- Efficiency.
- Clarity.
- Reliability.

The product should feel like an established commercial SaaS platform rather than a student project.

## 1.2 Visual direction

Use the Dribbble reference as visual inspiration, not as a template to reproduce.

Adopt the following characteristics:

1. Minimalist healthcare-oriented design.
2. Forest-green primary color.
3. Warm white and neutral backgrounds.
4. Strong typography hierarchy.
5. Clean dashboard layouts.
6. Structured data visualization.
7. Carefully designed appointment cards.
8. Generous but controlled whitespace.
9. Subtle borders and restrained shadows.
10. Consistent interaction patterns.

Avoid generic dashboard aesthetics.

Do not use:

- Excessive gradients.
- Glassmorphism.
- Excessive rounded cards.
- Random decorative illustrations.
- Huge empty hero sections inside dashboards.
- Excessive pill-shaped elements.
- Arbitrary colored icons.
- Randomly generated charts.
- Unnecessary animations.
- The same card layout for every piece of information.

The interface must be designed around the actual workflows of clinic administrators, receptionists and doctors.

## 1.3 Brand identity

Product name: MediSlot

Suggested tagline:

"Better scheduling. Better care."

Brand personality:

- Professional.
- Approachable.
- Dependable.
- Modern.
- Calm.

The logo should be a simple, distinctive typographic wordmark with a subtle appointment/calendar-inspired symbol.

Avoid generic medical crosses as the entire brand identity.

---

# PART 2 – DESIGN TOKENS

All design tokens must be centralized.

Do not scatter arbitrary hexadecimal values throughout components.

## 2.1 Color system

The following colors establish the MediSlot identity, adapted from the design reference.

### Primary colors

| Token | Hex | Usage |
|---|---|---|
| Primary | #017C38 | Primary buttons, active navigation |
| Primary hover | #01652F | Hover state |
| Primary active | #004F25 | Pressed state |
| Primary light | #E8F5ED | Selected backgrounds |
| Primary subtle | #F1F8F3 | Subtle highlights |
| Success | #15975A | Successful operations |
| Accent | #E9ED95 | Selective highlights |

### Neutral colors

| Token | Hex | Usage |
|---|---|---|
| Background | #F6F8F6 | Application background |
| Surface | #FFFFFF | Cards and panels |
| Surface subtle | #FBFCFC | Secondary surfaces |
| Text primary | #131318 | Headings and main text |
| Text secondary | #4F4C56 | Supporting text |
| Text muted | #77777F | Secondary metadata |
| Border | #E5E9E6 | Borders |
| Border strong | #D5DDD7 | Emphasized borders |
| Disabled | #A1A1A7 | Disabled elements |

### Semantic colors

| Status | Foreground | Background |
|---|---|---|
| Success | #157347 | #E9F6EE |
| Warning | #996515 | #FFF5DD |
| Danger | #B42318 | #FEECEB |
| Information | #2563A6 | #EAF2FC |
| Pending | #986B16 | #FFF4DC |
| Neutral | #555B63 | #EFF1F2 |

Semantic colors must communicate actual states.

Do not use green for everything simply because green is the brand color.

## 2.2 Color usage rules

- Green: primary actions and positive states.
- Dark ink: main text.
- Neutral gray: secondary information.
- Lime: selective visual emphasis.
- Red: destructive actions and errors.
- Amber: pending and warning conditions.
- Blue: informational states.

Never use accent lime for large areas of text.

Never use low-contrast gray text for important information.

## 2.3 Typography

Use:

**Primary font:** Inter

**Alternative:** Geist Sans

Use one primary typeface consistently.

Typography scale:

| Style | Size | Weight | Usage |
|---|---:|---:|---|
| Display | 32px | 600 | Main dashboard welcome |
| H1 | 28px | 600 | Page titles |
| H2 | 22px | 600 | Major sections |
| H3 | 18px | 600 | Panel headings |
| H4 | 16px | 600 | Card headings |
| Body | 14px | 400 | Standard content |
| Body strong | 14px | 500 | Important labels |
| Small | 13px | 400 | Supporting content |
| Caption | 12px | 400 | Metadata |
| Micro | 11px | 500 | Compact labels |

Rules:

- Avoid oversized typography in administrative dashboards.
- Use sentence case.
- Avoid excessive bold text.
- Maintain readable line heights.
- Use tabular numbers for dates, financial values and appointment times where appropriate.

## 2.4 Spacing system

Use a 4px base spacing system.

| Token | Value |
|---|---:|
| space-1 | 4px |
| space-2 | 8px |
| space-3 | 12px |
| space-4 | 16px |
| space-5 | 20px |
| space-6 | 24px |
| space-8 | 32px |
| space-10 | 40px |
| space-12 | 48px |
| space-16 | 64px |

Avoid arbitrary spacing values.

## 2.5 Border radius

| Token | Value | Usage |
|---|---:|---|
| radius-sm | 4px | Small controls |
| radius-md | 7px | Inputs and buttons |
| radius-lg | 10px | Cards |
| radius-xl | 14px | Major panels |
| radius-2xl | 18px | Special sections |
| radius-full | 999px | Avatars and status indicators |

Do not make every element pill-shaped.

## 2.6 Shadows

Keep shadows subtle.

- Shadow-sm: subtle separation.
- Shadow-md: dropdowns and popovers.
- Shadow-lg: modal overlays only.

Prefer borders over shadows for ordinary cards.

## 2.7 Iconography

Use Lucide React.

Rules:

- Default size: 18px.
- Sidebar icons: 19–20px.
- Small action icons: 16px.
- Large empty-state icons: 32px.
- Use consistent stroke widths.
- Never mix multiple icon libraries.

Icons must communicate meaning. Avoid decorative icons that add no information.

---

# PART 3 – APPLICATION STRUCTURE

MediSlot consists of three distinct frontend experiences.

1. Clinic administration application.
2. Doctor workspace.
3. Public patient booking application.

These experiences should share the design language but have different navigation and information density.

## 3.1 Clinic administration layout

The primary dashboard should use:

- Fixed or sticky sidebar.
- Top navigation header.
- Main content area.
- Optional contextual right panel.
- Responsive mobile navigation.

### Desktop layout

Recommended dimensions:

| Element | Dimension |
|---|---|
| Sidebar | 248px |
| Collapsed sidebar | 72px |
| Header | 64px |
| Main content padding | 28–32px |
| Main content maximum width | 1600px |
| Right contextual panel | 300–340px |

Use a flexible layout rather than hardcoded page widths.

### Sidebar structure

**Workspace section**

- Clinic logo.
- Clinic name.
- Branch selector if applicable.

**Main navigation**

- Overview
- Appointments
- Calendar
- Patients
- Doctors
- Departments

**Management**

- Doctor schedules
- Availability & blocked time
- Doctor attendance
- Invoices & earnings
- Staff & roles
- Public booking page

**Insights**

- Reports & analytics

**System**

- Notifications
- Audit log
- Settings
- Help & support

**Bottom area**

- User avatar.
- User name.
- User role.
- Account menu.
- Logout.

Navigation should support:

- Active state.
- Hover state.
- Collapsed state.
- Tooltips.
- Mobile drawer.
- Permission-based visibility.

Do not expose navigation options that the logged-in user is not authorized to access.

## 3.2 Header

Header should include:

Left:

- Breadcrumbs.
- Current page title where appropriate.

Right:

- Search.
- Notification icon.
- Quick actions where relevant.
- User profile menu.

Avoid placing too many actions in the header.

## 3.3 Main content area

Every page should follow a consistent hierarchy:

1. Breadcrumb.
2. Page heading.
3. Short description where useful.
4. Primary action.
5. Filters or contextual controls.
6. Main content.
7. Supporting information.

Do not repeat page titles in multiple places.

---

# PART 4 – PAGE-BY-PAGE DESIGN SPECIFICATION

## 4.1 Authentication

Pages:

- Login.
- Registration.
- Forgot password.
- Password reset.
- Email verification.
- OTP verification.

Design direction:

A two-column desktop layout.

Left:

- Brand identity.
- Short product statement.
- A restrained visual or product screenshot.

Right:

- Authentication form.

On mobile, use a single-column layout.

Forms must include:

- Clear labels.
- Appropriate input types.
- Validation messages.
- Password visibility control.
- Loading states.
- Error states.
- Disabled submit states.
- Accessible keyboard interaction.

Do not use placeholder text as the only input label.

## 4.2 Clinic onboarding

Build a guided onboarding flow.

Step 1: Clinic information.

- Clinic name.
- Clinic type.
- Contact email.
- Contact phone.
- Address.
- Timezone.

Step 2: Clinic configuration.

- Operating days.
- Operating hours.
- Appointment defaults.
- Booking policies.

Step 3: Administrator information.

- Name.
- Email.
- Password.

Step 4: Confirmation.

Show a summary before completing setup.

Use a visible progress indicator.

Do not make onboarding one extremely long form.

## 4.3 Overview dashboard

This should be the strongest visual page.

Design objective:

Allow a clinic administrator to understand the current state of clinic operations within a few seconds.

### Page header

Title: Overview

Subtitle: A concise operational summary for the selected clinic and date.

Date selector:

- Today.
- This week.
- This month.
- Custom range.

Primary action:

- Create appointment.

### KPI section

Use four to five KPI components.

1. Today's appointments.
2. Today's earnings (clinic daily revenue).
3. Confirmed appointments.
4. Pending appointments.
5. Cancelled appointments.

Each KPI should include:

- Label.
- Main value.
- Optional comparison with previous period.
- Small contextual indicator.
- Appropriate visual treatment.

Do not invent fake growth percentages.

Only show percentage comparisons when actual comparable historical data exists.

### Main dashboard content

Recommended layout:

Left section:

- Appointment activity chart.
- Upcoming appointments.
- Appointment status distribution.

Right section:

- Today's doctor availability.
- Quick actions.
- Important notifications.

### Dashboard charts

Use restrained chart styling.

Recommended:

- Appointment trends: line or area chart.
- Appointment status: compact donut chart.
- Appointment distribution: bar chart.

Chart requirements:

- Proper axes.
- Clear legends.
- Tooltips.
- Empty states.
- Responsive behavior.
- Accessible data alternatives.

Do not use decorative charts without meaningful data.

### Upcoming appointments table

Columns:

- Patient.
- Doctor.
- Department.
- Date and time.
- Status.
- Actions.

Patient information should be displayed according to the logged-in user's permissions.

Provide filters for:

- Date.
- Doctor.
- Status.
- Department.

## 4.4 Appointment management

This is one of the most important pages.

Provide two views:

1. List view.
2. Calendar view.

### Appointment list

Include:

- Search.
- Date filters.
- Doctor filter.
- Status filter.
- Department filter.
- Pagination.
- Sorting.

Table columns:

- Booking reference.
- Patient.
- Doctor.
- Appointment date.
- Time.
- Status.
- Created at.
- Actions.

Actions:

- View.
- Confirm.
- Cancel.
- Reschedule.
- Mark completed.
- Mark no-show.

Only show actions allowed for the appointment's current state and the user's permissions.

### Appointment details drawer

Clicking an appointment should open a contextual detail panel.

Display:

- Booking reference.
- Patient details.
- Doctor details.
- Department.
- Appointment date and time.
- Appointment status.
- Booking source.
- Created date.
- Relevant notes.
- Appointment history.

Provide actions according to permissions.

Use a confirmation dialog for destructive actions.

## 4.5 Calendar and scheduling

This page requires special attention.

The calendar must be designed for operational use, not simply visual appearance.

Provide:

- Day view.
- Week view.
- Optional month overview.
- Doctor filter.
- Department filter.
- Date navigation.

### Calendar structure

Desktop:

- Time axis on the left.
- Doctor columns or filtered doctor lanes.
- Appointment blocks positioned according to time.
- Current-time indicator.
- Scrollable working hours.

Appointment blocks must show:

- Patient name or privacy-safe identifier.
- Start time.
- End time.
- Appointment status.
- Doctor or service information where relevant.

Use status indicators consistently.

### Calendar interactions

Support:

- Selecting an available time.
- Creating an appointment.
- Viewing an appointment.
- Moving appointments where permitted.
- Blocking time.
- Unblocking time.
- Navigating dates.
- Filtering doctors.

Drag-and-drop must never silently modify an appointment.

Require appropriate confirmation and show the result of the operation.

### Conflict indicators

Display clear visual feedback for:

- Doctor unavailable.
- Existing appointment.
- Blocked period.
- Clinic closed.
- Scheduling conflict.

Never communicate conflicts using color alone.

## 4.6 Doctor management

Doctor listing page:

- Doctor profile.
- Department.
- Specialization.
- Consultation fee.
- Contact information.
- Working & attendance status today.
- Today's appointments.
- Actions.

Doctor profile page:

Sections:

1. Personal and professional information (including consultation fee and doctor portal credentials).
2. Department assignment.
3. Weekly schedule.
4. Date-specific exceptions.
5. Appointment history.
6. Leave, blocked periods, and attendance log.

Doctor profile should use a clean information hierarchy.

Avoid presenting every field as a separate card.

## 4.7 Doctor schedule management

This is a core MediSlot feature.

Create a dedicated scheduling interface.

### Weekly schedule editor

Display Monday through Sunday.

Each day should support:

- Enable/disable working day.
- Start time.
- End time.
- Multiple working intervals.
- Appointment duration.
- Buffer time.
- Save changes.

Example:

Monday:

- 09:00–13:00
- 14:00–17:00
- 30-minute appointments.

Tuesday:

- 09:00–15:00
- 20-minute appointments.

Support copying a schedule from one day to another.

Provide clear unsaved-change feedback.

### Date-specific exceptions

A separate section should allow:

- Full-day leave.
- Partial-day leave.
- Blocked time.
- Emergency unavailability.
- Temporary schedule changes.

Each exception should have:

- Date.
- Start time.
- End time.
- Reason.
- Created by.
- Creation timestamp.

### Blocking workflow

The administrator selects:

1. Doctor.
2. Date.
3. Start time.
4. End time.
5. Reason.

Before confirming, display any existing appointments that overlap the requested block.

Do not silently cancel appointments.

If the block conflicts with existing bookings, require an explicit resolution workflow.

### Unblocking workflow

Display blocked periods.

Allow authorized users to remove a block.

After unblocking, availability should be recalculated using the doctor's recurring schedule, other exceptions and existing appointments.

Do not assume that unblocking automatically makes every minute available.

## 4.8 Patient management

Patient listing:

- Patient name.
- Phone.
- Email.
- Appointment count.
- Last appointment.
- Registration date.

Patient profile:

- Basic contact details.
- Upcoming appointments.
- Previous appointments.
- Appointment history.
- Communication preferences.

Do not introduce unnecessary medical records functionality.

Patient data must only be accessible to authorized clinic personnel.

## 4.9 Public booking experience

This is a separate, public-facing application.

It must not look like the administration dashboard.

The patient experience should feel welcoming, simple and trustworthy.

### Public booking URL

Examples:

- `/kathmandu-health`
- `/kathmandu-health/dr/sharma`

Support both clinic-wide and doctor-specific booking links.

### Public page structure

Header:

- Clinic logo.
- Clinic name.
- Contact details.
- Location.

Main section:

1. Welcome message.
2. Clinic information.
3. Department selection.
4. Doctor selection.
5. Available dates.
6. Available time slots.
7. Booking form.
8. Booking confirmation.

### Booking process

Step 1: Select department or doctor.

Step 2: Select date.

Step 3: Display available slots.

Step 4: Select appointment time.

Step 5: Enter patient details.

Required fields:

- Full name.
- Email or phone number according to booking policy.

Optional fields:

- Additional booking note, with appropriate privacy safeguards.

Step 6: Confirm booking.

Step 7: Show confirmation.

The confirmation page must include:

- Booking reference.
- Clinic name.
- Doctor.
- Date.
- Time.
- Patient information summary.
- Downloadable PDF confirmation slip.
- Cancellation/rescheduling instructions.
- Add-to-calendar option if supported.

### Booking status lookup

Create a separate page or modal.

Ask the patient for email or phone number.

Send OTP verification before revealing appointment information.

After successful verification, display relevant bookings and allow the patient to:

- Download their PDF booking slip.
- Reschedule to another available slot.
- Cancel the appointment (with confirmation dialog).

Do not reveal whether arbitrary phone numbers or emails have existing appointments through unauthenticated lookup responses.

### AI booking assistant

Provide an optional floating booking assistant widget on the public booking page.

Design requirements:

- Non-intrusive launcher button in the bottom corner.
- Clear greeting explaining what it can help with (doctors, slots, booking).
- Visible privacy/consent notice before submitting personal details.
- Clean message bubbles, typing indicator, and graceful error fallback.

### Public booking design rules

- Mobile-first.
- Minimal distractions.
- Large touch targets.
- Clear progress indicator.
- Simple forms.
- Strong confirmation feedback.
- Clear unavailable-slot explanations.
- Accessible color contrast.

The public booking flow must remain usable on small mobile screens.

## 4.10 Invoicing and daily earnings (Clinic Admin)

Provide a dedicated invoicing and earnings view for clinic operations.

Include:

- Summary strip showing today's total earnings, weekly earnings, paid invoices, and unpaid invoices (formatted in the clinic's configured currency).
- Filterable invoice table by date, doctor, payment status (unpaid, paid, refunded), and payment method (cash, card, bank transfer).
- Create/generate invoice action from a completed or confirmed appointment using the doctor's consultation fee plus optional additional charges.
- One-click PDF receipt download and payment status update.
- Per-doctor daily earnings breakdown.

## 4.11 Doctor portal and geolocation attendance (Doctor)

Provide a focused, clutter-free portal exclusively for logged-in doctors.

Include:

- **Personal schedule & appointments:** Today's queue and upcoming appointments scoped strictly to the logged-in doctor, with quick status transitions (arrived, in session, completed).
- **Geolocation check-in / check-out card:** Prominent daily attendance card showing current shift status (not checked in, checked in, checked out), check-in time, and clinic geofence verification feedback.
- **Privacy & consent UX:** Clearly inform the doctor that location is requested only at check-in and check-out (never tracked continuously). Provide clear error states if GPS permission is denied or the doctor is outside the clinic's allowed radius.
- **Personal attendance history:** Clean table of past attendance records (present, late, absent) with check-in and check-out timestamps.

## 4.12 Doctor attendance monitoring and clinic settings (Clinic Admin)

Attendance monitoring page:

- Daily and monthly attendance table across all clinic doctors showing status (present, late, absent), check-in/check-out times, and geofence verification badge.
- Audited manual override modal allowing Clinic Admins to correct attendance in edge cases (e.g., indoor GPS failure) with a mandatory reason.

Clinic settings page:

- Clinic profile, shareable booking link, contact info, timezone, working days, currency, and custom brand theme colors.
- **Attendance geofence configuration:** Clinic latitude/longitude (with "Use current location" helper) and allowed check-in radius in meters.

## 4.13 Super Admin portal

Provide a dedicated platform administration shell for Super Admins.

Include:

- Platform KPI strip (total clinics, active, demo, blocked).
- Clinic directory table with clinic name, slug, assigned admin, doctor/booking counts, status toggle (demo, active, blocked), and delete confirmation.
- Onboard new clinic drawer/form creating the clinic and its initial Clinic Admin account in one step.

---

# PART 5 – REUSABLE COMPONENT LIBRARY

Build a reusable design system rather than styling each page independently.

## 5.1 Buttons

Variants:

- Primary.
- Secondary.
- Outline.
- Ghost.
- Destructive.
- Link.

Sizes:

- Small: 32px.
- Medium: 38px.
- Large: 44px.

Each button must support:

- Default.
- Hover.
- Active.
- Focus-visible.
- Disabled.
- Loading.

Avoid excessive button variations.

## 5.2 Form components

Implement:

- Text input.
- Email input.
- Phone input.
- Password input.
- Search input.
- Textarea.
- Select.
- Multi-select.
- Date picker.
- Time picker.
- Date range picker.
- Checkbox.
- Radio group.
- Switch.

All fields should have:

- Label.
- Optional helper text.
- Required indicator.
- Validation message.
- Disabled state.
- Error state.

## 5.3 Data components

Implement:

- Data table.
- Pagination.
- Sortable column.
- Filter bar.
- Search bar.
- Empty state.
- Loading skeleton.
- Error state.
- Status badge.
- Avatar.
- Doctor profile summary.
- Patient profile summary.

## 5.4 Appointment components

Build dedicated components:

- AppointmentCard.
- AppointmentRow.
- AppointmentStatusBadge.
- AppointmentDetailsPanel.
- AppointmentCalendarBlock.
- AppointmentTimeline.
- AppointmentForm.
- BookingConfirmation.
- AppointmentFilters.

These components should share consistent appointment status and interaction logic.

## 5.5 Scheduling components

Build:

- WeeklyScheduleEditor.
- DayScheduleRow.
- TimeRangeInput.
- AvailabilityCalendar.
- BlockTimeDialog.
- UnblockTimeDialog.
- ScheduleExceptionCard.
- DoctorAvailabilityIndicator.
- SlotSelector.

Scheduling logic should remain in dedicated business/domain modules, not be embedded inside visual components.

## 5.6 Feedback components

Implement:

- Toast.
- Alert.
- Confirmation dialog.
- Modal.
- Drawer.
- Tooltip.
- Popover.
- Dropdown menu.
- Inline validation message.

Feedback must be consistent across the application.

## 5.7 Attendance, invoicing, and assistant components

Build:

- GeolocationCheckInCard.
- AttendanceStatusBadge.
- GeofenceStatusIndicator.
- InvoiceSummaryCard.
- PaymentStatusBadge.
- ReceiptPdfButton.
- BookingAssistantWidget.

---

# PART 6 – INTERACTION DESIGN

Every interactive element must perform a real action.

Do not create decorative controls that look functional but do nothing.

## 6.1 Interaction principles

- Provide immediate visual feedback.
- Preserve user input when requests fail.
- Prevent accidental destructive operations.
- Show meaningful success and failure messages.
- Avoid unnecessary page reloads.
- Maintain clear loading indicators.
- Prevent duplicate submissions.
- Confirm operations that affect existing appointments.

## 6.2 Loading states

Every asynchronous page or component must have an appropriate loading state.

Use skeletons for content-heavy sections.

Use button-level loading indicators for submissions.

Avoid full-screen spinners unless the operation genuinely blocks the whole experience.

## 6.3 Empty states

Design meaningful empty states for:

- No appointments.
- No doctors.
- No patients.
- No schedules.
- No available slots.
- No notifications.
- No search results.

Every empty state should explain what happened and, where appropriate, provide a next action.

## 6.4 Error states

Handle:

- Network failure.
- Unauthorized access.
- Expired session.
- Validation failure.
- Booking conflict.
- Slot no longer available.
- Server error.
- Rate limiting.

Do not show raw backend error messages to users.

Translate technical errors into actionable messages.

---

# PART 7 – RESPONSIVE DESIGN

Use three main breakpoints.

| Device | Width |
|---|---|
| Mobile | Below 640px |
| Tablet | 640–1023px |
| Desktop | 1024px and above |

### Desktop

- Full sidebar.
- Multi-column dashboard.
- Full appointment tables.
- Advanced calendar views.

### Tablet

- Collapsible sidebar.
- Reduced column counts.
- Scrollable tables when necessary.
- Adaptive dashboard layout.

### Mobile

- Drawer or bottom navigation where appropriate.
- Single-column content.
- Full-width forms.
- Touch-friendly controls.
- Compact appointment cards.
- Simplified calendar interactions.

Do not merely shrink the desktop layout.

Design mobile-specific interaction patterns.

The public booking page must receive particularly strong mobile optimization because patients will primarily access it through shared social media and messaging links.

---

# PART 8 – ACCESSIBILITY

Target WCAG 2.2 AA where practical.

Requirements:

- Semantic HTML.
- Keyboard navigation.
- Visible focus indicators.
- Accessible form labels.
- Appropriate ARIA attributes.
- Sufficient color contrast.
- Screen-reader-friendly status messages.
- Keyboard-accessible dialogs.
- Accessible tables.
- Reduced-motion support.
- Do not rely on color alone to indicate status.

Calendar interactions must have an accessible alternative to drag-and-drop.

---





---

# PART 9 – DESIGN QUALITY CONTROL

Before accepting any page, evaluate it against these standards.

### Visual quality

- Is the visual hierarchy clear?
- Does the page have appropriate information density?
- Are margins and spacing consistent?
- Are typography sizes consistent?
- Are colors used meaningfully?
- Are cards used only where they provide value?
- Does the page look like part of the same product?
- Does it avoid generic AI-generated dashboard patterns?

### Functional quality

- Does every button work?
- Do filters actually filter data?
- Does search work?
- Are forms validated?
- Are loading states implemented?
- Are error states handled?
- Are dialogs accessible?
- Does the page integrate with real APIs?

### Responsive quality

- Does it work on mobile?
- Does it work on tablet?
- Are tables usable?
- Are forms usable?
- Is navigation accessible?

### Accessibility

- Are keyboard interactions supported?
- Are inputs labelled?
- Are contrast requirements met?
- Are focus states visible?
- Are status messages accessible?

---

# PART 11 – ANTI-AI-SLOP DESIGN RULES

These are mandatory.

The frontend must not look like an application generated from a generic SaaS dashboard prompt.

Avoid the following patterns:

1. Every page having four identical KPI cards.
2. Excessive use of rounded white cards on gray backgrounds.
3. Gradient backgrounds without functional justification.
4. Random pastel colors.
5. Excessive use of colored badges.
6. Unnecessary charts.
7. Large decorative icons.
8. Identical layouts across unrelated pages.
9. Randomly generated patient avatars.
10. Generic placeholder data in production screens.
11. Excessive whitespace that reduces information density.
12. Overuse of modals for simple interactions.
13. Decorative sidebar elements.
14. Excessive animations.
15. Inconsistent button placement.
16. Repeated page titles and descriptions.
17. Fake analytics and misleading percentages.

Instead:

- Design around actual user workflows.
- Use tables when users need to compare records.
- Use calendars when users need to understand time.
- Use timelines when users need chronological information.
- Use forms when users need to configure something.
- Use dashboards when users need operational summaries.
- Use drawers for contextual details.
- Use modals for focused decisions.

Every design decision must have a reason.

---

# PART 12 – IMPLEMENTATION ORDER

Do not attempt to build the entire frontend at once.

Implement in the following sequence.

### Phase 1 – Foundation

- Design tokens.
- Typography.
- Icon system.
- Button system.
- Form controls.
- Layout primitives.
- Navigation.
- Responsive foundations.

Deliverable: reusable design system.

### Phase 2 – Authentication and onboarding

- Login.
- Registration.
- Forgot password.
- Clinic onboarding.
- Tenant context.

Deliverable: functional clinic onboarding and authentication experience.

### Phase 3 – Clinic dashboard

- Overview.
- KPI components.
- Charts.
- Upcoming appointments.
- Doctor availability.

Deliverable: operational dashboard.

### Phase 4 – Doctors and scheduling

- Doctor listing.
- Doctor profile.
- Weekly schedule editor.
- Date exceptions.
- Block/unblock workflows.

Deliverable: complete scheduling interface.

### Phase 5 – Appointment management

- Appointment list.
- Calendar.
- Appointment details.
- Cancellation.
- Rescheduling.
- Status management.

Deliverable: clinic appointment operations.

### Phase 6 – Public booking

- Clinic booking page.
- Doctor booking page.
- Department selection.
- Slot selection.
- Patient form.
- Confirmation & PDF slip download.
- OTP booking lookup, self-reschedule, and self-cancel.
- AI booking assistant widget.

Deliverable: complete public patient booking journey.

### Phase 7 – Invoicing, Doctor Portal, Attendance & Super Admin

- Consultation invoicing, PDF receipts, and daily clinic earnings dashboard.
- Doctor Portal (personal appointments & geolocation-verified check-in/check-out).
- Clinic Admin attendance monitoring and geofence settings.
- Super Admin clinic onboarding and status management portal.

Deliverable: complete multi-role clinic operations platform.

### Phase 8 – Final quality

- Responsive testing.
- Accessibility.
- Empty states.
- Error states.
- Performance.
- Visual consistency.
- End-to-end tests.

Deliverable: production-quality frontend.

---

# PART 13 – DEFINITION OF DONE

A page is not considered complete simply because it looks attractive.

Every page must satisfy:

- [ ] Follows MediSlot design tokens.
- [ ] Uses reusable components.
- [ ] Uses real backend data where integration is available.
- [ ] Has loading states.
- [ ] Has empty states.
- [ ] Has error states.
- [ ] Supports responsive layouts.
- [ ] Supports keyboard interaction.
- [ ] Has working controls.
- [ ] Has appropriate validation.
- [ ] Respects authorization.
- [ ] Has no fake analytics or misleading information.
- [ ] Has been visually reviewed.
- [ ] Has been tested against its expected workflow.

---

# PART 14 – FINAL INSTRUCTIONS TO THE FRONTEND DEVELOPMENT AGENT

You are implementing MediSlot, a real multi-tenant clinic management and public appointment booking platform.

Before writing or modifying frontend code:

1. Inspect the existing repository.
2. Understand the current framework and architecture.
3. Inspect installed UI/UX design skills.
4. Inspect existing reusable components.
5. Inspect backend API contracts.
6. Understand authentication and tenant resolution.
7. Identify existing functionality that must be preserved.
8. Identify incomplete pages and inconsistent styling.

Do not rewrite the application unnecessarily.

Do not replace working business logic with mock functionality.

Do not invent API endpoints or backend capabilities.

If an API is unavailable, clearly identify the missing contract and use a controlled development mock only when necessary.

### Design execution

Start by establishing the design tokens and foundational components.

Then implement each page using the page specifications above.

Before implementing a page, determine:

- Who uses it?
- What task are they performing?
- What information do they need?
- What actions are available?
- What happens when the action succeeds?
- What happens when it fails?
- What permissions are required?

Use these answers to make design decisions.

### Quality expectation

The final product should look like a polished, commercially viable healthcare SaaS platform.

It should be visually inspired by the supplied Dribbble reference while maintaining its own brand identity.

Prioritize:

1. Functional correctness.
2. Usability.
3. Visual consistency.
4. Accessibility.
5. Responsive behavior.
6. Maintainability.

Do not sacrifice usability for visual effects.

Do not sacrifice architectural quality for implementation speed.

Do not claim a feature is complete until it has been implemented and verified.

**Final objective: Build MediSlot as a cohesive, professional healthcare SaaS product with a carefully designed administration experience, doctor workspace and patient booking experience.**