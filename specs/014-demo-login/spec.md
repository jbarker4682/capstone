# Feature Specification: Demo Login with Persona Users

**Feature Branch**: `014-demo-login`

**Created**: 2026-11-20

**Status**: Draft

**Input**: Spec 014 (`#93`, `#122`): Three predefined persona users (CEO, Business Manager, Auditor) for the 12-1 live demo, with sign-in in the web host, authenticated identity enforcement in the chat service, per-persona sample data showing row-level isolation, and read-only cross-user access for the Auditor.

## Terms *(mandatory)*

- **Persona user:** a predefined demo user standing for a business role: CEO, Business Manager, or Auditor.
- **Role:** a system classification on a user that drives access rules (for example, standard member vs. auditor vs. system account).
- **Title:** a human-readable business label for a user (for example, CEO, Business Manager, Auditor).
- **Row-level isolation:** restricting data reads and writes so a standard user sees and modifies only their own records.
- **Auditor:** the read-only persona permitted to view all users' records and change history without modifying any data.
- **Managed login:** the external identity provider's hosted sign-in and sign-out pages used to authenticate visitors without storing passwords in the application database.
- **Hand-off, critique, soft delete:** see [docs/glossary.md](../../docs/glossary.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in and sign out as a demo persona (Priority: P1)

A demo visitor opens the hosted application, sees that they are not signed in, and signs in using one of the three predefined persona accounts (CEO, Business Manager, or Auditor) with credentials provided by the demo owner. Once signed in, the application header displays who is signed in (their first and last name, login, and title) and provides a way to sign out. Signing out clears the visitor's session both in the application and at the identity provider so another persona can sign in cleanly.

**Why this priority**: Authentication is the entry gate for the live demo and a prerequisite for turning on live AI model calls safely.

**Independent Test**: A visitor can navigate to the hosted site, sign in as a persona, see their persona identity in the header, and sign out so that a subsequent visit requires signing in again.

**Acceptance Scenarios**:

1. **Given** an unauthenticated visitor on the hosted site, **When** they open the application, **Then** they are prompted to sign in (no protected data or chat actions are accessible until they authenticate).
2. **Given** an unauthenticated visitor on the sign-in page, **When** they enter valid credentials for one of the three personas (CEO, Business Manager, or Auditor), **Then** they are returned to the application as that signed-in persona and see their name and title in the header.
3. **Given** a signed-in visitor, **When** they choose to sign out, **Then** their session is cleared in both the application and the identity provider, and they are returned to an unauthenticated state.
4. **Given** an unauthenticated visitor on the hosted site, **When** health checks or browser telemetry are sent, **Then** those operational endpoints continue to work without requiring sign-in.

---

### User Story 2 - Enforced identity and row-level data isolation (Priority: P1)

When a signed-in CEO or Business Manager uses the chat assistant or views their data and conversations, the system derives their identity from their verified session rather than a static server default. Each standard persona sees, creates, updates, and soft-deletes only their own expenses and conversations, never another persona's rows. Unauthenticated requests to protected data or chat endpoints are rejected.

**Why this priority**: Demonstrating true multi-user row-level isolation is a core security and compliance requirement for the demo.

**Independent Test**: Signing in as CEO shows only CEO's expenses and conversations; signing out and signing in as Business Manager shows only Business Manager's distinct expenses and conversations; unauthenticated API calls to protected routes receive an unauthorized response.

**Acceptance Scenarios**:

1. **Given** a signed-in CEO, **When** they ask the chat assistant for their expenses or list their conversations, **Then** only records owned by the CEO are returned.
2. **Given** a signed-in Business Manager, **When** they ask the chat assistant for their expenses or list their conversations, **Then** only records owned by the Business Manager are returned, and none of the CEO's records appear.
3. **Given** a signed-in CEO or Business Manager, **When** they add, update, or soft-delete an expense, **Then** the change is recorded with their user identity and is visible only to them (and to the Auditor).
4. **Given** an unauthenticated request (or a request with an invalid, expired, or wrong-purpose token) to any protected chat or data route, **When** the server handles the request, **Then** it rejects the request as unauthorized before reading or writing any user data.
5. **Given** a local development or isolated test environment where hosted sign-in is not configured, **When** the application runs locally with the local sign-in mode set explicitly, **Then** it continues to operate as the configured local user identity, with that user's role, without blocking developer workflows.

---

### User Story 3 - Auditor read-only cross-user access (Priority: P2)

A visitor signed in as the Auditor persona can inspect expenses and change history across all users through the chat assistant and history views, while being prevented from creating, updating, or soft-deleting any business records.

**Why this priority**: Showcases enterprise auditability and separation of duties (read-all audit visibility vs. write-own operational access) on top of the core login and isolation flow.

**Independent Test**: Signing in as Auditor returns expenses and change history owned by both CEO and Business Manager; attempting a write action (such as adding, editing, or deleting an expense) as Auditor is refused with a clear read-only message.

**Acceptance Scenarios**:

1. **Given** a signed-in Auditor, **When** they query expenses or view row change history, **Then** records and change history across all users (including CEO and Business Manager) are returned.
2. **Given** a signed-in Auditor, **When** they attempt to create, update, or soft-delete an expense (via chat tools or action endpoints), **Then** the system refuses the write operation and returns a clear read-only refusal without modifying data.

---

### User Story 4 - Per-persona sample data seeding and reset (Priority: P3)

The database contains the three predefined persona definitions (login name, first and last name, display name, role, and title) and distinct seeded sample expense sets for the CEO and Business Manager. Operators can seed or reset sample data per persona (or across demo personas) using soft-delete-based reset so audit history is preserved.

**Why this priority**: Distinct sample data per persona makes row-level isolation and cross-user audit views immediately obvious in a live demo without manual data entry.

**Independent Test**: Running the seed process populates distinct sample expenses for CEO and Business Manager; running reset soft-deletes existing live rows for the target persona(s) and re-inserts fresh samples while preserving change history.

**Acceptance Scenarios**:

1. **Given** a newly installed or empty demo database, **When** seeding runs, **Then** CEO and Business Manager each receive a distinct set of sample expenses owned by their respective user identities, while Auditor owns no sample expenses.
2. **Given** a demo environment where a persona's sample expenses have been modified, **When** a reset runs for that persona (or all demo personas), **Then** their existing live expenses are soft-deleted (preserving change history) and fresh sample expenses are inserted.

---

### Edge Cases

- **Expired or tampered session**: If a visitor's session expires or their token is invalid, protected requests return an unauthorized error and the UI prompts the visitor to sign in again without crashing or leaking data.
- **Failed sign-in lockout**: After 5 consecutive failed sign-in attempts, the identity provider temporarily locks out the account (starting at 1 second and doubling up to ~15 minutes); the application documents this as a known limitation and surfaces clear sign-in error guidance.
- **Password change / self-service prevention**: Visitors using demo persona credentials cannot self-register new accounts, reset passwords via forgot-password links, or change persona passwords through public client flows.
- **Missing identity mapping**: If an authenticated token's login identifier does not match an active user in the application database, the request is rejected as unauthorized.
- **Local vs. hosted mode**: The backend's sign-in mode is always set explicitly; when it is unset or unknown, the backend refuses to start rather than falling back to a local user. In local mode (local dev / automated non-auth tests), hosted sign-in configuration is absent, the host does not force external login, and the backend acts as the configured local user identity with that user's role. Hosted mode never falls back to a local user.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST define three predefined persona users in the identity data model—CEO, Business Manager, and Auditor—each with a unique login identifier, first and last name, display name, role, and title.
- **FR-002**: System MUST separate user roles (which govern access rules, such as standard member, auditor, and system account) from user titles (which serve as human-readable business labels).
- **FR-003**: System MUST NOT store passwords or password hashes in the application database; persona credentials MUST be managed exclusively by the external identity provider, and operators MUST provision persona accounts via a dedicated administrative command without committing passwords to source control.
- **FR-004**: Hosted web application MUST allow visitors to sign in as any of the three predefined personas via the identity provider's managed login flow and sign out cleanly (clearing both local session state and the identity provider session).
- **FR-005**: Hosted web application MUST display the currently signed-in persona's first and last name, login, and title in the application header when authenticated.
- **FR-006**: Hosted web application MUST NOT expose demo persona passwords in client-side bundles, public configuration, or the sign-in UI; passwords are distributed out-of-band by the demo owner.
- **FR-007**: Protected API routes MUST verify the caller's authentication token on every request, derive the acting user identity from the verified token mapped to an active database person user, and reject unauthenticated/invalid requests with an unauthorized response (`401`) or auth-service/configuration outages (including an unreachable sign-in token service) with an unavailable response (`503`).
- **FR-008**: Public operational routes (service health check and browser telemetry relay) MUST remain accessible without authentication.
- **FR-009**: Standard personas (CEO and Business Manager) MUST be restricted by row-level isolation to reading, creating, updating, and soft-deleting only their own business records and conversations.
- **FR-010**: The Auditor persona MUST be allowed to create and continue only their own chat conversations and turns, MUST be granted read-only access to view all users' business records and change history, and MUST be refused every business/finance create, update, or soft-delete operation (including tool proposals).
- **FR-011**: Service-to-service data calls MUST continue to propagate the verified acting user identity and role context securely without allowing the AI model or client to override the acting user.
- **FR-012**: Database seeding MUST populate distinct sample expense datasets for CEO and Business Manager, and reset MUST soft-delete existing live rows before re-inserting samples to preserve audit history.
- **FR-013**: Identity provider client configuration MUST disable self-registration, disable account recovery (forgot-password) links, and restrict client auth flows to prevent unauthorized password changes via direct API calls (to be verified live after deployment).
- **FR-014**: Local development and non-hosted test environments MUST continue to function without requiring external identity provider configuration, with the local sign-in mode set explicitly.

### Key Entities *(include if feature involves data)*

- **User (`iam.users`)**: Canonical identity record (`id`, `kind`: person or system, `systemName` for system accounts).
- **User Profile (`iam.user_profiles`)**: 1:1 profile linked to a user, holding `displayName`, `firstName`, `lastName`, unique `login` identifier, `roleId`, and `titleId`.
- **Role (`iam.roles`)**: Lookup table (text key `id` and `label`) of system access roles (`member`, `auditor`, `system`) that drive authorization and data-access policies.
- **Title (`iam.titles`)**: Lookup table (text key `id` and `label`) of business/technical titles (keys `ceo`, `business_manager`, `auditor`, `developer`, `service_account`; labels including `CEO`, `Business Manager`, `Auditor`, and system/service titles) used for display labels.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor with valid persona credentials can sign in, see their persona name and title in the header, and reach the chat interface in under 30 seconds.
- **SC-002**: When authentication is enabled (hosted mode), 100% of protected API endpoints reject unauthenticated, expired, wrong-purpose, or unmapped-token requests before any business/user-data read or write occurs (and without falling back to a local user).
- **SC-003**: Signing in as CEO vs. Business Manager demonstrates 100% row-level isolation: zero expenses or conversations owned by one persona are visible to the other.
- **SC-004**: Signing in as Auditor allows chatting and displays 100% of sample and user-created expenses and change history across all personas, while 100% of attempted business/finance write operations as Auditor are refused without modifying data.
- **SC-005**: Zero passwords or secrets are stored in the application database, client bundles, or git-tracked configuration files.
- **SC-006**: Existing local development, unit, functional, and e2e test suites continue to pass without requiring live cloud credentials.

## Assumptions

- **Out-of-band passwords**: The demo owner distributes the three persona passwords directly to visitors; no public password list is rendered in the UI.
- **Lockout behavior**: The identity provider's built-in progressive lockout after 5 failed attempts (1 second doubling up to ~15 minutes) is accepted as a known limitation for the 12-1 demo.
- **Post-deploy live check**: Restricting client auth flows (`ALLOW_REFRESH_TOKEN_AUTH` only) to block direct API password changes will be verified against the live managed login page when the sign-in domain is first deployed, before the chat sign-in code is built, and again after the full deployment.
- **Deferred scope**: Self-service sign-up, encrypted personal data (`iam.user_pii`), signed service-to-service identity tokens replacing internal HMAC headers, and arbitrary user management remain out of scope for 12-1 and are tracked in `#263`.
