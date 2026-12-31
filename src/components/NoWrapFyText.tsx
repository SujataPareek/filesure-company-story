import { Fragment } from 'react';

const FY_TOKEN_PATTERN = /(FY \d{4}-\d{2})/g;

/**
 * Prevents individual "FY YYYY-YY" tokens from splitting across two lines on narrow screens
 * while allowing surrounding prose to wrap naturally.
 */
export function NoWrapFyText({ text }: { text: string }) {
  const parts = text.split(FY_TOKEN_PATTERN);
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <span key={`${part}-${idx}`} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          <Fragment key={`t-${idx}`}>{part}</Fragment>
        ),
      )}
    </>
  );
}
