import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CompanyJourney } from './components/CompanyJourney';
import { DataQualitySection } from './components/DataQualitySection';
import { FinancialHighlights } from './components/FinancialHighlights';
import { FinancialPerformance } from './components/FinancialPerformance';
import { Footer } from './components/Footer';
import { Header, SECTION_NAV_ITEMS } from './components/Header';
import { OverviewSection } from './components/OverviewSection';
import { SourceDetailDrawer, type DrawerTarget } from './components/SourceDetailDrawer';
import { SourceFilingExplorer } from './components/SourceFilingExplorer';
import { NoticeState, ReportErrorBoundary } from './components/StateViews';
import { loadDefaultFilings } from './data/loadFilings';
import { processFilings } from './processing/processFilings';
import { computeActiveSectionId, type FilingExplorerRow } from './utils/presentation';

function CompanyStoryContent() {
  const report = useMemo(() => processFilings(loadDefaultFilings()), []);
  const [activeSection, setActiveSection] = useState('overview');
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget | null>(null);
  const [focusedFindingRequest, setFocusedFindingRequest] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const navLockRef = useRef<{ sectionId: string; until: number } | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  const navigateToSection = useCallback((sectionId: string) => {
    const target = document.getElementById(sectionId);
    if (!target) return;
    navLockRef.current = { sectionId, until: Date.now() + 800 };
    setActiveSection(sectionId);
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleJumpToDataQuality = useCallback(
    (findingId?: string) => {
      if (findingId) {
        setFocusedFindingRequest({ id: findingId, nonce: Date.now() });
      }
      navigateToSection('data-quality');
    },
    [navigateToSection],
  );

  const handleInspectFiling = useCallback((filingId: string) => {
    setDrawerTarget({ filingId, recordKey: null, sourceIndex: null });
  }, []);

  const handleInspectRow = useCallback((row: FilingExplorerRow) => {
    setDrawerTarget({
      filingId: row.normalizedRecord?.id ?? row.quarantinedRecord?.filingId ?? null,
      recordKey: row.normalizedRecord?.recordKey ?? null,
      sourceIndex: row.quarantinedRecord?.sourceIndex ?? null,
    });
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setDrawerTarget(null);
  }, []);

  // Deterministic scroll-spy measuring ALL sections together (fixes IntersectionObserver drift)
  useEffect(() => {
    if (report.source.inputStatus !== 'ok') return;

    const sectionIds = SECTION_NAV_ITEMS.map((item) => item.id);
    let rafId: number | null = null;

    const measure = () => {
      rafId = null;

      const lock = navLockRef.current;
      if (lock && Date.now() < lock.until) {
        setActiveSection(lock.sectionId);
        return;
      }
      navLockRef.current = null;

      const headerEl = document.querySelector('header');
      const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 64;
      const activationOffset = headerHeight + 110;

      const sectionRects = sectionIds
        .map((id) => {
          const el = document.getElementById(id);
          if (!el) return null;
          return { id, top: el.getBoundingClientRect().top };
        })
        .filter((entry): entry is { id: string; top: number } => entry !== null);

      const isAtBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;

      setActiveSection(computeActiveSectionId(sectionRects, activationOffset, isAtBottom));
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && mainRef.current
        ? new ResizeObserver(scheduleMeasure)
        : null;
    if (resizeObserver && mainRef.current) {
      resizeObserver.observe(mainRef.current);
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
      resizeObserver?.disconnect();
    };
  }, [report.source.inputStatus]);

  if (report.source.inputStatus === 'invalid') {
    return (
      <div className="min-h-screen bg-[#F8F7F3]">
        <Header activeSection="overview" onNavigate={navigateToSection} />
        <main>
          <NoticeState
            kind="error"
            title="Unable to read company filings"
            description="The supplied filing data does not match the expected structure. No financial figures have been estimated or fabricated."
            detail={report.derived.dataQuality.findings[0]?.whatHappened}
          />
        </main>
        <Footer sourceNote={null} />
      </div>
    );
  }

  if (report.source.inputStatus === 'empty') {
    return (
      <div className="min-h-screen bg-[#F8F7F3]">
        <Header activeSection="overview" onNavigate={navigateToSection} />
        <main>
          <NoticeState
            kind="empty"
            title={report.source.company ?? 'No filings supplied'}
            description="No filing records were found for this company yet. Once filings are available, this report will summarize financials, timeline milestones, and data reliability."
            detail={report.source.note}
          />
        </main>
        <Footer sourceNote={report.source.note} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F7F3]">
      <Header activeSection={activeSection} onNavigate={navigateToSection} />

      <main ref={mainRef} className="mx-auto w-full max-w-[1200px] flex-1 px-4 sm:px-6 lg:px-8">
        <OverviewSection
          report={report}
          onJumpToDataQuality={handleJumpToDataQuality}
          onInspectFiling={handleInspectFiling}
        />

        <FinancialHighlights report={report} onInspectFiling={handleInspectFiling} />

        <FinancialPerformance
          report={report}
          onInspectFiling={handleInspectFiling}
          onJumpToDataQuality={() => handleJumpToDataQuality()}
        />

        <CompanyJourney report={report} onInspectFiling={handleInspectFiling} />

        <DataQualitySection
          report={report}
          focusedFindingRequest={focusedFindingRequest}
          onInspectFiling={handleInspectFiling}
        />

        <SourceFilingExplorer report={report} onInspectRow={handleInspectRow} />
      </main>

      <Footer sourceNote={report.source.note} />

      <SourceDetailDrawer
        report={report}
        target={drawerTarget}
        onClose={handleCloseDrawer}
        onSelectFilingId={handleInspectFiling}
      />
    </div>
  );
}

export function App() {
  return (
    <ReportErrorBoundary>
      <CompanyStoryContent />
    </ReportErrorBoundary>
  );
}
