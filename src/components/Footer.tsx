interface FooterProps {
  sourceNote: string | null;
}

export function Footer({ sourceNote }: FooterProps) {
  return (
    <footer className="mt-16 border-t border-[#E5E2DB] bg-white">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-4 py-6 text-xs text-[#606B79] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p>
          Dates reflect filing dates supplied in the dataset, not confirmed legal effective dates.
          Figures are reported records and do not imply regulatory status, debt balances, or causes
          for performance changes.
        </p>
        {sourceNote && (
          <p className="shrink-0 font-medium text-[#182C44]">{sourceNote}</p>
        )}
      </div>
    </footer>
  );
}
