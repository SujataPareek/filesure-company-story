# Company Story — Corporate Filing Intelligence

A frontend financial intelligence application built for the FileSure take-home assignment. It transforms a company's raw corporate filing JSON into a clear, audit-traceable business story for business owners, chartered accountants, and lawyers.

The application runs entirely in the browser with no backend, database, authentication, or external AI APIs.

---

## Problem Statement

Corporate filing extracts often mix monetary units (`rupees`, `lakhs`, `crores`), inconsistent date formats (`YYYY-MM-DD` and `DD/MM/YYYY`), duplicate rows, revised statements, missing years, sharp unit-scale swings, and out-of-order corporate events. Reading the raw JSON directly makes it easy to misinterpret losses, treat missing years as zero, double-count revisions, or overlook unreliable figures.

**Company Story** separates deterministic data reconciliation from presentation so every chart, headline, metric, and warning stays traceable back to the original filing record.

---

## Main Features

- **Company Overview & Executive Summary:** Displays dynamic company metadata (incorporation filing date, reporting coverage, latest reported accounts year, illustrative-source badge when supplied), a two-paragraph dynamically generated executive summary with selective figure emphasis, and direct jump links to items requiring review.
- **Financial Highlights:** Presents latest reported revenue, profit or loss, profit margin, and latest shareholder count (or share allotment capital when returns are absent), with exact INR amounts, suppressed-growth explanations (deduplicated when revenue and profit share the same reason), and clickable source references.
- **Interactive Financial Performance:** Coordinated single-axis Recharts visualizations for revenue (line chart with deliberate gaps over missing years) and profit/loss (bar chart with a visible zero baseline, negative bars below zero, revised markers, and elevated amber review pins that preserve true bar heights). Includes a `Charts / Table` toggle and a responsive year selector (`3×3` grid on mobile for 9 years) for keyboard and touch inspection.
- **Company Journey Timeline:** Chronological April–March financial-year timeline (oldest-first default with reverse toggle), dynamic plain-English business headlines, corporate events with icons, grouped same-day director changes, visible missing-year events, expandable details, and source links.
- **Data Quality & Transparency (`How reliable is this information?`):** Dynamic counts grouped into `Needs review`, `Information unavailable`, and `Automatically handled` (without inventing a percentage score), category/status filtering, plain-English explanations (`What happened?`, `Why does it matter?`, `How was it handled?`, `Which source filings are involved?`), and a separate informational panel for processing notes such as mixed monetary-unit conversion.
- **Source Filing Explorer & Detail Drawer:** Search by filing ID, form type, or financial year; filter by form type or status (including merged duplicates, superseded statements, conflicts, and excluded records); progressive pagination; and an accessible slide-over detail modal (`Tab` / `Shift+Tab` focus containment, `Escape` to close, focus restore) featuring side-by-side original-vs-revised comparisons, conflicting variants, merged duplicate snapshots, and collapsible raw JSON.
- **Resilient Error & Empty States:** Graceful handling for empty datasets, malformed top-level JSON, missing company names, individual invalid records, and unexpected render errors via a React error boundary.

---

## Technology Stack & Reasoning

| Tool | Why it was chosen |
| --- | --- |
| **React 19 + TypeScript (strict)** | Component clarity with strict compile-time checks (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`) across financial pipelines and UI props. |
| **Vite 8** | Fast local development, clean ES module bundling (including static bundling of `filings.json`), and straightforward Vercel deployment. |
| **Tailwind CSS v4** | Utility styling with centralized `@theme` design tokens, tabular numerals, and responsive breakpoints without extra CSS architecture overhead. |
| **Recharts 3** | Composable SVG line and bar charts supporting broken lines (`connectNulls={false}`), zero reference lines, custom markers, and interactive tooltips. |
| **Lucide React** | Crisp, lightweight icons consistent with a restrained editorial corporate aesthetic. |
| **Zod 4** | Runtime validation for top-level envelopes and individual filing records so one bad record never crashes valid siblings. |
| **Vitest 5** | Fast automated testing sharing the Vite configuration (`vite.config.ts`) for unit, reconciliation, QA fixture, and SSR presentation checks. |

No state management library, backend, database, or external AI API is used.

---

## System Architecture

The pipeline maintains three distinct representations and never mutates the caller's input:

1. **Source records:** Untouched deep-cloned snapshots of the raw JSON input.
2. **Normalized and reconciled records:** Strictly validated, date- and unit-normalized, deduplicated, revision-resolved, and conflict/quarantine-tagged records.
3. **Derived insights:** Continuous April–March financial-year metrics, chronologically sorted timeline, informational processing notes, structured data-quality report, and deterministic narrative.

```mermaid
flowchart LR
    A["Raw JSON Input (filings.json / unknown)"] --> B["loadFilings.ts"]
    B --> C["processFilings(input, config?)"]

    subgraph Pipeline["Pure Processing Layer (src/processing)"]
        C --> D["Validate & Normalize (Zod, dates.ts, money.ts)"]
        D --> E["Deduplicate & Preserve Conflicts (deduplicate.ts)"]
        E --> F["Explicit Revision Resolution (revisions.ts)"]
        F --> G["Continuous FY Coverage (timeline.ts)"]
        G --> H["Anomaly & Quality Report (anomalies.ts)"]
        H --> I["FY Metrics, YoY & Traceability (financials.ts)"]
        I --> J["Deterministic Narrative (narrative.ts)"]
    end

    J --> K["ProcessedCompanyReport"]
    K --> L["presentation.ts (labels, formatting, chart boundary)"]
    L --> M["React UI Components (src/components)"]
```

---

## Folder Structure

```text
├── ai-chats/                    # Place genuine exported AI conversation Markdown files here
├── filings.json                 # Original bundled dataset (kept unmodified)
├── index.html                   # App HTML entry point
├── package.json                 # Scripts and dependencies
├── package-lock.json            # Locked dependency tree
├── tsconfig.json                # Strict TypeScript configuration
├── vite.config.ts               # Vite, Tailwind CSS v4, and Vitest configuration
└── src/
    ├── main.tsx                 # React entry point
    ├── index.css                # Tailwind v4 theme tokens, typography & reduced motion
    ├── App.tsx                  # Root layout, scroll-spy nav, drawer state & error boundary
    ├── vite-env.d.ts            # Vite client type declarations
    ├── data/
    │   └── loadFilings.ts       # Static JSON loader, safe JSON parser & deep clone helper
    ├── types/
    │   └── filings.ts           # Types for source, normalized, derived & report structures
    ├── validation/
    │   └── filingSchema.ts      # Zod schemas for root envelope and per-form records
    ├── processing/
    │   ├── config.ts            # Configurable thresholds and timeline cap
    │   ├── dates.ts             # Strict YYYY-MM-DD / DD/MM/YYYY parser & Apr–Mar FY helpers
    │   ├── money.ts             # Exact BigInt-paise conversion & Indian currency formatting
    │   ├── normalize.ts         # Record validation, normalization & quarantine
    │   ├── deduplicate.ts       # Semantic deduplication & conflicting-ID preservation
    │   ├── revisions.ts         # Explicit revised Accounts resolution
    │   ├── anomalies.ts         # Variation, coverage, zero-rev & loan conflict detection
    │   ├── timeline.ts          # Continuous FY range & date-sorted event timeline
    │   ├── financials.ts        # Metrics, margins, YoY suppression, traceability & notes
    │   ├── narrative.ts         # Deterministic plain-English observations
    │   └── processFilings.ts    # Single pure entry point
    ├── utils/
    │   └── presentation.ts      # Plain-English labels, executive summary, headlines & chart mapper
    ├── components/
    │   ├── Header.tsx
    │   ├── OverviewSection.tsx
    │   ├── FinancialHighlights.tsx
    │   ├── FinancialPerformance.tsx
    │   ├── CompanyJourney.tsx
    │   ├── DataQualitySection.tsx
    │   ├── SourceFilingExplorer.tsx
    │   ├── SourceDetailDrawer.tsx
    │   ├── StateViews.tsx
    │   ├── NoWrapFyText.tsx
    │   └── Footer.tsx
    └── __tests__/
        ├── fixtures.ts
        ├── qaFixtures.ts        # Five independent synthetic QA datasets
        ├── dates.test.ts
        ├── money.test.ts
        ├── reconciliation.test.ts
        ├── anomalies.test.ts
        ├── processFilings.test.ts
        ├── qaValidation.test.ts
        └── uiRender.test.ts
```

---

## Local Installation & Commands

Requires a modern Node.js LTS release (developed on Node 24) and npm.

```bash
# Install dependencies cleanly from the lockfile
npm ci

# Start local development server
npm run dev

# Run strict TypeScript type checking
npm run typecheck

# Run the automated Vitest test suite
npm test

# Watch mode for tests
npm run test:watch

# Typecheck and create production build in dist/
npm run build

# Preview the built production bundle locally
npm run preview
```

---

## Data Processing & Financial Rules

### Normalization & Arithmetic
- **Exact INR conversion:** `rupees`, `lakhs`, and `crores` (singular/case-insensitive aliases plus `INR`) are converted via decimal string shifting into exact `BigInt` **paise** (`1 INR = 100 paise`) to eliminate IEEE-754 floating-point drift (for example, `19.99 lakhs` becomes exactly `1999000` INR). Numeric conversion for Recharts occurs strictly at the presentation boundary.
- **Original values preserved:** Every reported amount and unit remains untouched alongside its converted INR figure.
- **Unknown units rejected:** Units outside the supported list (such as `thousands`, `millions`, or `unspecified`) are never guessed; the filing is flagged for review and excluded from INR metrics while keeping original values inspectable.
- **Strict date parsing:** Accepts only valid `YYYY-MM-DD` and `DD/MM/YYYY` calendar dates (leap years enforced). Impossible dates such as `2023-02-30` or `31/04/2022` are rejected instead of rolling over into the next month. Slash-separated dates follow the documented `DD/MM/YYYY` convention.
- **Financial year assignment:** `Accounts` and `Annual return` records use their explicit `financial_year` field. Corporate events with `financial_year: null` are grouped onto the April–March Indian financial calendar using their filing date. Chronology never depends on JSON array order or filing ID order.

### Duplicate & Revision Handling
- **Semantic deduplication:** Records are merged only when both `id` and normalized semantic content match (for example, identical figures written in mixed date formats or equivalent INR units). All merged source snapshots remain retained for inspection.
- **Conflicting IDs:** If matching filing IDs carry differing values, no record is silently chosen. All conflicting variants are preserved and excluded from active financial metrics pending review.
- **Explicit revisions only:** An `Accounts` filing explicitly marked as revised (currently `note` containing `revised`/`revision`, excluding negations such as `not revised`) supersedes earlier filings for the same financial year while retaining superseded originals for audit. Multiple unrevised filings for the same year are marked as a conflict rather than assumed to be revisions. Invalid-unit revisions are quarantined so valid originals stay active.
- **Order independence:** Shuffling or reversing the input array produces identical metrics, active selections, timelines, and finding IDs.

### Missing, Invalid & Special Financial Data
- **Continuous timeline:** Missing financial years within the supplied coverage remain visible with `null` values (never zero, never interpolated) and create deliberate gaps in charts.
- **Invalid vs. missing:** Quarantined `Accounts` filings with a valid explicit `financial_year` (such as an invalid filing date or wrong value type) are tracked separately as `invalid_record` rather than mislabeled as missing, with original values preserved for inspection.
- **Negative profits & zero revenue:** Negative profits are preserved as genuine losses with explicit minus signs and bars extending below zero. Zero revenue is distinguished from missing data; profit margin and growth percentages from zero baselines are withheld to avoid `NaN` or `Infinity`.
- **YoY suppression & comparability:** Growth percentages are withheld across missing years, conflicts, invalid/excluded records, suspicious years (entering and leaving), zero/negative baselines, profit-to-loss swings, and loss-to-loss changes (sign flips are described using absolute rupee amounts). When an `Incorporation` filing falls after April 1 of its financial year, that year is flagged as potentially partial and the following year's mathematically valid growth figure is marked as potentially non-comparable.
- **Annual returns:** Incomplete annual-return coverage is reported as `Information unavailable` without making regulatory or compliance assertions.

### Suspicious Variations & Limitations
- Configurable rules in `src/processing/config.ts` default to a `10×` order-of-magnitude threshold (`suspiciousRatioThreshold: 10`), `smallBaselineInrThreshold: 100_000` (₹1 lakh), and `maxTimelineYears: 200`.
- Distinguishes isolated single-year outliers (drops and upward spikes), sustained shifts (including final-year jumps and drops without recovery), and extreme multiples driven by very small baselines.
- Revenue and profit anomalies are tracked separately so a small-baseline profit jump does not suppress healthy revenue growth.
- Flagged findings explicitly state they represent review-worthy unusual variations, **not confirmed data errors**. Reported units and values are never auto-corrected.

### Potential Loan Chronology Conflicts
- Active `Loan registered` and `Loan repaid` records are grouped by normalized lender name and exact INR amount and checked strictly by filing date.
- When a repayment filing precedes a registration filing for the same lender and amount, a potential chronology conflict is flagged. Because no unique loan identifier is present and filing dates are not confirmed legal effective dates, the app never asserts both records refer to the same loan, never cancels balances pairwise, and never infers outstanding debt or a debt-free status.

### Source Traceability
- Each financial year separates `selectedAccountsFilingId`, `supersededAccountsFilingIds`, `conflictingAccountsFilingIds`, `excludedAccountsFilingIds`, `annualReturnFilingId`, and `corporateEventFilingIds`.
- Every metric card, table row, timeline item, data-quality finding, and explorer entry opens the reusable `SourceDetailDrawer` showing original reported values, INR equivalents, processing decisions, revision comparisons, and raw JSON.

---

## Responsive Design & Accessibility

- Designed for `360px` and `390px` mobile screens, `768px` tablets, `1280px` laptops, and `1440px` desktops with no page-level horizontal overflow (tables scroll inside dedicated containers and the explorer switches to cards below `md`).
- Long company names wrap cleanly and individual `FY YYYY-YY` labels stay unbroken via `NoWrapFyText`.
- Negative values, warnings, and missing data are paired with explicit signs, icons, and text labels rather than color alone.
- Charts include a `Charts / Table` toggle, hover tooltips, tappable amber markers with concise FY labels (so flagged years remain identifiable even when axis labels are skipped on small screens), and a keyboard/touch FY selector (`3×3` grid on narrow mobile screens for 9 years).
- `SourceDetailDrawer` implements `role="dialog"`, `aria-modal="true"`, `Tab` / `Shift+Tab` focus containment, `Escape` to close, and focus restoration to the triggering control.
- Respects `prefers-reduced-motion` and uses visible keyboard focus states.

---

## Known Limitations & Assumptions

- **No loan identifiers or legal effective dates:** Chronology checks cannot prove two loan filings share the same facility, and all dates reflect filing dates rather than confirmed legal effective dates.
- **Confirmed unit errors require external statements:** A large magnitude shift matching a `100×` factor is surfaced as a review note without altering the unit.
- **Sustained step-changes conservatively suppress the next YoY baseline:** After an unverified step-change (for example, `480L → 40L → 42L`), the following year's percentage is suppressed until the baseline is verified.
- **Unit alias scope:** Supported units are `rupee`/`rupees`/`inr`, `lakh`/`lakhs`, and `crore`/`crores` (case-insensitive, trimmed). Abbreviations such as `cr` or `lac` are currently treated as unrecognized units.
- **Revision marker format:** Explicit revisions are detected from the `note` field containing `revised`/`revision` (excluding negations). Different schema flags would require extending `normalize.ts`.
- **Same-day event order:** Corporate events filed on the same date cannot be sequenced temporally; same-day director changes are grouped explicitly without implying intra-day order.
- **Local font fallbacks:** CSS font stacks list `Source Serif 4` and `Inter` with system serif/sans fallbacks rather than loading external font CDNs or adding font packages.
- **Single JS bundle chunk:** Production builds include Recharts in one chunk (triggering Vite's standard >500 kB chunk-size advisory); lazy-loading the chart section is straightforward if bundle splitting is later desired.
- **No public upload UI:** Replacing the dataset is done in code (below); `processFilings()` remains reusable for alternate inputs and automated tests.

---

## Using Another Compatible JSON Dataset

The processing and UI layers contain no hardcoded company names, filing IDs, financial years, amounts, or anomaly counts. To run the application with a different dataset matching the same JSON envelope (`{ company?, note?, filings: [...] }`):

1. Replace `filings.json` at the project root (or update the static import in `src/data/loadFilings.ts`).
2. Keep the same field structure (`id`, `form`, `filed`, `financial_year`, plus form-specific fields such as `unit`, `revenue`, `profit`, `note`, `shareholders`, `directors`, `capital_inr`, `shares`, `raised_inr`, `lender`, `amount_inr`, `name`). Unknown valid form types are preserved on the timeline without crashing.
3. Run `npm run typecheck`, `npm test`, and `npm run build` to verify. *(Note: tests in `src/__tests__/processFilings.test.ts` and `src/__tests__/qaValidation.test.ts` assert values against the bundled sample `filings.json`.)*
4. Programmatically, pass any parsed JSON value directly into `processFilings(unknownInput, configOverrides?)` from `src/processing/processFilings.ts`.

---

## Deployment (Vercel)

This repository is structured as a standard static Vite application ready for Vercel with default settings:

- **Framework Preset:** Vite
- **Install Command:** `npm ci`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:** None required
- **Recommended Node.js Version:** Node 22 or 24 LTS (matching the Vite 8 / Vitest 5 / TypeScript 7 toolchain)

Because `filings.json` is imported statically through Vite, it is bundled directly into the production build with no runtime file-fetch paths or localhost dependencies.
