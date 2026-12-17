# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Confirmed by the owner (2026-12-18): the landing page speaks to everyone who runs software in production, not one persona. In practice that is three groups:

- Developers and small teams who ship on Vercel, Render, Railway, Fly.io, DigitalOcean, Supabase and GitHub, and want one place to see and control all of it.
- Security and DevOps leads who need to know what is exposed, which repositories carry risk, and who has access.
- People who want to read the public source code, run it for noncommercial use, or contribute.

The signed-in console is used by an owner and the teammates they invite. Teammates get per-area permissions from the owner.

## Product Purpose

ServX is one console for the parts of a production app that usually live in separate dashboards: hosting, databases, GitHub repositories, public exposure, code risk and incidents. It lets a team see problems, act on them (maintenance mode, kill switch, access changes), and stay in control of who can do what. Success: a user connects their real accounts and every screen shows their real state, with honest empty states where nothing is connected or scanned.

## Positioning

ServX pairs visibility with a real off switch. Its maintenance mode and kill switch reach into the user's own app through the `@servx/react` SDK and the `@servx/cli` handshake, protected by a PIN, so the console can stop traffic, not only report on it. New devices must be approved from the owner's main device before they get in.

## Operating Context

- Public site: `https://servx.vercel.app` (landing, sign-in, Privacy, Terms). Sign-in by email and password, GitHub or Google (Supabase Auth).
- Console areas (sidebar order): Dashboard, Auto-Medic Pipeline, Global Operations, Databases, Hosting & Servers, GitHub, Exposure Analysis, Attack Paths, Scenario Designer (coming soon), Emails, Administration, Governance Center (coming soon), Settings.
- Users connect provider tokens (Render, Vercel, Railway, Fly.io, DigitalOcean), database connection strings (PostgreSQL, MySQL, MongoDB, Supabase, Firebase, Oracle, Redis), GitHub (OAuth) and Gmail.
- Attack Paths scans a GitHub repository with gitleaks (secrets), semgrep (code), trivy (dependencies) and syft (inventory), run by a separate executor service.
- Exposure Analysis checks web headers, and open ports when a Shodan key is set.

## Capabilities and Constraints

- Every number on a signed-in screen must come from the user's data. When nothing is connected or scanned, the screen says so. No made-up figures.
- AWS and Coolify hosting are not supported yet; the API refuses them.
- Scenario Designer and Governance Center are not built; they show a coming-soon page.
- Stack: React 18, Vite, Tailwind CSS 3, shadcn/ui (Radix), framer-motion, recharts, @xyflow/react. API: Express 5. Deploys: Vercel (web), Render (API).

## Brand Commitments

- Name: ServX. Existing logo component: `apps/web/src/components/ServXLogo.tsx`.
- Source available, not open source (owner decision, 2026-12-18): the repository is public under the PolyForm Strict License 1.0.0, so people can read it and contribute through pull requests but cannot copy or reuse the code. The `@servx/react` and `@servx/cli` SDK packages stay MIT so customers can use them. Never call ServX "open source"; say "source available" or "public source code".

## Evidence on Hand

- The product itself: real console screens, real scan stages, real provider list.
- Public repository: `https://github.com/Servx-lab/ServX`.
- No customer logos, testimonials, user counts, uptime figures or benchmarks exist. Do not invent them. Demonstration data on the landing page must be labeled as an example.

## Product Principles

1. Real data or an honest empty state. Never a placeholder number.
2. See it, then act on it: every view that shows a problem leads to the control that fixes it.
3. Access is explicit: owners grant, teammates see what they were given, new devices are approved.
4. Plain words over jargon in the console; exact names for providers and tools.

## Accessibility & Inclusion

No product-specific requirement recorded. Default target: WCAG 2.2 AA contrast, keyboard access, and reduced-motion support.
