---
name: nextjs-dashboard
description: 'Next.js dashboard workflow for App Router setup, live polling, aggregation routes, responsive styling, and operational documentation.'
argument-hint: 'Describe the data sources, aggregation logic, UI sections, refresh behavior, and deployment constraints.'
user-invocable: true
---

# Next.js Dashboard

Use this skill when the request involves a modern Next.js dashboard with server-side aggregation and live refresh behavior.

## What This Skill Covers
- Define the App Router structure.
- Build route handlers for aggregation.
- Implement client polling and configurable refresh intervals.
- Create a polished responsive dashboard.
- Document environment variables and run commands.

## Workflow
1. Clarify the business signal to expose and the refresh expectations.
2. Define the aggregation boundary between route handlers and client components.
3. Load [implementation-notes](./references/implementation-notes.md).
4. Build the data normalization layer before styling the UI.
5. Add a responsive visual system with CSS variables and a clear typographic direction.
6. Validate with typecheck and production build.

## Expected Outputs
- A runnable Next.js project structure.
- Aggregation endpoints and typed payloads.
- A responsive dashboard UI.
- Run and configuration documentation.