import { useEffect, useState } from 'react';
import { FileText, Menu, X } from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
}

export const SECTION_NAV_ITEMS: readonly NavItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'financials', label: 'Financials' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'data-quality', label: 'Data quality' },
  { id: 'filings', label: 'Filings' },
];

interface HeaderProps {
  activeSection: string;
  onNavigate: (sectionId: string) => void;
}

export function Header({ activeSection, onNavigate }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleLinkClick = (sectionId: string) => {
    setMobileOpen(false);
    onNavigate(sectionId);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E2DB] bg-white">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('overview');
          }}
          className="flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-2 text-[#182C44]"
        >
          <span
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DB] bg-[#F2EBDF] text-[#182C44]"
            aria-hidden="true"
          >
            <FileText className="h-4 w-4 text-[#966533]" strokeWidth={2} />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-serif text-[17px] font-semibold tracking-[-0.01em] text-[#182C44]">
              Company Story
            </span>
            <span className="mt-0.5 text-[11px] font-medium tracking-[0.04em] text-[#606B79] uppercase">
              Filing Intelligence
            </span>
          </span>
        </a>

        {/* Desktop navigation */}
        <nav aria-label="Report sections" className="hidden items-center gap-1 md:flex">
          {SECTION_NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleLinkClick(item.id);
                }}
                aria-current={isActive ? 'location' : undefined}
                className={`relative whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#F2EBDF] text-[#182C44]'
                    : 'text-[#606B79] hover:bg-[#F8F7F3] hover:text-[#182C44]'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-section-nav"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E2DB] bg-white text-[#182C44] hover:bg-[#F8F7F3] md:hidden"
        >
          {mobileOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>

      {/* Compact mobile navigation drawer */}
      {mobileOpen && (
        <nav
          id="mobile-section-nav"
          aria-label="Report sections"
          className="border-t border-[#E5E2DB] bg-white px-4 py-2 md:hidden"
        >
          <ul className="flex flex-col gap-1">
            {SECTION_NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      handleLinkClick(item.id);
                    }}
                    aria-current={isActive ? 'location' : undefined}
                    className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                      isActive
                        ? 'bg-[#F2EBDF] text-[#182C44]'
                        : 'text-[#606B79] hover:bg-[#F8F7F3] hover:text-[#182C44]'
                    }`}
                  >
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </header>
  );
}
