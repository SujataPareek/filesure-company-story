# Corporate Filing Audit

**Prompt**

Act as a financial data analyst and data quality engineer
working on an Indian corporate filings intelligence platform.

I am building a web application that converts raw company
filings into a business story understandable to business
owners, Chartered Accountants and lawyers.

I have attached the original JSON dataset supplied for
this assignment.

Your current responsibility is limited to independently
auditing the dataset. Do not generate application code
or design the user interface yet.

Please:

   ambiguities and unusual business events.
3. Distinguish genuine business events from data errors.
4. Identify problems that can be safely corrected and
   problems that require human verification.
5. Reference the exact filing IDs and original values
   supporting each finding.
6. Recommend a handling strategy for each issue.
7. Prepare a year-wise financial table with revenue and
   profit converted into a common unit.
8. Explain which financial comparisons could be misleading.
9. Identify edge cases that a robust application should
   handle if the dataset changes.
10. Independently verify your calculations before responding.

Do not silently change any reported financial figure.
Do not assume missing values are zero.
Clearly differentiate confirmed facts from assumptions.

Conclude with a list of uncertainties that cannot be
resolved from the supplied dataset alone.

![JSON icon](https://drive-thirdparty.googleusercontent.com/32/type/text/code)

---

**Gemini**

### Audit Scope & Dataset Inventory

This audit examines the supplied JSON file (`filings.json`) for **Tarangini Packaging Private Limited** as of **30 December 2026**. The dataset contains a top-level disclaimer—`"note": "This company and every figure are made up."`—confirming that both the entity and every figure are synthetic test data rather than live Ministry of Corporate Affairs (MCA) records. Inside `"filings"`, there are **19 raw array entries** representing **18 unique filing IDs** across **8 form types**: 1 `Incorporation`, 10 raw `Accounts` entries (9 unique filings covering 8 financial years), 3 `Annual return` filings, 1 `Share allotment`, 1 `Loan registered`, 1 `Loan repaid`, 1 `Director left`, and 1 `Director joined`.

### 1\. Filing-by-Filing Audit

Every raw record in source order (rows 1–19) is audited below using its exact ID and original values:

| # | ID | Form | Raw `filed` | Raw `financial_year` | Original Key Values & Unit | Audit Classification | Finding / Observation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `S1001` | Incorporation | `2016-07-11` | `null` | `directors`: `["Meera Joshi", "Arvind Rao"]`; `capital_inr`: `100000` | Genuine event + schema ambiguity | Establishes 2 initial directors (meets statutory minimum of 2 for a private company). `capital_inr` (₹1,00,000) does not distinguish authorized vs. paid-up capital; share count, face value, DINs, and Certificate of Incorporation date are absent. |
| 2 | `S1014` | Accounts | `2017-10-28` | `2016-17` | `unit`: `"rupees"`; `revenue`: `1840000`; `profit`: `-310000` | Genuine event + partial period + solvency flag | Uses **rupees** (differs from later filings). First FY spans at most **264 days** (11 Jul 2016–31 Mar 2017 inclusive). Loss of ₹3.10 lakh is **3.10×** initial capital (`S1001`), implying negative net worth absent unrecorded funding. |
| 3 | `S1015` | Annual return | `2017-11-26` | `2016-17` | `shareholders`: `2` | Clean / genuine event | Filed 29 days after `S1014`, consistent with statutory sequencing (AOC-4 due 30 days post-AGM; MGT-7/7A due 60 days post-AGM). Shareholder list and shareholding percentages are absent. |
| 4 | `S1042` | Accounts | `2018-10-30` | `2017-18` | `unit`: `"lakhs"`; `revenue`: `96.4`; `profit`: `4.1` | Genuine event + unit switch | Unit switches from `"rupees"` to `"lakhs"`. First full 12-month operating year; business turns profitable (+4.25% net margin). |
| 5 | `S1043` | Annual return | `2018-11-29` | `2017-18` | `shareholders`: `2` | Clean / genuine event | Filed 30 days after `S1042`. Last `Annual return` available until FY `2022-23` (4-year gap follows). |
| 6 | `S1077` | Share allotment | `2019-02-15` | `null` | `shares`: `15000`; `raised_inr`: `4500000` | Genuine event + schema ambiguity | Event falls inside FY 2018-19. Implied issue price is **₹300/share** (`4500000 / 15000`). Cannot split into face value vs. securities premium, nor confirm share class, allottee identities, or whether allotment was to existing vs. new investors (PAS-3 deadline is 30 days vs. 15 days respectively). |
| 7 | `S1081` | Accounts | `29/10/2019` | `2018-19` | `unit`: `"lakhs"`; `revenue`: `214.7`; `profit`: `18.2` | **Data error: duplicate ID + non-ISO date** | Exact semantic duplicate of row #8 (`S1081`). Date is `DD/MM/YYYY` instead of ISO `YYYY-MM-DD` (unambiguous here only because `29 > 12`). |
| 8 | `S1081` | Accounts | `2019-10-29` | `2018-19` | `unit`: `"lakhs"`; `revenue`: `214.7`; `profit`: `18.2` | **Data error: duplicate ID** | ISO-formatted duplicate of row #7. Identical FY, form, unit, revenue, and profit. Companion FY `2018-19` `Annual return` is missing. |
| 9 | `S1102` | Loan registered | `2020-01-20` | `null` | `lender`: `"Sample Bank"`; `amount_inr`: `12000000` | Genuine event + **temporal conflict with `S1190`** | Event falls inside FY 2019-20 (₹1.20 crore). Missing Charge ID, security details, loan type, interest rate, and sanction/creation date. Appears **204 days after** `S1190` (`"Loan repaid"`, same lender & amount). |
| 10 | `S1129` | Accounts | `2021-01-12` | `2019-20` | `unit`: `"lakhs"`; `revenue`: `198.3`; `profit`: `-22.6` | Genuine event + minor ID-order anomaly | Revenue fell 7.64% and profit swung to a ₹22.60 lakh loss. Lower ID than `S1130`/`S1131` despite `filed` date being **41 days later** (`2020-12-02` → `2021-01-12`). Filing on 12 Jan 2021 is not necessarily late: on 8 Sep 2020, ROCs granted a common 3-month COVID-19 AGM extension (up to 31 Dec 2020 where the original due date was 30 Sep 2020). Companion `Annual return` missing. |
| 11 | `S1130` | Director left | `2020-12-02` | `null` | `name`: `"Arvind Rao"` | Genuine governance event + incomplete detail | Event falls inside FY 2020-21. Founding director exit; DIN, effective cessation date, designation, and exit reason (resignation vs. removal vs. disqualification) missing. |
| 12 | `S1131` | Director joined | `2020-12-02` | `null` | `name`: `"Farah Khan"` | Genuine governance event + tie-breaking ambiguity | Shares exact `filed` date with `S1130`. Maintains board count at 2 (assuming simultaneous/overlapping effective dates). DIN, resident-director status (182-day test), and designation missing. |
| 13 | `S1166` | Accounts | `2022-10-27` | `2021-22` | `unit`: `"lakhs"`; `revenue`: `402.9`; `profit`: `31.5` | Superseded genuine filing | Original FY 2021-22 accounts; later superseded by `S1171` (distinct ID, 49 days later). Must be retained for audit trail, **not** deleted or summed. |
| 14 | `S1171` | Accounts | `2022-12-15` | `2021-22` | `unit`: `"lakhs"`; `revenue`: `412.9`; `profit`: `29.8`; `note`: `"Revised"` | Genuine event (revised filing) + regulatory flag | Distinct ID (`S1171`), 49 days after `S1166`. Revenue rose **+₹10.00 lakh (+2.48%)**, yet profit fell **\-₹1.70 lakh (-5.40%)**. Reason for revision and NCLT order / Section 131 basis (if voluntary revision) are absent; 49 days is unusually rapid for an NCLT-approved Section 131 process. Companion `Annual return` missing. |
| 15 | `S1190` | Loan repaid | `2019-06-30` | `null` | `lender`: `"Sample Bank"`; `amount_inr`: `12000000` | **Critical anomaly: impossible chronology vs. `S1102` + ID/date mismatch** | Dated **204 days before** `S1102` (`2020-01-20`), yet its filing ID (`S1190`) sits between `S1171` (`2022-12-15`) and `S1204` (`2023-10-29`). Missing Charge ID and no-dues confirmation; cannot confirm whether this matches `S1102` or a separate facility, nor whether `2019-06-30` is a mis-keyed date. |
| 16 | `S1204` | Accounts | `2023-10-29` | `2022-23` | `unit`: `"crores"`; `revenue`: `6.38`; `profit`: `0.54` | Genuine event + unit switch + precision shift | Unit switches from `"lakhs"` to **`"crores"`**. Two decimal places in crores equals ₹0.01 crore (**₹1 lakh** precision), which is **10× coarser** than prior 1-decimal-place `"lakhs"` filings (₹0.1 lakh = ₹10,000). |
| 17 | `S1205` | Annual return | `2023-11-28` | `2022-23` | `shareholders`: `5` | Genuine governance event | Filed 30 days after `S1204`. Shareholder count rose from `2` (`S1043`, FY 2017-18) to `5` (**+3 net**) across a 4-year Annual Return blind spot; timing and mechanism (allotment vs. transfer) are unverified. |
| 18 | `S1239` | Accounts | `2024-10-30` | `2023-24` | `unit`: `"lakhs"`; `revenue`: `8.91`; `profit`: `0.77` | **Critical suspected data error: 100× unit mislabeling** | Literally reports ₹8.91 lakh revenue (-98.60% YoY) and ₹0.77 lakh profit (-98.57% YoY), followed by +12,521.77% revenue rebound in FY 2024-25. Yet net margin (`8.64%`) and 2-decimal formatting match `"crores"` filings (`6.38`, `0.54`), whereas every other `"lakhs"` filing uses 1 decimal place. **Unverified—do not auto-correct.** Companion `Annual return` missing. |
| 19 | `S1266` | Accounts | `2025-10-30` | `2024-25` | `unit`: `"lakhs"`; `revenue`: `1124.6`; `profit`: `102.3` | Genuine event + unit revert | 
Reverts to `"lakhs"` (1 decimal place). Filed on time relative to MCA General Circular No. 06/2025 (extended FY 2024-25 AOC-4 deadline to 31 Dec 2025 due to V3 transition). FY `2024-25` `Annual return` missing.

 |

### 2\. Classification of Issues, Distinction from Genuine Events & Handling Strategy

#### A. Data Errors & Structural Issues

-   **Duplicate Filing ID & Mixed Date Format (`S1081`, rows #7–#8)**
    
    -   _Evidence:_ Two entries share `id: "S1081"`, `financial_year: "2018-19"`, `revenue: 214.7`, `profit: 18.2`, `unit: "lakhs"`, differing solely in `filed: "29/10/2019"` vs. `"2019-10-29"`.
        
    -   _Confirmed fact vs. hypothesis:_ Duplicate ingestion and date-format inconsistency are **confirmed facts**. That it resulted from merging two feeds/parsers is a _hypothesis_.
        
    -   _Resolution path:_ **Safe to auto-correct** (deterministic deduplication + ISO-8601 normalization) **only when** all semantic fields match identically after normalization. Retain the raw duplicate in an immutable audit log for lineage and spot-check against the source PDF checksum if available.
        
-   **Suspected Unit Mislabeling — 100× Scale Error (`S1239`, FY 2023-24)**
    
    -   _Evidence:_ `unit: "lakhs"`, `revenue: 8.91`, `profit: 0.77` sitting between `S1204` (`unit: "crores"`, `6.38` / `0.54`, net margin `8.46%`) and `S1266` (`unit: "lakhs"`, `1124.6` / `102.3`, net margin `9.10%`). Net margin for `S1239` is `8.64%` (scale-invariant).
        
    -   _Confirmed fact vs. hypothesis:_ The reported unit in the JSON is literally `"lakhs"`, and accepting it implies a ~98.6% collapse followed by a ~126× surge. That `"lakhs"` is a typo for `"crores"` (implying ₹891.00 lakh / ₹77.00 lakh) is a **high-probability hypothesis—not a confirmed fact**.
        
    -   _Resolution path:_ **Requires human verification.** Do **not** silently multiply by 100. Keep the raw reported values verbatim, flag `S1239` as `Quarantined — Suspected Unit Error`, exclude it from automated YoY charts/growth alerts, and present the unverified `"crores"` scenario solely in a reviewer annotation until checked against the signed AOC-4 PDF/XBRL filing.
        
-   **Inconsistent Monetary Units & Mixed Precision Across Accounts (`S1014`, `S1042`, `S1204`, `S1266`)**
    
    -   _Evidence:_ `"rupees"` (`S1014`), `"lakhs"` (`S1042`, `S1081`, `S1129`, `S1166`, `S1171`, `S1239`, `S1266`), `"crores"` (`S1204`), plus `_inr` suffix fields on event records (`capital_inr`, `raised_inr`, `amount_inr`). Note that `crores` at 2 decimals truncates ₹10,000-level precision present in `lakhs` at 1 decimal.
        
    -   _Resolution path:_ **Safe to auto-correct** via lossless conversion to a canonical base unit (exact integer rupees internally; INR lakhs or crores for display), while permanently preserving original numeric values, original unit tags, and source rounding precision.
        
-   **Impossible Loan Repayment Chronology (`S1102` vs. `S1190`)**
    
    -   _Evidence:_ `S1102` (`"Loan registered"`, `filed: "2020-01-20"`, `"Sample Bank"`, `amount_inr: 12000000`) vs. `S1190` (`"Loan repaid"`, `filed: "2019-06-30"`, `"Sample Bank"`, `amount_inr: 12000000`). Repayment appears **204 days earlier** than registration, while ID `S1190` appears between `S1171` (Dec 2022) and `S1204` (Oct 2023).
        
    -   _Confirmed fact vs. hypothesis:_ The inverted date sequence and out-of-order ID placement are **confirmed facts**. Possible explanations—all _unverified hypotheses_—include: (a) a year typo in `S1190` (e.g., `2023-06-30` mis-entered as `2019-06-30`), (b) two distinct ₹1.20 crore loans from the same lender with an omitted registration/repayment, (c) delayed/backdated charge satisfaction or filing error, or (d) a typo in `S1102`. Note: under Section 77(1), a charge creation (`CHG-1`) cannot be registered more than 120 days after creation, which makes belated 2020 registration of an already-repaid June 2019 charge legally implausible for the same charge.
        
    -   _Resolution path:_ **Requires human verification.** Do **not** infer `2023-06-30` from ID sequence (`S1129` proves IDs are not strictly monotonic with `filed` date!). Do **not** net the loan to zero or assert open debt status. Display both raw events with an explicit `"Chronological Conflict — Unmatched Charge"` warning pending MCA Charge Index (`CHG-1`/`CHG-4`/`CHG-8`) and bank no-dues letter review.
        
-   **Minor Filing-ID vs. Filing-Date Ordering Inversion (`S1129` vs. `S1130`/`S1131`)**
    
    -   _Evidence:_ `S1129` is dated `2021-01-12` (41 days _after_ `S1130`/`S1131` on `2020-12-02`) despite carrying a lower ID.
        
    -   _Resolution path:_ **Safe to handle via sorting rules.** Never rely on filing ID order to sort events or reconstruct missing dates; use explicit event/effective dates first, then `filed` dates, with ID only as a secondary tie-breaker.
        

#### B. Missing Data & Completeness Gaps

-   **Missing FY `2020-21` `Accounts` (1 Apr 2020–31 Mar 2021)**
    
    -   _Evidence:_ Zero `Accounts` entries exist for `financial_year: "2020-21"`. The only record _filed_ during calendar year 2021 is `S1129` (`2021-01-12`), which pertains to FY **`2019-20`**. Under MCA General Circular No. 01/2022, FY 2020-21 AOC-4 was due by 15 March 2022 (extended without additional fee).
        
    -   _Resolution path:_ **Requires human verification.** Never treat missing values as zero or interpolate between FY 2019-20 and FY 2021-22. Render an explicit `"Missing Filing / Not Supplied"` gap and confirm on the MCA portal whether this is an extraction gap or a statutory non-filing default.
        
-   **Missing `Annual return` Filings for 6 of 9 Completed Years (`2018-19`, `2019-20`, `2020-21`, `2021-22`, `2023-24`, `2024-25`)**
    
    -   _Evidence:_ Only 3 annual returns appear (`S1015`, `S1043`, `S1205`). Notice FY 2020-21 MGT-7/7A had an extended fee-free deadline of 31 March 2022, and FY 2024-25 had 31 Dec 2025.
        
    -   _Resolution path:_ **Requires human verification.** Flag as missing governance/ownership snapshots; do not carry forward `shareholders: 2` silently across FY 2018-19 to FY 2021-22 or `shareholders: 5` across FY 2023-24 to FY 2024-25 without labeling them `"Last Known Value (as of FY ...)"`.
        
-   **FY `2025-26` Not Present (Timing Context as of 30 Dec 2026)**
    
    -   _Evidence:_ Dataset ends at FY `2024-25` (`S1266`, filed `2025-10-30`).
        
    -   _Resolution path:_ **Not an error / cutoff artifact.** Under MCA General Circular No. 05/2026 (dated 24 Oct 2026), FY 2025-26 Form AOC-4 can be filed up to **31 December 2026** (tomorrow) and Form MGT-7/7A up to **31 January 2027** without additional fees. Label FY `2025-26` as `"Pending / Not Yet Past Extended Filing Window"` rather than delinquent (noting that statutory AGM deadlines themselves were not extended).
        
-   **Missing Identifier, Transaction & Balance-Sheet Fields**
    
    -   _Evidence:_ No CIN, Charge IDs, DINs, share face value, securities premium, allottee/shareholder rosters, cash flow, assets, debt, net worth, or profit-definition labels (`PBT` vs. `PAT`).
        
    -   _Resolution path:_ **Requires external source enrichment.** Restrict narrative claims strictly to the fields present (revenue, profit, event counts, named directors).
        

#### C. Genuine Business, Financial & Governance Events (Not Errors)

-   **Early-Stage Year 1 Loss & Capital Erosion Risk (`S1014`, FY 2016-17):** `-₹3.10 lakh` loss against `₹1.00 lakh` initial capital (`S1001`)—plausible startup loss, but warrants checking how the `₹2.10 lakh` shortfall was financed (unrecorded promoter loan/share application money/trade credit).
    
-   **Strong Scale-Up & Turnaround (`S1042`, `S1081`):** First full year reached `₹96.40 lakh` revenue and profitability (`+₹4.10 lakh`); FY 2018-19 grew revenue `+122.72%` to `₹214.70 lakh` and profit `+343.90%` to `₹18.20 lakh`.
    
-   **Equity Capital Raise (`S1077`, `2019-02-15`):** `15,000` shares raised `₹45.00 lakh` (`₹300/share`). Genuine growth financing; warrants CA review for share-premium split, valuation compliance, and shareholder dilution.
    
-   **Major Debt Facility (`S1102`, `2020-01-20`):** `₹1.20 crore` registered loan (genuine borrowing event, even though its pairing with `S1190` is corrupted).
    
-   **FY 2019-20 Revenue Dip & Loss Swing (`S1129`):** Revenue slipped `-7.64%` (`₹214.70 L` → `₹198.30 L`); profit swung `-₹40.80 lakh` to `-₹22.60 lakh` (`-11.40%` margin). Genuine downturn (plausibly overlapping with late-March 2020 COVID-19 disruption and/or interest/expansion costs from `S1102`, though causation is **unconfirmed**).
    
-   **Board Transition (`S1130` & `S1131`, `2020-12-02`):** Exit of founding director `Arvind Rao` and entry of `Farah Khan`—same-day replacement keeping board size at 2. Legitimate governance event, though occurring during the same FY (`2020-21`) whose annual filings are missing.
    
-   **Revised Financial Statement (`S1166` → `S1171`, FY 2021-22):** Distinct ID with explicit `"note": "Revised"`. Genuine restatement/revision event (**not** a duplicate row), showing `+₹10.00 lakh` revenue upward adjustment paired with `-₹1.70 lakh` profit reduction. Needs legal confirmation of revision procedure (Section 131 NCLT order vs. ROC resubmission).
    
-   **Ownership Expansion (`S1043` → `S1205`):** Shareholder count grew from `2` (FY 2017-18) to `5` (FY 2022-23)—real cap-table expansion whose exact date(s) are hidden by missing annual returns.
    
-   **Post-FY 2021 Growth Trajectory (`S1171`, `S1204`, `S1266`):** Strong, consistent reported scale expansion from `₹412.90 lakh` (FY 2021-22 revised) to `₹638.00 lakh` (FY 2022-23, `+54.52%`) and `₹1,124.60 lakh` (FY 2024-25, `+76.27%` over 2 years), with net margins widening from `7.22%` to `9.10%`.
    

#### D. Schema & Regulatory Ambiguities

-   **`financial_year: null` on Event Filings (`S1001`, `S1077`, `S1102`, `S1130`, `S1131`, `S1190`):** Safe to _derive_ an **event financial year** (April–March basis, e.g., `S1077` `2019-02-15` → FY `2018-19`) in a separate computed attribute, while keeping `financial_year: null` as the raw value and **never** treating `S1190` (`2019-06-30`) as confirmed FY `2019-20` until its date is verified.
    
-   **`filed` Date vs. Effective Event Date:** Ambiguous across all 6 event filings (e.g., DIR-12 is due within 30 days of appointment/resignation; CHG-1/CHG-4 within 30 days of creation/satisfaction). Filing date cannot safely substitute for legal effective date.
    
-   **Undefined Financial Terms (`revenue`, `profit`):** Unknown whether `revenue` is revenue from operations, gross turnover (incl./excl. GST), or total income (incl. other income); unknown whether `profit` is PBT, PAT, or total comprehensive income.
    
-   **Small Company Context (FY 2024-25):** Turnover of `₹11.246 crore` sits below both the prior small-company turnover cap (`₹40 crore`) and the revised cap effective 1 Dec 2025 (`₹100 crore`), meaning abridged reporting (`MGT-7A`, no cash flow statement) _may_ apply—subject to unverified paid-up capital (`≤ ₹4 crore` / `≤ ₹10 crore`) and non-holding/non-subsidiary status.
    

### 3\. Year-Wise Standardized Financial Table

**Canonical Display Unit:** **INR Lakhs** (`1 lakh = ₹1,00,000`; `1 crore = 100 lakhs = ₹1,00,00,000`). Original reported values are shown unaltered; no missing value is set to zero, and `S1239` is **not** modified.

| FY | Filing ID | Status | Raw Unit & Raw Values (`Rev` / `Profit`) | Revenue (₹ Lakhs) | Profit (₹ Lakhs) | Revenue (₹ Crores) | Profit (₹ Crores) | Net Margin | Comparable Period Change | Annual Return (`Shareholders`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `2016-17`\* | `S1014` | Active (partial yr, ≤264 days) | `rupees`: `1840000` / `-310000` | 18.40 | \-3.10 | 0.1840 | \-0.0310 | \-16.85% | Baseline (partial year) | `S1015` (`2`) |
| `2017-18` | `S1042` | Active | `lakhs`: `96.4` / `4.1` | 96.40 | 4.10 | 0.9640 | 0.0410 | 4.25% | Distorted vs. partial FY 16-17 | `S1043` (`2`) |
| `2018-19` | `S1081` (×2) | Active (**deduplicated**) | `lakhs`: `214.7` / `18.2` | 214.70 | 18.20 | 2.1470 | 0.1820 | 8.48% | Rev **+122.72%**; Profit **+343.90%** YoY | **Missing** |
| `2019-20` | `S1129` | Active | `lakhs`: `198.3` / `-22.6` | 198.30 | \-22.60 | 1.9830 | \-0.2260 | \-11.40% | Rev **\-7.64%**; Profit `-₹40.80 L` swing | **Missing** |
| `2020-21` | — | **Missing** | _Not supplied_ | _N/A_ | _N/A_ | _N/A_ | _N/A_ | _N/A_ | Cannot compute | **Missing** |
| `2021-22` | `S1166` | _Superseded_ | `lakhs`: `402.9` / `31.5` | _402.90_ | _31.50_ | _4.0290_ | _0.3150_ | _7.82%_ | Superseded by `S1171` (do not use for totals) | **Missing** |
| `2021-22` | `S1171` | Active (**Revised**) | `lakhs`: `412.9` / `29.8` | 412.90 | 29.80 | 4.1290 | 0.2980 | 7.22% | **2-yr vs. FY 19-20:** Rev +108.22% (CAGR 44.30%) | **Missing** |
| `2022-23` | `S1204` | Active (coarser precision) | `crores`: `6.38` / `0.54` | 638.00 | 54.00 | 6.3800 | 0.5400 | 8.46% | Rev **+54.52%**; Profit **+81.21%** YoY | `S1205` (`5`) |
| `2023-24` | `S1239` | **Quarantined** (suspect unit) | `lakhs`: `8.91` / `0.77` | **8.91** _(as reported)_ | **0.77** _(as reported)_ | **0.0891** | **0.0077** | 8.64% | **Suppressed** pending verification (see below) | **Missing** |
| `2024-25` | `S1266` | Active | `lakhs`: `1124.6` / `102.3` | 1,124.60 | 102.30 | 11.2460 | 1.0230 | 9.10% | **2-yr vs. FY 22-23:** Rev +76.27% (CAGR 32.77%); Profit +89.44% (CAGR 37.64%) | **Missing** |
| `2025-26` | — | Pending window (as of 30 Dec 2026) | _Not yet supplied_ | _N/A_ | _N/A_ | _N/A_ | _N/A_ | _N/A_ | Extended AOC-4 deadline: 31 Dec 2026 | Pending (31 Jan 2027) |

_\*Incorporation date `2016-07-11`; FY 2016-17 covers at most 264/365 days (72.3% of a year). No complete 9-year cumulative total is valid._

**Incomplete Subtotal — 7 Uncontested Active Years only** (excludes superseded `S1166`, missing `2020-21`, and quarantined `S1239`): Revenue = **₹2,703.30 lakhs** (`₹27.0330 crore`); Profit = **₹182.70 lakhs** (`₹1.8270 crore`). _(If literal `S1239` were included across 8 reported years—still missing `2020-21`—Revenue = **₹2,712.21 lakhs**, Profit = **₹183.47 lakhs**.)_

**Side-by-Side Audit Notes (Do Not Substitute Into Active Reporting):**

-   **FY 2021-22 Revision Delta (`S1171` minus `S1166`):** Revenue **+₹10.00 lakhs** (`+2.48%`); Profit **\-₹1.70 lakhs** (`-5.40%`); Net margin **\-0.60 percentage points** (`7.82%` → `7.22%`).
    
-   **FY 2023-24 (`S1239`) — Literal vs. Unverified Hypothesis:**
    
    -   _As literally reported (`lakhs`):_ Revenue `₹8.91 lakhs` (`-98.60%` vs. FY 2022-23), Profit `₹0.77 lakhs` (`-98.57%`), followed by FY 2024-25 jumps of `+12,521.77%` (revenue) and `+13,185.71%` (profit).
        
    -   _Unverified hypothesis ONLY (if unit were `"crores"`):_ Revenue `₹891.00 lakhs` (`+39.66%` vs. FY 2022-23; FY 2024-25 `+26.22%`), Profit `₹77.00 lakhs` (`+42.59%` vs. FY 2022-23; FY 2024-25 `+32.86%`).
        

### 4\. Financial Comparisons That Would Be Misleading

1.  **Un-deduplicated FY 2018-19 (`S1081` × 2):** Summing both rows inflates FY 2018-19 revenue to `₹429.40 lakhs` and profit to `₹36.40 lakhs`, falsely turning FY 2019-20 into a `-53.82%` revenue crash rather than `-7.64%`.
    
2.  **Naive FY 2016-17 → FY 2017-18 YoY Growth:** Reporting `+423.91%` revenue growth compares at most **264 operating days** (`S1014`) against a full 365-day year (`S1042`). Even strictly illustrative annualization (`18.40 × 365/264 = ₹25.44 lakhs`) yields `+278.94%`—and assumes constant run-rate without confirming when commercial operations actually began.
    
3.  **Comparing FY 2019-20 Directly to FY 2021-22 as "YoY":** Skips missing FY `2020-21`. Calling `+108.22%` a one-year jump hides a two-year span (`+44.30%` CAGR) and masks whatever occurred in 2020-21.
    
4.  **Using Superseded `S1166` or Double-Counting `S1166 + S1171`:** Adding both gives `₹815.80 lakhs` revenue / `₹61.30 lakhs` profit for FY 2021-22. Comparing FY 2022-23 (`S1204`) against superseded `S1166` overstates FY 2022-23 revenue growth (`+58.35%` vs. `+54.52%`) and understates profit growth (`+71.43%` vs. `+81.21%`).
    
5.  **Literal FY 2023-24 (`S1239`) Trend Lines:** Plotting `₹8.91 lakhs` creates a phantom `-98.60%` collapse and `+12,521.77%` hyper-growth rebound that completely destroys axis scaling, averages, volatility scores, and automated credit-risk alerts.
    
6.  **Direct Raw-Value Comparisons Across Units:** Comparing `1840000` (`rupees`) > `1124.6` (`lakhs`) > `6.38` (`crores`) produces completely inverted rankings without prior unit normalization.
    
7.  **Percentage Profit Growth Across Sign Changes:** FY 2016-17 → FY 2017-18 (`-3.10` → `+4.10`) and FY 2019-20 → FY 2021-22 (`-22.60` → `+29.80`) cross zero; percentage changes across negative baselines are mathematically misleading, and FY 2018-19 → FY 2019-20 (`-224.18%`) is clearer expressed as a `-₹40.80 lakh` swing to loss.
    
8.  **Cumulative Multi-Year Totals & Averages:** Any "9-year total revenue/profit" or average margin across FY 2016-17 to FY 2024-25 is invalid because FY `2020-21` is missing and FY `2023-24` is quarantined.
    
9.  **Profitability & Growth Without Balance-Sheet or Cash-Flow Context:** Revenue and profit alone cannot prove solvency, working capital health, free cash flow, tax obligations, or debt-service coverage—especially after a `₹1.20 crore` borrowing (`S1102`) and a Year-1 loss exceeding `3×` initial capital (`S1014` vs. `S1001`).
    
10.  **Assuming Debt-Free Status From `S1102` + `S1190`:** Offsetting `S1102` (`+₹1.20 cr`) against `S1190` (`-₹1.20 cr`) falsely declares the company debt-free when chronological order is broken and Charge IDs are absent.
     
11.  **Comparing FY 2022-23 (`crores`, 2 dp) Precision to `lakhs` (1 dp):** Small rounding differences up to `±₹0.50 lakh` exist in `S1204` relative to `±₹0.05 lakh` precision in `lakhs` filings.
     

### 5\. Edge Cases a Robust Application Should Handle

-   **Identifiers & Version Control:** Duplicate filing IDs with identical payloads (idempotent dedupe); duplicate IDs with _conflicting_ payloads (hard conflict quarantine—never auto-drop); multiple _distinct_ IDs for the same `(form, financial_year)` (revisions, corrigenda, resubmissions, or `CFS`/consolidated vs. standalone accounts); chained revisions (`Original → Revised 1 → Revised 2`); and missing or out-of-order IDs.
    
-   **Dates, Calendars & Statutory Deadlines:** Mixed date formats including ambiguous `DD/MM/YYYY` vs. `MM/DD/YYYY` (e.g., `05/10/2020`); separate storage of `effective_event_date`, `resolution/agm_date`, and `filed_date`; non-standard accounting years (extended first year up to 15–18 months, FY-end changes, leap-year 366-day years like FY 2019-20 and FY 2023-24 vs. 365-day years); same-day ordering ties (`S1130`/`S1131`); and dynamically updated statutory extensions (e.g., MCA COVID-19, V3 transition, and FY 2025-26 Circular 05/2026 waivers) so timely filings are never misflagged as defaults.
    
-   **Monetary Units, Currency & Scale Outliers:** Unit flips between filings (`rupees`, `thousands`, `lakhs`, `millions`, `crores`, `billions`); mixed currencies (e.g., foreign subsidiaries in USD/EUR); negative values denoted via parentheses `(310)` or trailing `CR/DR` strings; zero vs. `null` vs. omitted keys; significant-digit/rounding-precision loss across units; and automated **order-of-magnitude outlier detection** (e.g., `>10×` or `<0.1×` YoY jump while margin remains steady) that quarantines suspected unit typos without altering raw values.
    
-   **Corporate Action & Legal Domain Edge Cases:** Matching loan registration/modification/satisfaction strictly by **Charge ID** (handling partial repayments, charge modifications, refinancing, or multiple equal-amount facilities from the same bank); share-allotment splits (face value vs. securities premium, bonus/rights/ESOP/preference shares, buybacks, splits, consolidations, secondary transfers vs. primary issues); director edge cases (re-appointments, alternate/nominee/additional director regularization, temporary drop below minimum 2 directors, duplicate names resolved via DIN); and Section 131 NCLT-ordered vs. defective resubmission filings.
    
-   **Missing Data & Entity Governance:** Full-year gaps; late-filed historical catch-ups (backfill arriving months later); standalone vs. consolidated (`AOC-4 CFS`) double-counting; company name changes/CIN updates; strikes-off, mergers, or conversions (Private ↔ Public / LLP); and synthetic/placeholder data markers (`"note"` metadata).
    
-   **Lineage, Auditability & Non-Destructive State:** Clear separation between _raw immutable ingested values_, _normalized derived values_, and _human-verified overrides_ (with reviewer identity, timestamp, and supporting document reference), ensuring automated narratives never fabricate certainty around quarantined or incomplete periods.
    

### 6\. Independent Verification of Calculations

-   **Record & Form Counts:** 19 raw rows = `1` Incorporation + `10` Accounts (`9` unique after deduplicating `S1081`, across `8` unique FYs) + `3` Annual returns + `1` Share allotment + `1` Loan registered + `1` Loan repaid + `1` Director left + `1` Director joined. `6` rows have `financial_year: null` (`S1001`, `S1077`, `S1102`, `S1130`, `S1131`, `S1190`); `13` rows have non-null FY.
    
-   **Date Deltas:**
    
    -   `2016-07-11` to `2017-03-31` inclusive = `365 - (30 + 31 + 30 + 10)` = **264 days** (`264 / 365 = 72.33%`).
        
    -   `S1014` (`2017-10-28`) → `S1015` (`2017-11-26`) = `3 + 26` = **29 days**.
        
    -   `S1042` (`2018-10-30`) → `S1043` (`2018-11-29`) = `1 + 29` = **30 days**.
        
    -   `S1190` (`2019-06-30`) → `S1102` (`2020-01-20`) = `31+31+30+31+30+31+20` = **204 days**.
        
    -   `S1130`/`S1131` (`2020-12-02`) → `S1129` (`2021-01-12`) = `29 + 12` = **41 days**.
        
    -   `S1166` (`2022-10-27`) → `S1171` (`2022-12-15`) = `4 + 30 + 15` = **49 days**.
        
    -   `S1204` (`2023-10-29`) → `S1205` (`2023-11-28`) = `2 + 28` = **30 days**.
        
-   **Equity Ratios:** `S1077` = `4,500,000 / 15,000` = **₹300/share**. `S1014` loss ÷ `S1001` capital = `310,000 / 100,000` = **3.10×**.
    
-   **Margins & Growth (verified exact):**
    
    -   FY `2016-17`: `-3.10 / 18.40` = **\-16.85%**.
        
    -   FY `2017-18`: `4.10 / 96.40` = **4.25%**; Rev vs. `2016-17`: `(96.4 - 18.4) / 18.4` = **+423.91%** (vs. illustrative annualized `25.44`: **+278.94%**).
        
    -   FY `2018-19`: `18.20 / 214.70` = **8.48%**; Rev YoY: `(214.7 - 96.4) / 96.4` = **+122.72%**; Profit YoY: `(18.2 - 4.1) / 4.1` = **+343.90%**.
        
    -   FY `2019-20`: `-22.60 / 198.30` = **\-11.40%**; Rev YoY: `(198.3 - 214.7) / 214.7` = **\-7.64%**; Profit change: `-22.6 - 18.2` = **\-₹40.80 lakhs** (`-224.18%`).
        
    -   FY `2021-22` (`S1166`): `31.50 / 402.90` = **7.82%**. (`S1171`): `29.80 / 412.90` = **7.22%**. Delta: Rev `+10.0 / 402.9` = **+2.48%**; Profit `-1.7 / 31.5` = **\-5.40%**.
        
    -   2-year FY `2019-20` → `2021-22` (`S1171`): `(412.9 - 198.3) / 198.3` = **+108.22%**; $\text{CAGR} = \sqrt{412.9 / 198.3} - 1$ = **44.30%**.
        
    -   FY `2022-23`: `54.00 / 638.00` = **8.46%**; Rev YoY vs. `S1171`: `(638.0 - 412.9) / 412.9` = **+54.52%** (vs. `S1166`: **+58.35%**); Profit YoY vs. `S1171`: `(54.0 - 29.8) / 29.8` = **+81.21%** (vs. `S1166`: **+71.43%**).
        
    -   FY `2023-24` (`S1239`, literal): `0.77 / 8.91` = **8.64%**; vs. `2022-23`: Rev **\-98.60%**, Profit **\-98.57%**; to `2024-25`: Rev **+12,521.77%**, Profit **+13,185.71%**. Hypothetical `crores`: Rev vs. `2022-23` `253 / 638` = **+39.66%**, to `2024-25` `233.6 / 891` = **+26.22%**; Profit vs. `2022-23` `23 / 54` = **+42.59%**, to `2024-25` `25.3 / 77` = **+32.86%**.
        
    -   FY `2024-25`: `102.30 / 1,124.60` = **9.10%**; 2-year vs. `2022-23`: Rev `(1124.6 - 638.0) / 638.0` = **+76.27%**, $\text{CAGR} = \sqrt{1124.6 / 638.0} - 1$ = **32.77%**; Profit `(102.3 - 54.0) / 54.0` = **+89.44%**, $\text{CAGR} = \sqrt{102.3 / 54.0} - 1$ = **37.64%**.
        
-   **Incomplete Subtotals (7 active uncontested years):** Revenue `18.40 + 96.40 + 214.70 + 198.30 + 412.90 + 638.00 + 1,124.60` = **₹2,703.30 lakhs** (`₹27.0330 crore`). Profit `(-3.10 - 22.60) + (4.10 + 18.20 + 29.80 + 54.00 + 102.30) = -25.70 + 208.40` = **₹182.70 lakhs** (`₹1.8270 crore`).
    

### 7\. Unresolved Uncertainties (Cannot Be Resolved From This Dataset Alone)

1.  **True Unit & Magnitude of FY `2023-24` (`S1239`):** Whether `8.91` / `0.77` represents actual lakhs or mislabeled crores (requires the signed AOC-4 PDF / XBRL attachment).
    
2.  **True Chronology & Identity of Loans (`S1102` vs. `S1190`):** Whether both entries reference the same ₹1.20 crore loan with a wrong date on `S1190` (or `S1102`), or two separate facilities; plus Charge ID, security/collateral, interest rate, tenure, repayment terms, and current open debt balance (requires MCA Index of Charges, `CHG-1`/`CHG-4`/`CHG-8`, sanction letter, and lender no-dues certificate).
    
3.  **Cause of Missing FY `2020-21` Accounts & 6 Missing Annual Returns:** Whether these reflect upstream scraping omissions or statutory non-compliance defaults on MCA (requires live MCA master data / filing history check).
    
4.  **FY `2025-26` Filing Status:** Whether accounts/returns are already filed after the snapshot date or still pending ahead of the 31 Dec 2026 / 31 Jan 2027 extended deadlines.
    
5.  **Legal Basis & Reason for FY `2021-22` Revision (`S1166` → `S1171`):** Why revenue rose by ₹10.00 lakh while profit declined by ₹1.70 lakh, and whether `S1171` had NCLT approval under Section 131 or followed another correction/resubmission route (requires comparative audited financials, Board's report, auditor's report, and NCLT/ROC order if applicable).
    
6.  **Definitions of Financial Line Items & Missing Financial Statements:** Whether `revenue` excludes GST/other income, whether `profit` is PBT or PAT, and all balance-sheet/cash-flow metrics (assets, liabilities, debt, cash, inventory, net worth, tax expense, dividends, and promoter loans—especially how FY 2016-17's ₹3.10 lakh loss was funded).
    
7.  **Exact Share Capital Structure & Ownership History:** Whether `S1001`'s `₹1,00,000` is authorized or paid-up capital; the face value vs. securities premium split, share class, and allottee list for `S1077` (`15,000` shares at `₹300`); and when, how, and to whom shareholders changed from `2` to `5` between FY 2017-18 and FY 2022-23 (requires `SPICe+`/MoA, `PAS-3`, valuation report, share register, and missing `MGT-7`/`MGT-7A` filings).
    
8.  **Governance & Director Details:** DINs, designations (executive/independent/additional), residency compliance, exact effective event dates (vs. `filed` dates), and the circumstances behind Arvind Rao's exit and Farah Khan's appointment (requires `DIR-12` forms and resignation/appointment letters).
    
9.  **Commercial Operations Start Date & Annual AGM Dates:** Actual commercial commencement date in FY 2016-17 (to test any annualized comparison) and exact AGM dates across all years (to definitively verify statutory timeliness of AOC-4 and MGT-7/7A filings, including `S1129` on 12 Jan 2021).
    
10.  **Source Provenance of Duplicate `S1081`:** Whether the ISO vs. `DD/MM/YYYY` duplicate originated from an upstream portal export glitch or a dual-source merge (confirm via SRN receipts and document hashes), and whether Tarangini meets all small-company eligibility criteria (capital and non-holding/non-subsidiary tests).

---

**Prompt**

Continue from your previous audit of Tarangini Packaging
Private Limited and the original filings.json dataset.

I have reviewed your findings and made the following product
decisions.

  deadline claims.
  coverage solely because of the current date.
  the dataset lacks unique loan identifiers.

The application is now being implemented independently by
another AI coding agent using React and TypeScript.

Your role has changed to an independent senior QA engineer
performing black-box testing.

Do not generate the application implementation or UI.

Your task is to design a rigorous, practical test suite that
can detect financial errors, incorrect assumptions and fragile
data-processing logic.

PART 1 — REFERENCE RESULTS

Independently calculate the expected output of the original
dataset.

Include:


Show your arithmetic where useful.

PART 2 — ADVERSARIAL TESTING

Design a maximum of 15 high-value test cases covering:


For each case provide:


PART 3 — SYNTHETIC JSON FIXTURES

Provide five small, valid, copy-paste-ready JSON datasets
that test the most important failure conditions.

Follow the structure of the supplied JSON.

Use fictional company names and different filing IDs,
financial years and amounts to expose hardcoded logic.

Provide the expected financial results and data quality
findings for each fixture.

PART 4 — TEST INVARIANTS

Identify properties that should remain true regardless
of the input data.

Examples include processing the same dataset in another order,
adding an equivalent duplicate and converting equivalent
financial figures between units.

PART 5 — USER EXPERIENCE QA

Prepare a short manual checklist for:


CONSTRAINTS

Keep all recommendations relevant to a three-hour take-home
assignment.

Avoid speculative regulatory claims and unnecessary features.

Prioritize defects that would produce incorrect financial
information or undermine user trust.

Do not assume that the implementation is correct.

Your objective is to find ways the implementation could fail,
not to confirm that it works.

---

**Gemini**

This black-box QA specification translates the supplied `filings.json` dataset and agreed product decisions into exact reference assertions, adversarial tests, reusable fixtures, invariants, and a manual UI checklist scoped to a three-hour take-home build. Out-of-scope regulatory, solvency, deadline, and post-dataset-year checks (e.g., FY `2025-26`) are intentionally excluded.

### PART 1 — Reference Results (`filings.json`)

**Summary Metrics**

-   **Raw record count:** `19` array entries (`10` `Accounts`, `3` `Annual return`, `1` `Incorporation`, `1` `Share allotment`, `1` `Loan registered`, `1` `Loan repaid`, `1` `Director left`, `1` `Director joined`).
    
-   **Unique filing IDs:** `18` (`17` non-duplicate IDs + `1` duplicated ID, `S1081`).
    
-   **Financial reporting coverage:** `FY 2016-17` through `FY 2024-25` (`9` financial years spanned; **no years added beyond `2024-25`**). `Accounts` present for `8` of `9` FYs; `Annual return` present for `3` of `9` FYs (`2016-17`, `2017-18`, `2022-23`).
    
-   **Records with `financial_year: null`:** `6` (`S1001`, `S1077`, `S1102`, `S1130`, `S1131`, `S1190`).
    
-   **Duplicate records:** `2` raw rows sharing `id: "S1081"` — `filed: "29/10/2019"` and `filed: "2019-10-29"` — semantically identical (`FY 2018-19`, `lakhs`, revenue `214.7`, profit `18.2`). Deduplicated count: `1`.
    
-   **Superseded records:** `S1166` (`FY 2021-22`, `filed: "2022-10-27"`, revenue `402.9` lakhs, profit `31.5` lakhs) superseded by `S1171` (`FY 2021-22`, `filed: "2022-12-15"`, `note: "Revised"`, revenue `412.9` lakhs, profit `29.8` lakhs; `+49` days later).
    
-   **Missing information (distinct from suspicious data):**
    
    -   Missing `Accounts`: `FY 2020-21` (must render as unavailable/`null`, never `0`).
        
    -   Missing `Annual return`: `FY 2018-19`, `2019-20`, `2020-21`, `2021-22`, `2023-24`, `2024-25` (`6` years).
        
    -   Missing schema fields: no unique loan/charge identifiers across `S1102`/`S1190`, no `effective_date` distinct from `filed`, no `revenue`/`profit` accounting basis label, no share face-value/premium split.
        
-   **Suspicious information (flagged, NOT silently altered):**
    
    -   `S1239` (`FY 2023-24`): reported as `unit: "lakhs"`, revenue `8.91` (`891,000` INR), profit `0.77` (`77,000` INR). Preserved verbatim with warning; as-reported revenue drops `-98.60%` vs. `2022-23` and jumps `+12,521.77%` into `2024-25`, while profit margin (`8.64%`) matches adjacent years (`8.46%` / `9.10%`).
        
    -   `S1102` vs. `S1190`: `Loan repaid` (`2019-06-30`) is dated `204` days **before** `Loan registered` (`2020-01-20`) with identical `lender` (`"Sample Bank"`) and `amount_inr` (`12,000,000`), and `S1190`'s ID sits later in source order. Flagged as a **potential conflict** (unique loan IDs are absent, so same-loan vs. two-loan cannot be confirmed).
        
    -   Minor ID/date inversion: `S1129` (`filed: "2021-01-12"`) has a lower ID than `S1130`/`S1131` (`filed: "2020-12-02"`, `41` days earlier).
        
    -   Mixed source units (`rupees`, `lakhs`, `crores`) and precision shift (`S1204` `crores` at 2 dp = `₹100,000` step vs. `lakhs` at 1 dp = `₹10,000` step).
        
    -   Partial initial period: `S1001` incorporation `2016-07-11` → `FY 2016-17` covers at most `264` days (`21 + 31 + 30 + 31 + 30 + 31 + 31 + 28 + 31 = 264`).
        
-   **Top-level dataset notice:** `"note": "This company and every figure are made up."` — should remain visible or acknowledged as synthetic input metadata.
    

#### Selected Accounts, Integer INR Conversion & Profit Margins

Conversion factors: `rupees × 1`, `lakhs × 100,000`, `crores × 10,000,000`. All figures preserve source values verbatim and retain exact source IDs.

| FY | Selected ID (Raw Unit) | Raw `rev` / `profit` | Revenue (Integer INR) | Profit (Integer INR) | Profit Margin (`profit / rev`) | Data Quality Status | Annual Return (`shareholders`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `2016-17` | `S1014` (`rupees`) | `1840000` / `-310000` | `1,840,000` | `-310,000` | `-16.85%` (`-16.8478%`) | Partial period (`≤264` days) | `S1015` (`2`) |
| `2017-18` | `S1042` (`lakhs`) | `96.4` / `4.1` | `9,640,000` | `410,000` | `4.25%` (`4.2531%`) | Valid (unit changed from `rupees`) | `S1043` (`2`) |
| `2018-19` | `S1081` (`lakhs`) | `214.7` / `18.2` | `21,470,000` | `1,820,000` | `8.48%` (`8.4769%`) | **Deduplicated** (`2` identical rows; mixed date) | Missing |
| `2019-20` | `S1129` (`lakhs`) | `198.3` / `-22.6` | `19,830,000` | `-2,260,000` | `-11.40%` (`-11.3969%`) | Valid (negative profit; ID order inversion) | Missing |
| `2020-21` | None | — | `null` | `null` | `null` | **Missing** (no `Accounts` supplied) | Missing |
| `2021-22` | `S1171` (`lakhs`) | `412.9` / `29.8` | `41,290,000` | `2,980,000` | `7.22%` (`7.2172%`) | **Revised** (`S1166` superseded) | Missing |
| `2022-23` | `S1204` (`crores`) | `6.38` / `0.54` | `63,800,000` | `5,400,000` | `8.46%` (`8.4639%`) | Valid (unit changed; coarser rounding) | `S1205` (`5`) |
| `2023-24` | `S1239` (`lakhs`) | `8.91` / `0.77` | `891,000` | `77,000` | `8.64%` (`8.6420%`) | **Suspicious** (preserved as reported + warning) | Missing |
| `2024-25` | `S1266` (`lakhs`) | `1124.6` / `102.3` | `112,460,000` | `10,230,000` | `9.10%` (`9.0966%`) | Valid (unit reverted to `lakhs`) | Missing |

_Superseded audit row (excluded from active totals/charts):_ `S1166` (`FY 2021-22`, `lakhs`, `402.9` / `31.5`) → `40,290,000` INR / `3,150,000` INR (`7.82%` margin). Revision delta (`S1171 - S1166`): revenue `+1,000,000` INR (`+2.48%`), profit `-170,000` INR (`-5.40%`), margin `-0.60` percentage points.

#### Reference Arithmetic & Period Comparisons

-   **Incomplete subtotals** (must NOT be labeled a complete 9-year total):
    
    -   `7` uncontested active years (excluding missing `2020-21`, superseded `S1166`, and suspicious `S1239`):
        
        -   Revenue: `1,840,000 + 9,640,000 + 21,470,000 + 19,830,000 + 41,290,000 + 63,800,000 + 112,460,000 = 270,330,000` INR.
            
        -   Profit: `-310,000 + 410,000 + 1,820,000 - 2,260,000 + 2,980,000 + 5,400,000 + 10,230,000 = 18,270,000` INR.
            
    -   `8` reported active years (including as-reported `S1239`, still missing `2020-21`):
        
        -   Revenue: `270,330,000 + 891,000 = 271,221,000` INR.
            
        -   Profit: `18,270,000 + 77,000 = 18,347,000` INR.
            
-   **Key deltas for verification (consecutive vs. non-consecutive):**
    
    -   `2016-17 → 2017-18` (caution: partial initial FY): revenue `+7,800,000` INR (`+423.91%`); profit `+720,000` INR (crosses zero; `%` misleading).
        
    -   `2017-18 → 2018-19` (valid YoY): revenue `+11,830,000` INR (`1183/964 = +122.72%`); profit `+1,410,000` INR (`141/41 = +343.90%`).
        
    -   `2018-19 → 2019-20` (valid YoY): revenue `-1,640,000` INR (`-164/2147 = -7.64%`); profit `-4,080,000` INR (`-408/182 = -224.18%`, swing to loss).
        
    -   `2019-20 → 2021-22` (`2`\-year gap, **not YoY**): revenue `+21,460,000` INR (`+108.22%`); profit `+5,240,000` INR (crosses zero).
        
    -   `2021-22 (S1171) → 2022-23` (valid YoY, precision shift): revenue `+22,510,000` INR (`2251/4129 = +54.52%`); profit `+2,420,000` INR (`242/298 = +81.21%`).
        
    -   `2022-23 → 2023-24` (**suspicious — warn**): as-reported revenue `-62,909,000` INR (`-98.60%`); profit `-5,323,000` INR (`-98.57%`).
        
    -   `2023-24 → 2024-25` (**suspicious — warn**): as-reported revenue `+111,569,000` INR (`+12,521.77%`); profit `+10,153,000` INR (`+13,185.71%`).
        
    -   `2022-23 → 2024-25` (`2`\-year comparison skipping flagged `S1239`): revenue `+48,660,000` INR (`4866/6380 = +76.27%`); profit `+4,830,000` INR (`483/540 = +89.44%`).
        

_(Note for QA only — NOT an expected active value: if `S1239`'s unit were hypothetically `"crores"`, values would be `89,100,000` / `7,700,000` INR. Confirm the app does **not** substitute those figures into tables, KPIs, or charts.)_

#### Corporate Timeline Events (Sorted by Normalized `filed` Date)

| Normalized `filed` | ID | Event | Original Key Values & Notes |
| --- | --- | --- | --- |
| `2016-07-11` | `S1001` | Incorporation | `directors`: `["Meera Joshi", "Arvind Rao"]`; `capital_inr`: `100,000` |
| `2019-02-15` | `S1077` | Share allotment | `shares`: `15,000`; `raised_inr`: `4,500,000` (implied `₹300/share` = `4,500,000 / 15,000`) |
| `2019-06-30` | `S1190` | Loan repaid | `lender`: `"Sample Bank"`; `amount_inr`: `12,000,000` — **potential conflict** (`204` days before `S1102`; no unique loan ID) |
| `2020-01-20` | `S1102` | Loan registered | `lender`: `"Sample Bank"`; `amount_inr`: `12,000,000` — **potential conflict** paired with `S1190` |
| `2020-12-02` | `S1130` | Director left | `name`: `"Arvind Rao"` (same-day tie with `S1131`; order ambiguous) |
| `2020-12-02` | `S1131` | Director joined | `name`: `"Farah Khan"` (same-day tie with `S1130`; order ambiguous) |

Non-corporate-event governance snapshots: `S1015` (`2017-11-26`, `FY 2016-17`, `shareholders: 2`), `S1043` (`2018-11-29`, `FY 2017-18`, `shareholders: 2`), `S1205` (`2023-11-28`, `FY 2022-23`, `shareholders: 5`, `+3` net across a 4-year gap with missing returns).

### PART 2 — Adversarial Test Cases (`15` Max)

| ID | Bug Exposed | Input / Exact Modification to `filings.json` | Expected Behaviour | Failure Condition | Priority |
| --- | --- | --- | --- | --- | --- |
| `T01` | Empty-state crashes, `min`/`max` on empty array, `NaN` totals | `{"company": "Empty Co", "filings": []}` | Clean empty state; `0` records, no fabricated years, no console errors | Uncaught exception, `Infinity`/`NaN`, blank screen, or hardcoded Tarangini text | **P0** |
| `T02` | One bad row breaking the entire dataset or silently coercing `null`/`string` | Append `{"id": "S999", "form": "Accounts", "filed": "2024-10-01", "financial_year": "2023-24", "unit": "lakhs", "revenue": "bad", "profit": null}` and `{}` | Quarantines malformed rows with specific warnings; valid siblings still render accurately | Whole app crashes, `"bad"` treated as `0`, `null` rendered as `0`, or string concatenation in sums | **P0** |
| `T03` | Blind deduplication by `id` alone dropping conflicting financial figures | On row #8 (`S1081`, `"2019-10-29"`), change `revenue` from `214.7` to `250.0` | Flags **conflicting duplicate ID** (`S1081`); retains both values for inspection and does not silently pick one | Silently keeps first/last row, averages `232.35`, or sums `464.7` | **P0** |
| `T04` | Hardcoded 2-filing revision logic or relying on ID order instead of `filed` date | For `FY 2021-22`, append `{"id": "S1169", "form": "Accounts", "filed": "2023-01-10", "financial_year": "2021-22", "unit": "lakhs", "revenue": 420.0, "profit": 30.0, "note": "Revised"}` (lower ID than `S1171`, newer date) | Selects `S1169` (`2023-01-10`) as active; marks both `S1166` and `S1171` superseded in audit trail | Selects `S1171` by higher ID (`S1171 > S1169`), double-counts `3` filings, or drops `S1166` from history | **P0** |
| `T05` | Silently assuming latest date is a revision when no `"Revised"` marker exists | On `S1171`, remove `"note": "Revised"` | Flags **multiple `Accounts` for `FY 2021-22` without explicit revision marker**; does not sum or silently erase `S1166` | Sums `815.8` lakhs, silently discards `S1166` with zero warning, or claims `"Revised"` when field is absent | **P0** |
| `T06` | Defaulting unknown `unit` to `"lakhs"` or `"rupees"` | On `S1266`, change `"unit": "lakhs"` to `"unit": "millions"` (or `"unspecified"`) | Rejects unverified conversion; preserves raw `1124.6` / `102.3` and flags unsupported/unknown unit; excludes from INR totals | Silently multiplies by `100,000`, `1`, or `1,000,000` without warning, or drops the row silently | **P0** |
| `T07` | JS `Date` rollover (`Feb 30` → `Mar 2`) & US `MM/DD` misparsing | Change row #7 `S1081` `filed` to `"05/06/2019"` and append an `Accounts` row with `"filed": "2023-02-30"` | Flags `"05/06/2019"` as format-ambiguous (`DD/MM` vs. `MM/DD`) and `"2023-02-30"` as invalid calendar date | Silently converts `"2023-02-30"` to `"2023-03-02"` or assumes `"05/06/2019"` is May 6 without flagging ambiguity | **P1** |
| `T08` | Division-by-zero in profit margin (`profit / 0`) | Change `S1014` `revenue` from `1840000` to `0` (keep `profit: -310000`) | Displays revenue `0` INR, profit `-310,000` INR, margin `N/A` / `Undefined` (never crashes) | Displays `NaN%`, `-Infinity%`, `0%`, or breaks chart rendering | **P0** |
| `T09` | Broken sign handling, clipped bars, or nonsensical `%` growth across zero | Original `S1014` (`-310,000`) and `S1129` (`-2,260,000`), plus change `S1042` `profit` to `-4.1` | Renders negative signs/parentheses accurately, negative bars below zero, accurate negative margins, and avoids misleading `%` growth across sign flips | Takes `abs()`, flips negative to positive, truncates minus sign on mobile, or reports misleading `+232%` turnaround across `0` | **P0** |
| `T10` | Treating absent FYs as `0` or interpolating straight lines across gaps | Delete `S1129` (`FY 2019-20`) in addition to missing `2020-21` (2-year gap: `2019-20` & `2020-21`) | Shows both `2019-20` and `2020-21` as missing (never `0`); does not label `2018-19 → 2021-22` as `"YoY"` | Draws `0` on chart, fills missing values by linear average, or computes `"YoY growth"` skipping 2 years | **P0** |
| `T11` | Dependence on input JSON array order | Reverse `filings` array completely (`S1266` first, `S1001` last) | Produces identical normalized values, active accounts, warnings, subtotals, and date-sorted timeline | Changes selected revision, flips YoY direction, changes dedupe survivor, or displays reversed timeline | **P0** |
| `T12` | Naive `amount`\-based loan netting creating fake `"debt-free"` status | Append `S1280` (`Loan registered`, `2021-03-01`, `"Sample Bank"`, `12000000`) and `S1281` (`Loan repaid`, `2022-04-01`, `"Sample Bank"`, `12000000`) | Lists all `4` loan events with missing-ID warning; flags `S1190` chronology conflict; does not assert net outstanding debt | Cancels loans pairwise to `0` and declares `"All loans repaid"` or attaches `S1190` to `S1280` silently | **P1** |
| `T13` | Fixed-width headers, broken wrapping, overlapping badges | Replace `company` with a `180`\-character company name containing hyphens and parentheses | Wraps cleanly at `360px` and `1280px` with no horizontal overflow and readable full name (tooltip/wrap) | Clips company name permanently, pushes KPI cards off-screen, or overlaps action/warning badges | **P2** |
| `T14` | Main-thread freeze, `O(n²)` dedupe/sort slowdown, unreadable charts | Repeat 500 synthetic filings across 10 years (mixed `Accounts`, events, duplicates) | Loads/renders smoothly (`<2s` interactive on laptop), aggregates correctly without duplicate lag or broken layout | Browser tab freezes/crashes, unreadable overlapping chart axis labels, or dropped records | **P2** |
| `T15` | Hardcoded `S1239` / `2023-24` check or auto-multiplying by `100` | Change `S1239` `revenue` to `891.0` / `profit` to `77.0` (removes anomaly) AND separately change `S1042` `revenue` to `0.96` / `profit` to `0.04` (injects `~100×` anomaly in `2017-18`) | Warning disappears for `S1239` and **appears** on `S1042` (`2017-18`) with values preserved as reported (`96,000` / `4,000` INR) | Keeps hardcoded warning on `FY 2023-24`, misses `S1042`, or auto-multiplies `S1042` by `100` | **P0** |

### PART 3 — Synthetic JSON Fixtures

All five fixtures follow the exact `filings.json` structure and use fictional companies, IDs, financial years, and figures to expose hardcoded assumptions.

#### Fixture 1 (`FX1`) — Conflicting Duplicate ID & 3-Version Out-of-Order Revision Chain

```
{
  "note": "Synthetic QA fixture FX1 — conflicting duplicate and out-of-order revisions.",
  "company": "Kaveri Precision Tools Private Limited",
  "filings": [
    {
      "id": "K901",
      "form": "Incorporation",
      "filed": "2019-04-15",
      "financial_year": null,
      "directors": ["Aarti Gokhale", "Vikram Menon"],
      "capital_inr": 500000
    },
    {
      "id": "K902",
      "form": "Accounts",
      "filed": "2020-10-10",
      "financial_year": "2019-20",
      "unit": "lakhs",
      "revenue": 80.0,
      "profit": 12.0
    },
    {
      "id": "K902",
      "form": "Accounts",
      "filed": "2020-10-10",
      "financial_year": "2019-20",
      "unit": "lakhs",
      "revenue": 80.0,
      "profit": 16.0
    },
    {
      "id": "K903",
      "form": "Accounts",
      "filed": "2021-10-12",
      "financial_year": "2020-21",
      "unit": "lakhs",
      "revenue": 120.0,
      "profit": 10.0
    },
    {
      "id": "K919",
      "form": "Accounts",
      "filed": "2021-11-05",
      "financial_year": "2020-21",
      "unit": "lakhs",
      "revenue": 125.0,
      "profit": 9.0,
      "note": "Revised"
    },
    {
      "id": "K909",
      "form": "Accounts",
      "filed": "2021-12-18",
      "financial_year": "2020-21",
      "unit": "lakhs",
      "revenue": 124.0,
      "profit": 11.5,
      "note": "Revised"
    }
  ]
}
```

-   **Expected financial results:** Raw count `6`; unique IDs `5`.
    
    -   `FY 2019-20` (`K902` conflict): Revenue `8,000,000` INR; profit **unresolved conflict** (`1,200,000` INR / `15.00%` vs. `1,600,000` INR / `20.00%`). Must NOT average or sum.
        
    -   `FY 2020-21` (selected `K909`, latest `filed: "2021-12-18"` despite lower ID than `K919`): Revenue `12,400,000` INR; profit `1,150,000` INR; margin **`9.27%`** (`115/1240`). Superseded: `K903` (`12,000,000` / `1,000,000`, `8.33%`) and `K919` (`12,500,000` / `900,000`, `7.20%`).
        
-   **Expected findings:** Conflicting duplicate ID (`K902`), `2` superseded revisions for `FY 2020-21`, ID-vs-date inversion (`K909` after `K919`), `FY 2019-20` partial initial year (from `2019-04-15`), `Annual return` missing for both years.
    

#### Fixture 2 (`FX2`) — Zero Revenue, Off-Year `100×` Anomaly & Unknown Unit

```
{
  "note": "Synthetic QA fixture FX2 — zero revenue, non-2023-24 unit anomaly, unknown unit.",
  "company": "Deccan Coldchain Logistics Private Limited",
  "filings": [
    {
      "id": "D401",
      "form": "Incorporation",
      "filed": "2016-05-01",
      "financial_year": null,
      "directors": ["Nikhil Menon", "Sunita Verma"],
      "capital_inr": 250000
    },
    {
      "id": "D402",
      "form": "Accounts",
      "filed": "2017-09-20",
      "financial_year": "2016-17",
      "unit": "rupees",
      "revenue": 0,
      "profit": -250000
    },
    {
      "id": "D403",
      "form": "Accounts",
      "filed": "2018-09-25",
      "financial_year": "2017-18",
      "unit": "crores",
      "revenue": 4.2,
      "profit": 0.42
    },
    {
      "id": "D404",
      "form": "Accounts",
      "filed": "2019-09-28",
      "financial_year": "2018-19",
      "unit": "lakhs",
      "revenue": 5.15,
      "profit": 0.52
    },
    {
      "id": "D405",
      "form": "Accounts",
      "filed": "2020-09-30",
      "financial_year": "2019-20",
      "unit": "lakhs",
      "revenue": 640.0,
      "profit": 65.0
    },
    {
      "id": "D406",
      "form": "Accounts",
      "filed": "2021-09-29",
      "financial_year": "2020-21",
      "unit": "unspecified",
      "revenue": 710.5,
      "profit": 72.1
    }
  ]
}
```

-   **Expected financial results:** Raw count `6`; unique IDs `6`.
    
    -   `FY 2016-17` (`D402`, `≤335` days): Rev `0` INR; Profit `-250,000` INR; Margin **`N/A`** (no `NaN`/`Infinity`).
        
    -   `FY 2017-18` (`D403`): Rev `42,000,000` INR; Profit `4,200,000` INR; Margin **`10.00%`**.
        
    -   `FY 2018-19` (`D404`, **preserved as reported + warning**): Rev `515,000` INR; Profit `52,000` INR; Margin **`10.10%`** (`52/515`); as-reported YoY Rev `-98.77%`, Profit `-98.76%`.
        
    -   `FY 2019-20` (`D405`): Rev `64,000,000` INR; Profit `6,500,000` INR; Margin **`10.16%`** (`65/640`); vs. `D404` as-reported Rev `+12,327.18%`, Profit `+12,400.00%`.
        
    -   `FY 2020-21` (`D406`): Unit `"unspecified"` → INR conversion **unavailable** (`null`), raw `710.5` / `72.1` preserved.
        
    -   Uncontested subtotal (`D402`, `D403`, `D405`): Rev `106,000,000` INR; Profit `10,450,000` INR (excluding suspicious `D404` and unconverted `D406`). Including as-reported `D404`: Rev `106,515,000` INR; Profit `10,502,000` INR.
        
-   **Expected findings:** Suspicious `100×` swing on `FY 2018-19` (exposes hardcoded `2023-24` rules), unknown unit on `D406` (distinct from missing FY), zero-revenue guard on `D402`, partial initial year.
    

#### Fixture 3 (`FX3`) — Shuffled Order, Missing Year & Multiple Equal Loans From Same Lender

```
{
  "note": "Synthetic QA fixture FX3 — shuffled order, missing gap year, multiple equal loans.",
  "company": "Malabar Marine Components Private Limited",
  "filings": [
    {
      "id": "M510",
      "form": "Loan repaid",
      "filed": "2018-01-15",
      "financial_year": null,
      "lender": "Coastal Bank",
      "amount_inr": 5000000
    },
    {
      "id": "M509",
      "form": "Accounts",
      "filed": "2020-10-15",
      "financial_year": "2019-20",
      "unit": "lakhs",
      "revenue": 300.0,
      "profit": -15.0
    },
    {
      "id": "M508",
      "form": "Loan registered",
      "filed": "2019-11-15",
      "financial_year": null,
      "lender": "Coastal Bank",
      "amount_inr": 5000000
    },
    {
      "id": "M505",
      "form": "Loan repaid",
      "filed": "2019-02-01",
      "financial_year": null,
      "lender": "Coastal Bank",
      "amount_inr": 5000000
    },
    {
      "id": "M503",
      "form": "Accounts",
      "filed": "2018-10-12",
      "financial_year": "2017-18",
      "unit": "lakhs",
      "revenue": 200.0,
      "profit": 20.0
    },
    {
      "id": "M502",
      "form": "Loan registered",
      "filed": "2018-04-10",
      "financial_year": null,
      "lender": "Coastal Bank",
      "amount_inr": 5000000
    },
    {
      "id": "M501",
      "form": "Incorporation",
      "filed": "2017-04-05",
      "financial_year": null,
      "directors": ["Rohan Kulkarni", "Divya Nair"],
      "capital_inr": 1000000
    }
  ]
}
```

-   **Expected financial results:** Raw count `7`; unique IDs `7`.
    
    -   `FY 2017-18` (`M503`, `≤361` days): Rev `20,000,000` INR; Profit `2,000,000` INR; Margin **`10.00%`**.
        
    -   `FY 2018-19`: **Missing** (`null`, not `0`).
        
    -   `FY 2019-20` (`M509`): Rev `30,000,000` INR; Profit `-1,500,000` INR; Margin **`-5.00%`**.
        
    -   `2`\-year delta (`2017-18 → 2019-20`, **not YoY**): Rev `+10,000,000` INR (`+50.00%`); Profit `-3,500,000` INR (sign flip). Reported `2`\-year subtotal: Rev `50,000,000` INR; Profit `500,000` INR.
        
-   **Expected findings:** Timeline sorted strictly by `filed` (`M501` → `M510` → `M502` → `M505` → `M508`), **not** array or ID order. Potential loan chronology conflict (`M510` `2018-01-15` precedes `M502` by `85` days and `M508` by `669` days); **no claim of `₹0` debt or paired cancellation** because unique loan IDs are absent. Missing `FY 2018-19` clearly separated from suspicious loan events.
    

#### Fixture 4 (`FX4`) — Unmarked Multi-Account FY, Equivalent-Unit Duplicate & Multi-Year Gap

```
{
  "note": "Synthetic QA fixture FX4 — equivalent-unit duplicate, unmarked duplicate FY, 2-year gap.",
  "company": "Vindhya Solar Systems Private Limited",
  "filings": [
    {
      "id": "V701",
      "form": "Incorporation",
      "filed": "2019-04-01",
      "financial_year": null,
      "directors": ["Asha Deshmukh", "Kabir Seth"],
      "capital_inr": 100000
    },
    {
      "id": "V702",
      "form": "Accounts",
      "filed": "01/10/2020",
      "financial_year": "2019-20",
      "unit": "rupees",
      "revenue": 10000000,
      "profit": 500000
    },
    {
      "id": "V702",
      "form": "Accounts",
      "filed": "2020-10-01",
      "financial_year": "2019-20",
      "unit": "lakhs",
      "revenue": 100.0,
      "profit": 5.0
    },
    {
      "id": "V703",
      "form": "Accounts",
      "filed": "2021-10-01",
      "financial_year": "2020-21",
      "unit": "lakhs",
      "revenue": 150.0,
      "profit": 15.0
    },
    {
      "id": "V706",
      "form": "Accounts",
      "filed": "2021-11-20",
      "financial_year": "2020-21",
      "unit": "lakhs",
      "revenue": 158.0,
      "profit": 12.5
    },
    {
      "id": "V709",
      "form": "Accounts",
      "filed": "2024-10-15",
      "financial_year": "2023-24",
      "unit": "crores",
      "revenue": 3.2,
      "profit": 0.32
    }
  ]
}
```

-   **Expected financial results:** Raw count `6`; unique IDs `5`.
    
    -   `FY 2019-20` (`V702` mathematically equivalent duplicate: `10,000,000` INR = `100.0` lakhs; `500,000` INR = `5.0` lakhs): Margin **`5.00%`**. (`"01/10/2020"` is ambiguous standalone `DD/MM` vs. `MM/DD` — flag ambiguity or document reconciliation against `"2020-10-01"`.)
        
    -   `FY 2020-21` (**two distinct IDs, neither marked `"Revised"`**): `V703` (`15,000,000` / `1,500,000`, `10.00%`) vs. `V706` (`15,800,000` / `1,250,000`, **`7.91%`**, `125/1580`). Flag for review; do NOT sum (`30,800,000`) or silently label `"Revised"`.
        
    -   `FY 2021-22` & `FY 2022-23`: **Both missing** (`null`, `2` consecutive gap years).
        
    -   `FY 2023-24` (`V709`): Rev `32,000,000` INR; Profit `3,200,000` INR; Margin **`10.00%`**.
        
-   **Expected findings:** Equivalent-unit dedupe test on `V702`, ambiguous-date check on `"01/10/2020"`, unmarked competing filings for `FY 2020-21`, `2`\-year missing gap (`2021-22`, `2022-23`).
    

#### Fixture 5 (`FX5`) — Malformed Fields, Invalid Date, Same-Day Director Tie & Long Name

```
{
  "note": "Synthetic QA fixture FX5 — invalid date, wrong types, same-day tie, long name.",
  "company": "Shri Raghavendra Industrial Packaging and Corrugated Box Manufacturing Solutions Private Limited (Unit II - Export Division, Formerly Known As Raghavendra Paper Mills)",
  "filings": [
    {
      "id": "R101",
      "form": "Incorporation",
      "filed": "2021-04-01",
      "financial_year": null,
      "directors": ["Priya Iyer", "Sanjay Rao"],
      "capital_inr": 200000
    },
    {
      "id": "R102",
      "form": "Accounts",
      "filed": "2022-10-20",
      "financial_year": "2021-22",
      "unit": "lakhs",
      "revenue": 50.0,
      "profit": 5.0
    },
    {
      "id": "R103",
      "form": "Accounts",
      "filed": "2023-02-30",
      "financial_year": "2022-23",
      "unit": "lakhs",
      "revenue": 75.0,
      "profit": 7.5
    },
    {
      "id": "R104",
      "form": "Accounts",
      "filed": "2024-10-15",
      "financial_year": "2023-24",
      "unit": "lakhs",
      "revenue": "88.5",
      "profit": null
    },
    {
      "id": "R105",
      "form": "Director left",
      "filed": "2023-06-15",
      "financial_year": null,
      "name": "Sanjay Rao"
    },
    {
      "id": "R106",
      "form": "Director joined",
      "filed": "2023-06-15",
      "financial_year": null,
      "name": "Ananya Bose"
    },
    {
      "id": "R107",
      "form": "Accounts",
      "filed": "2025-10-18",
      "financial_year": "2024-25",
      "unit": "lakhs",
      "revenue": 112.4,
      "profit": -4.2
    }
  ]
}
```

-   **Expected financial results:** Raw count `7`; unique IDs `7`.
    
    -   `FY 2021-22` (`R102`): Rev `5,000,000` INR; Profit `500,000` INR; Margin **`10.00%`**.
        
    -   `FY 2022-23` (`R103`): Invalid `filed` date (`"2023-02-30"` — must NOT roll over to `"2023-03-02"`). Financial values (`7,500,000` / `750,000`, `10.00%`) either flagged with date error or quarantined transparently.
        
    -   `FY 2023-24` (`R104`): Quarantined type error (`revenue: "88.5"` string, `profit: null` — must NOT coerce `profit` to `0` or concatenate `"88.5"` into totals).
        
    -   `FY 2024-25` (`R107`): Rev `11,240,000` INR; Profit `-420,000` INR; Margin **`-3.74%`** (`-21/562`).
        
    -   Fully clean active subtotal (`R102` + `R107` only): Rev `16,240,000` INR; Profit `80,000` INR.
        
-   **Expected findings:** Rejects `"2023-02-30"` rollover, isolates `R104` without crashing `R102`/`R107`, notes same-day tie on `R105`/`R106`, displays `164`\-char company name without overflow.
    

### PART 4 — Test Invariants

These properties should hold for **any** valid input dataset, regardless of company, values, or ordering:

1.  **Order / Permutation Invariance:** Shuffling `filings` in any order yields identical normalized financials, active selections, subtotals, warning sets, and date-sorted timelines (same-day ties remain explicitly noted as ambiguous order).
    
2.  **Idempotent Exact Deduplication:** Appending an exact semantic duplicate (same `id`, same normalized date, same INR amounts, same `form`/`financial_year`) leaves all KPIs, margins, subtotals, and timeline events unchanged; only raw count and duplicate-detection evidence increase.
    
3.  **Unit-Conversion Equivalence:** Rewriting any `Accounts` entry across equivalent units (`rupees` ↔ `lakhs` ↔ `crores`) yields identical integer-INR revenue/profit, profit margins, growth percentages, and anomaly flags.
    
4.  **Integer-INR Exactness:** Decimal multiplication (`lakhs`/`crores` → INR) avoids floating-point drift (e.g., `1124.6 × 100,000` must equal exactly `112460000`, never `112460000.00000001`).
    
5.  **Non-Destructive Source Preservation:** Displayed/computed warnings never overwrite raw reported values, raw `unit`, raw `financial_year`, or raw `filed`.
    
6.  **Missing ≠ Zero:** Deleting an `Accounts` row for a financial year produces `missing`/`null`, never `0` revenue, `0` profit, or `0%` margin; multi-year jumps across gaps are never labeled `"YoY"`.
    
7.  **Single-Account Selection Per FY:** At most one `Accounts` record contributes to an FY's active total/chart point (never sums original + revised or conflicting duplicates).
    
8.  **Zero-Denominator Safety:** Whenever `revenue === 0` (or `null`), profit margin is `N/A`/`null` — never `NaN`, `Infinity`, or `-Infinity`.
    
9.  **Loan Non-Cancellation:** Without unique loan/charge identifiers, `Loan registered` and `Loan repaid` records never auto-net to a claimed debt balance or `"debt-free"` status.
    
10.  **Strict Dataset-Bounded Coverage:** Displayed financial years never extend before the earliest or after the latest FY present in the supplied dataset.
     
11.  **End-to-End Traceability:** Every numeric value shown to the user maps back to at least one source filing ID, original figure, and original unit.
     
12.  **Bijective Relabeling (Zero Hardcoding):** Renaming `company` and replacing every filing `id` consistently produces structurally identical findings and numbers.
     
13.  **Honest Partial Subtotals:** Any multi-year aggregate explicitly discloses how many FYs are included and which FYs are excluded (missing, quarantined, superseded).
     

### PART 5 — Manual UX QA Checklist

Keep checks focused on trust, correctness, and usability achievable inside a three-hour build:

-   **360px Mobile Screens**
    
    -   Zero unintended horizontal page overflow (wide financial tables scroll inside their own container, never clipping the whole viewport).
        
    -   KPI cards stack cleanly; currency figures stay on one readable line without wrapping mid-digit (e.g., `₹11,24,` / `60,000`).
        
    -   Warning badges, filing IDs, and FY labels do not overlap or push buttons off-screen.
        
-   **Laptop Screens (`1280×720` / `1440×900`)**
    
    -   Core summary, key warnings (`S1239`, `S1102`/`S1190`, missing `2020-21`), and financial overview are immediately scannable without excessive whitespace or tiny micro-text.
        
    -   Table columns align numerically (right-aligned numbers, consistent units/separators).
        
-   **Accessibility**
    
    -   Negative profits, warnings, and missing data are **never** conveyed by color alone (paired with `-` / `()` sign, icons, or text labels like `"Missing"` / `"Suspicious"`).
        
    -   Contrast meets readable thresholds (especially muted `"Missing"` labels and yellow/amber warning banners).
        
    -   Keyboard navigation can expand source details, dismiss/focus warnings, and inspect interactive elements; charts expose a readable data-table fallback.
        
-   **Negative Financial Values**
    
    -   `S1014` (`-310,000`) and `S1129` (`-2,260,000`) clearly display negative signs consistently across KPIs, tables, tooltips, and charts.
        
    -   Negative profit bars extend cleanly below the zero axis; margin signs match profit signs (`-16.85%`, `-11.40%`).
        
-   **Missing Information (vs. Suspicious Information)**
    
    -   `FY 2020-21` renders visually distinct from `FY 2023-24` (`S1239`): _Missing_ uses neutral empty/dashed treatment (`"Not supplied"`), while _Suspicious_ uses warning styling (`"As reported — verify unit"`).
        
    -   Missing `Annual return` years do not quietly carry forward `shareholders: 2` or `5` as confirmed current values.
        
-   **Long Text**
    
    -   Fixture `FX5`'s `164`\-character company name wraps or truncates gracefully with full text accessible; director names, `"Revised"` notes, and multi-sentence warning messages do not clip container heights.
        
-   **Chart Interpretation**
    
    -   Missing `FY 2020-21` creates a **visible break/gap** on trend lines (never connects `2019-20` directly to `2021-22` as if no year passed, and never drops to `0`).
        
    -   `FY 2023-24` (`S1239`) is visually marked as flagged/suspicious on the chart, and scale-distortion effects are clear (a viewer cannot mistake the dip from `6.38 cr` to `8.91 L` for a verified business collapse).
        
    -   Bar/area charts start at zero baseline; tooltips show exact unit, FY, integer/formatted value, and filing ID.
        
-   **Source Traceability**
    
    -   Every displayed number and timeline event reveals its source filing ID (`S1014`, `S1171`, `S1239`, etc.), original raw figure, and original unit (e.g., `6.38 crores` alongside normalized INR).
        
    -   Superseded `S1166` and duplicate `S1081` remain inspectable inside an audit/history toggle without polluting active charts or totals.
        
    -   The dataset's fictional notice (`"This company and every figure are made up."`) is preserved and visible so synthetic figures are never mistaken for live corporate records.
