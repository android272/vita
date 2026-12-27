'use client';

import { Button } from '@vita/ui';
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  buildNutritionFacts,
  flattenNutritionRows,
  formatNutritionValue,
  type NutritionFactsNutrient,
  type NutritionFactsRow,
} from '../lib/nutrition-facts';

export function NutritionFacts({
  nutrients,
  amountLabel,
  secondaryAmountLabel,
  emptyMessage = 'No nutrient totals were calculated.',
  partialNote = null,
}: {
  nutrients: readonly NutritionFactsNutrient[];
  amountLabel: string;
  secondaryAmountLabel?: string;
  emptyMessage?: string;
  partialNote?: string | null;
}): ReactElement {
  const [showDetailedZeros, setShowDetailedZeros] = useState(false);
  const facts = buildNutritionFacts(nutrients, {
    includeDetailedZeros: showDetailedZeros,
  });
  const hasRows =
    facts.core.length > 0 ||
    facts.vitamins.length > 0 ||
    facts.detailed.length > 0 ||
    facts.detailedZeroCount > 0;
  const showSecondary = secondaryAmountLabel !== undefined;

  return (
    <div className="flex flex-col gap-3">
      {partialNote === null ? null : (
        <p
          role="note"
          aria-label="Partial nutrition"
          className="text-sm text-muted"
        >
          {partialNote}
        </p>
      )}
      {hasRows ? (
        <section
          aria-label="Nutrition Facts"
          className="rounded-lg border border-line bg-surface"
        >
          <div className="border-b-4 border-foreground px-3 py-2">
            <h3 className="text-xl font-semibold tracking-tight">
              Nutrition Facts
            </h3>
            <p className="text-sm text-muted">{amountLabel}</p>
          </div>
          {facts.core.length === 0 ? (
            <p role="status" className="px-3 py-3 text-muted">
              Core nutrients were not calculated.
            </p>
          ) : (
            <NutrientTable
              rows={facts.core}
              amountLabel={amountLabel}
              secondaryAmountLabel={secondaryAmountLabel}
              emphasizeFirst
            />
          )}
          {facts.vitamins.length === 0 ? null : (
            <NutrientDisclosure title="Vitamins & Minerals">
              <NutrientTable
                rows={facts.vitamins}
                amountLabel={amountLabel}
                secondaryAmountLabel={secondaryAmountLabel}
              />
            </NutrientDisclosure>
          )}
          {facts.detailed.length === 0 &&
          facts.detailedZeroCount === 0 ? null : (
            <NutrientDisclosure title="Detailed Nutrients">
              {facts.detailed.length === 0 ? (
                <p role="status" className="px-3 py-2 text-sm text-muted">
                  Zero-amount detailed nutrients are hidden.
                </p>
              ) : (
                <NutrientTable
                  rows={facts.detailed}
                  amountLabel={amountLabel}
                  secondaryAmountLabel={secondaryAmountLabel}
                />
              )}
              {facts.detailedZeroCount === 0 ? null : (
                <div className="px-3 py-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowDetailedZeros((current) => !current);
                    }}
                  >
                    {showDetailedZeros
                      ? 'Hide zero amounts'
                      : 'Show zero amounts'}
                  </Button>
                </div>
              )}
            </NutrientDisclosure>
          )}
        </section>
      ) : (
        <p role="status" className="text-muted">
          {emptyMessage}
        </p>
      )}
      {showSecondary ? (
        <p className="sr-only">
          Amounts are shown per serving and as a recipe total.
        </p>
      ) : null}
    </div>
  );
}

function NutrientDisclosure({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): ReactElement {
  return (
    <details className="border-t border-line">
      <summary className="flex min-h-[44px] cursor-pointer items-center px-3 py-2 font-medium">
        {title}
      </summary>
      <div className="pb-2">{children}</div>
    </details>
  );
}

function NutrientTable({
  rows,
  amountLabel,
  secondaryAmountLabel,
  emphasizeFirst = false,
}: {
  rows: readonly NutritionFactsRow[];
  amountLabel: string;
  secondaryAmountLabel?: string;
  emphasizeFirst?: boolean;
}): ReactElement {
  const flat = flattenNutritionRows(rows);
  const showSecondary = secondaryAmountLabel !== undefined;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[18rem] border-collapse text-left">
        <caption className="sr-only">
          {showSecondary
            ? `${amountLabel} and ${secondaryAmountLabel}`
            : amountLabel}
        </caption>
        <thead>
          <tr className="border-b border-line text-sm text-muted">
            <th scope="col" className="px-3 py-2 font-medium">
              Nutrient
            </th>
            <th
              scope="col"
              className="whitespace-nowrap px-3 py-2 text-right font-medium"
            >
              {amountLabel}
            </th>
            {showSecondary ? (
              <th
                scope="col"
                className="whitespace-nowrap px-3 py-2 text-right font-medium"
              >
                {secondaryAmountLabel}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {flat.map((row, index) => (
            <tr key={row.code} className="border-b border-line">
              <th
                scope="row"
                className={`px-3 py-2 font-normal ${indentClass(row.depth)} ${
                  emphasizeFirst && index === 0 ? 'text-lg font-semibold' : ''
                } ${row.depth > 0 ? 'text-muted' : ''}`}
              >
                {row.name}
              </th>
              <td
                className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${
                  emphasizeFirst && index === 0
                    ? 'text-lg font-semibold'
                    : 'font-medium'
                }`}
              >
                {formatNutritionValue(row.amount, row.unit)}
              </td>
              {showSecondary ? (
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                  {formatNutritionValue(row.secondaryAmount, row.unit)}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function indentClass(depth: number): string {
  if (depth <= 0) {
    return '';
  }
  if (depth === 1) {
    return 'pl-6';
  }
  return 'pl-10';
}
