import { Link } from 'react-router';
import { termKey } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { describeTerm, groupByYear, maxTermUnits, summarizeTerms } from '../lib/terms.js';

// Bar width, gaps and height per size. The large strip narrows on small screens.
const SIZES = {
  sm: { bar: '5px', gap: '2px', yearGap: '6px', height: 28 },
  md: { bar: '10px', gap: '3px', yearGap: '10px', height: 46 },
  lg: { bar: 'clamp(9px, 2.3vw, 22px)', gap: 'clamp(3px, 0.6vw, 6px)', yearGap: 'clamp(10px, 2vw, 22px)', height: 100 },
};

/**
 * One bar per term, height proportional to units, grouped by year.
 * With `termHref`, each bar links to its term and shows its load on hover and focus.
 */
export function TermStrip({
  terms = [],
  size = 'md',
  tone = 'light',
  maxUnits,
  label,
  termHref,
  activeKey,
  showYears = false,
  animate = false,
  row = 0,
  className = '',
}) {
  const dims = SIZES[size] ?? SIZES.md;
  const scale = maxUnits ?? maxTermUnits(terms);
  const groups = groupByYear(terms);
  const interactive = typeof termHref === 'function';
  const classes = ['term-strip', `term-strip-${tone}`, animate && 'term-strip-animate', className].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      style={{ '--strip-h': `${dims.height}px`, '--bar-w': dims.bar, '--bar-gap': dims.gap, '--year-gap': dims.yearGap, '--row': row }}
      role={interactive ? 'group' : 'img'}
      aria-label={interactive ? label : [label, summarizeTerms(terms)].filter(Boolean).join('. ')}
    >
      {groups.map(({ year, terms: yearTerms }) => (
        <div key={year} className="term-strip-year">
          <div className="term-strip-bars">
            {yearTerms.map((term) => {
              const key = termKey(term.year_level, term.semester);
              const share = Math.min(1, (Number(term.units) || 0) / scale);
              const height = Math.max(3, Math.round(share * dims.height * 10) / 10);
              const columnClass = ['term-col', term.semester === 'summer' && 'term-col-summer', activeKey === key && 'term-col-active']
                .filter(Boolean)
                .join(' ');
              const bar = <span className="term-bar" style={{ height: `${height}px`, '--i': term.index }} />;
              if (!interactive) {
                return (
                  <span key={key} className={columnClass}>
                    {bar}
                  </span>
                );
              }
              const description = describeTerm(term);
              return (
                <Link key={key} to={termHref(term)} className={columnClass} aria-label={description} data-tip={description}>
                  {bar}
                </Link>
              );
            })}
          </div>
          {showYears && (
            <span className="term-strip-year-label" aria-hidden="true">
              {t('Year {number}', { number: year })}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
