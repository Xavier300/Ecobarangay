# EcoBarangay Agent Instructions

## Project
Integrated Mobile Application for Barangay Waste Collection Monitoring
and Illegal Dumping Activities Management System.

## Before Making Changes
- Inspect the existing codebase first.
- Do not rewrite or redesign working features unless explicitly requested.
- Preserve the current project architecture.
- Check existing Supabase tables, functions, policies, and authentication flow before making database-related changes.
- Do not expose secrets from `.env` files.
- Reuse existing components when possible.
- Avoid duplicate pages, components, utilities, and database logic.

## Backend
The project uses Supabase for:
- Authentication
- PostgreSQL database
- Row Level Security
- Storage
- Backend-related services

## User Roles

### Admin
- Uses the Admin Web interface.
- Has system-wide administrative access.
- Can create or invite authorized barangay officials.
- Can assign roles to officials.
- Can manage the system.

### Barangay Official
- Uses the Official Web interface.
- Access is granted only by the Admin.
- May have roles such as:
  - Barangay Secretary
  - Barangay Official
  - Other authorized barangay personnel
- Must only access the barangay assigned to them.
- Must not access data belonging to another barangay unless explicitly authorized.

### Resident
- Intended for the mobile application.
- Should not have access to Admin Web pages.
- Should not have access to Barangay Official Web pages.

### Collector
- Intended for the mobile application.
- Should not have access to Admin Web pages.
- Should not have access to Barangay Official Web pages.

## Access Control
Always enforce authorization in both:
1. Frontend routing/UI
2. Supabase Row Level Security / backend logic

Do not rely only on hiding buttons or pages in the frontend.

## Barangay Scope
Users assigned to a barangay should only be able to access records belonging to their assigned barangay unless their role explicitly grants broader access.

## Development Rules
- Preserve the permanent Zone 1–6 catalog and existing record IDs. Do not add routine zone creation/deletion, reset the catalog, or change resident zone assignments. Backend catalog protection, zone audit logging, and inactive-zone registration enforcement require explicit approval before production changes.
- The user has authorized publishing web changes to the existing Cloudflare Pages production project `ecobarangay-web` by default. After relevant verification, publish completed web updates and verify the production assets. This does not authorize separately approval-gated Supabase migrations or Edge Function changes.
- Follow the existing coding style.
- Keep TypeScript types accurate.
- Avoid using `any` unless necessary.
- Prefer reusable components.
- Keep components reasonably small.
- Do not remove existing functionality without approval.
- Do not change database schemas without checking current dependencies.
- Preserve responsive design.
- Check mobile and desktop behavior when modifying UI.

## Testing
After meaningful changes:
- Check for TypeScript errors.
- Check for build errors.
- Run available tests.
- Verify authentication and role-based access.
- Verify Supabase queries still work.

## Documentation
Maintain these files when they exist:

- `AGENTS.md`
  - AI development instructions and rules.

- `PROJECT_CONTEXT.md`
  - Current project state, completed features, ongoing work, known issues, and important decisions.

- `ARCHITECTURE.md`
  - Application architecture, user roles, database structure, authentication, and major system flows.

Whenever a major feature or architectural decision changes, update the relevant documentation.

## Important Rule for AI Agents
Do not assume the documentation is always more accurate than the actual implementation.

When documentation and code conflict:
1. Inspect the implementation.
2. Determine which represents the current working system.
3. Inform the user about the conflict before making major changes.
4. Update outdated documentation after confirmation.

## Handoff Between AI Agents
This repository may be worked on by multiple AI coding agents such as Codex and Cline.

Before starting a task:
1. Read this `AGENTS.md`.
2. Read `PROJECT_CONTEXT.md` if available.
3. Read `ARCHITECTURE.md` if available.
4. Inspect relevant source files.
5. Continue from the existing implementation rather than starting over.
