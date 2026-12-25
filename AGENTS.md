# StitchJot

Build a private, phone-friendly working tool for a home tailor. The order book must remain useful without automatic drafting. A checked drawing is not proof of fit or permission to cut cloth.

## Start with the requested outcome

1. Check `git status --short --branch` and inspect the files relevant to the request. Preserve existing work, including staged changes. Do not reset the index or initialise a second repository.
2. For implementation, find the assigned **T-number** in the [roadmap](docs/core/04-implementation-roadmap.md) and its [requirement mapping](docs/core/04-implementation-roadmap.md#requirement-mapping). Read the corresponding **REQ**, its prerequisites, acceptance cases and [shared rules](docs/core/02-requirements.md#4-shared-rules-and-edge-cases). The roadmap’s short demonstration does not replace the requirement.
3. Deliver one complete user action at a time. Include the interface, input checks, authorised operation, persistence, recovery and tests that action needs. Split large work by observable outcome, not by frontend and backend. Build the requested feature directly. Resolve integration issues and run checks within that step, not in a separate trial or preparation phase. Stop after the requested step and wait for the next command.

**Planning is not implementation.** For documentation, design or review requests, do not scaffold the app, install its dependencies, start infrastructure or mark implementation tasks complete. The first implementation command is T003 (owner sign-in and saved units). It includes T001 workspace setup and T002 persistence; neither is a separate assignment. Until T003 creates the project, the application paths below are planned locations, not missing files to repair.

## Read only the relevant sources

| Question                                                            | Authority                                                                                                                                                 |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who is this for, and what stays out of scope?                       | [Product plan](docs/core/01-product-plan.md)                                                                                                              |
| What must the user be able to do?                                   | [Requirements and worked scenarios](docs/core/02-requirements.md)                                                                                         |
| Where does the behaviour live? Which versions and boundaries apply? | [Architecture and tech stack](docs/core/03-architecture-and-tech-stack.md)                                                                                |
| How should a screen look and behave?                                | [Selvedge design system](docs/design/01-design-system.md) and [theme tokens](docs/design/selvedge.css)                                                    |
| How are readings taken, compared and reused?                        | [Measurement specification](docs/engineering/01-measurement-specification.md)                                                                             |
| How are pieces constructed, checked and versioned?                  | [Pattern engine specification](docs/engineering/02-pattern-engine-specification.md)                                                                       |
| How does a saved drawing reach paper or cloth?                      | [Transfer specification](docs/engineering/03-pattern-transfer-specification.md) and [calibration sheet](docs/engineering/assets/a4-calibration-sheet.pdf) |
| Which physical use has actually been demonstrated?                  | [Physical validation guide](docs/engineering/04-physical-validation-guide.md) plus recorded workshop evidence                                             |

Use the current request for scope. Surface material conflicts rather than silently changing a business rule. Keep task and requirement IDs stable. Do not treat archived prototypes, example numbers or the [visual preview](docs/design/preview.html) as production logic.

## Implementation boundaries

- **One application:** an installable, online-first React and TanStack Start PWA. Use Bun 1.5.0 for the server, Node.js for build tooling and pnpm alone for workspace packages, scripts and lockfile. Never cache private responses or queue offline writes. Use Router for navigation, Query for saved data, Form for edits and Zod for boundary validation. Prefer Start server functions for operations and server routes for HTTP or files. No separate API service by default.
- **Group by action:** under `apps/web/src`, keep routes thin, place the workflow in `features/<capability>/<action>`, shared controls in `ui/` and private dependencies in `server/`. Extract shared measurement, geometry, recipe and transfer packages only as needed. Keep calculations deterministic and independent of browser, database and clock.
- **Interface:** use shadcn/ui with Base UI (`base-nova`, not Radix), Tailwind CSS v4 and Selvedge semantic tokens. Use Base UI’s `render` composition. Apply sizing and focus behaviour in shared variants. Support 48 px touch targets, keyboard operation, meaningful labels, visible focus and non-colour status cues.
- **Data:** Better Auth for owner sign-in and database sessions, PostgreSQL 18, Drizzle and Docker Compose. From T005 keep sanitised photo bytes in private SeaweedFS via S3, references and consent in PostgreSQL. Include both stores in backup, restore and erasure. Include reviewed migration files with the slice instead of pushing schema changes directly. Derive workspace identity from the session, enforce authorisation and row policies, and use the same scoped transaction for every dependent query.
- **Writes:** follow the [write protocol](docs/core/03-architecture-and-tech-stack.md#the-write-protocol). Reuse the command ID on retry, check its receipt before stale versions, and commit facts, pointers and receipt together. Never show payment, approval, delivery or cutting as successful before acknowledgement.

## Preserve these distinctions

- Contact is not wearer. A set price is charged once; its pieces can progress independently. Delivery, payment and return of customer property are separate facts. Use integer paise and append corrections rather than editing receipts.
- Body, finished sample, design and calculated values are different sources. Preserve raw units, dates and history. Never add ease twice, silently correct a reading or apply a fitting preference without confirmation.
- Preview, drawing approval, transfer verification, physical qualification and actual cutting are separate decisions. Recheck them on the server. A generated draft marked by hand still requires its approved revision. Preserve the exact cut snapshot; link a re-cut instead of overwriting history.
- Use synthetic development records. Keep secrets, customer details, photographs and identifiable trial records out of Git, logs and screenshots. Share only the permitted customer-facing fields.

## Verify and hand off

- Use the scripts actually defined in the project. Run relevant type, lint, test and build checks. For docs-only changes, validate local links, anchors and affected mappings instead. Do not invent commands or report checks you did not run.
- Demonstrate success, a failure or boundary case and affected earlier behaviour. For saved work, reopen it, interrupt and retry a submission, and check denied access. Test migrations against empty and prior schemas in isolated PostgreSQL. For UI work, check phone and desktop widths, keyboard focus and recovery states.
- Mark a roadmap item complete only when its software acceptance checks pass. Physical qualification governs use, not the sequence of software work. A browser test cannot verify a printer, chalk contour or sewn garment. Record pending workshop checks separately; never grant a higher use level from simulated data.
- Report the task and REQ IDs when applicable, changed files, checks and results, remaining risks or physical evidence, and the next eligible task. Keep unrelated edits out of the handoff.
