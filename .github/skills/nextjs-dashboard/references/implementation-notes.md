# Implementation Notes

- Prefer App Router and route handlers for lightweight aggregation services.
- Keep external source normalization isolated from UI components.
- Expose source health in the response so failures are explainable.
- Make refresh control a first-class dashboard setting.
- When live fuel APIs are unavailable, use a transparent embedded dataset and document the replacement seam.