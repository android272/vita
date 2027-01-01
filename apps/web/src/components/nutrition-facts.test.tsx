import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { NutritionFactsNutrient } from '../lib/nutrition-facts';
import { NutritionFacts } from './nutrition-facts';

function nutrient(
  overrides: Partial<NutritionFactsNutrient> &
    Pick<NutritionFactsNutrient, 'code' | 'name'>,
): NutritionFactsNutrient {
  return {
    unit: 'g',
    displayTier: 'core',
    parentCode: null,
    displayOrder: 10,
    amount: 1,
    secondaryAmount: 4,
    ...overrides,
  };
}

const sample: NutritionFactsNutrient[] = [
  nutrient({
    code: 'calories',
    name: 'Calories',
    unit: 'KCAL',
    displayOrder: 10,
    amount: 210,
    secondaryAmount: 840,
  }),
  nutrient({
    code: 'total_fat',
    name: 'Total Fat',
    displayOrder: 20,
    amount: 9,
    secondaryAmount: 36,
  }),
  nutrient({
    code: 'saturated_fat',
    name: 'Saturated Fat',
    parentCode: 'total_fat',
    displayOrder: 21,
    amount: 2,
    secondaryAmount: 8,
  }),
  nutrient({
    code: 'trans_fat',
    name: 'Trans Fat',
    parentCode: 'total_fat',
    displayOrder: 22,
    amount: 0,
    secondaryAmount: 0,
  }),
  nutrient({
    code: 'cholesterol',
    name: 'Cholesterol',
    unit: 'MG',
    displayOrder: 30,
    amount: 15,
    secondaryAmount: 60,
  }),
  nutrient({
    code: 'sodium',
    name: 'Sodium',
    unit: 'MG',
    displayOrder: 40,
    amount: 180,
    secondaryAmount: 720,
  }),
  nutrient({
    code: 'total_carbohydrates',
    name: 'Total Carbohydrates',
    displayOrder: 50,
    amount: 28,
    secondaryAmount: 112,
  }),
  nutrient({
    code: 'dietary_fiber',
    name: 'Dietary Fiber',
    parentCode: 'total_carbohydrates',
    displayOrder: 51,
    amount: 5,
    secondaryAmount: 20,
  }),
  nutrient({
    code: 'total_sugars',
    name: 'Total Sugars',
    parentCode: 'total_carbohydrates',
    displayOrder: 52,
    amount: 7,
    secondaryAmount: 28,
  }),
  nutrient({
    code: 'protein',
    name: 'Protein',
    displayOrder: 60,
    amount: 11,
    secondaryAmount: 44,
  }),
  nutrient({
    code: 'vitamin_a_rae',
    name: 'Vitamin A (RAE)',
    unit: 'UG',
    displayTier: 'vitamin_mineral',
    displayOrder: 200,
    amount: 80,
    secondaryAmount: 320,
  }),
  nutrient({
    code: 'retinol',
    name: 'Retinol (preformed)',
    unit: 'mcg',
    displayTier: 'detailed',
    parentCode: 'vitamin_a_rae',
    displayOrder: 201,
    amount: 30,
    secondaryAmount: 120,
  }),
  nutrient({
    code: 'beta_carotene',
    name: 'Beta-carotene',
    unit: 'mcg',
    displayTier: 'detailed',
    parentCode: 'vitamin_a_rae',
    displayOrder: 202,
    amount: 50,
    secondaryAmount: 200,
  }),
  nutrient({
    code: 'vitamin_d',
    name: 'Vitamin D',
    unit: 'mcg',
    displayTier: 'vitamin_mineral',
    displayOrder: 230,
    amount: 1,
    secondaryAmount: 4,
  }),
  nutrient({
    code: 'vitamin_d2',
    name: 'Vitamin D2',
    unit: 'mcg',
    displayTier: 'detailed',
    parentCode: 'vitamin_d',
    displayOrder: 231,
    amount: 0.2,
    secondaryAmount: 0.8,
  }),
  nutrient({
    code: 'vitamin_d3',
    name: 'Vitamin D3',
    unit: 'mcg',
    displayTier: 'detailed',
    parentCode: 'vitamin_d',
    displayOrder: 232,
    amount: 0.8,
    secondaryAmount: 3.2,
  }),
  nutrient({
    code: 'vitamin_k',
    name: 'Vitamin K',
    unit: 'mcg',
    displayTier: 'vitamin_mineral',
    displayOrder: 250,
    amount: 12,
    secondaryAmount: 48,
  }),
  nutrient({
    code: 'vitamin_k1',
    name: 'Vitamin K1',
    unit: 'mcg',
    displayTier: 'detailed',
    parentCode: 'vitamin_k',
    displayOrder: 251,
    amount: 10,
    secondaryAmount: 40,
  }),
  nutrient({
    code: 'vitamin_k2',
    name: 'Vitamin K2',
    unit: 'mcg',
    displayTier: 'detailed',
    parentCode: 'vitamin_k',
    displayOrder: 252,
    amount: 2,
    secondaryAmount: 8,
  }),
  nutrient({
    code: 'sucrose',
    name: 'Sucrose',
    displayTier: 'detailed',
    parentCode: 'total_sugars',
    displayOrder: 1110,
    amount: 3,
    secondaryAmount: 12,
  }),
  nutrient({
    code: 'leucine',
    name: 'Leucine',
    displayTier: 'detailed',
    parentCode: 'protein',
    displayOrder: 1430,
    amount: 0,
    secondaryAmount: 0,
  }),
];

describe('NutritionFacts', () => {
  it('shows core nutrients with nested carbs, net carbs, and fats', () => {
    render(
      <NutritionFacts
        nutrients={sample}
        amountLabel="Per serving"
        secondaryAmountLabel="Total"
      />,
    );

    const panel = screen.getByRole('region', { name: 'Nutrition Facts' });
    expect(within(panel).getByText('Calories')).toBeTruthy();
    expect(within(panel).getByText('210 kcal')).toBeTruthy();
    expect(within(panel).getByText('840 kcal')).toBeTruthy();
    expect(within(panel).getByText('Total Carbohydrates')).toBeTruthy();
    expect(within(panel).getByText('Dietary Fiber')).toBeTruthy();
    expect(within(panel).getByText('Total Sugars')).toBeTruthy();
    expect(within(panel).getByText('Net Carbs')).toBeTruthy();
    expect(within(panel).getByText('23 g')).toBeTruthy();
    expect(within(panel).getByText('92 g')).toBeTruthy();
    expect(within(panel).getByText('Saturated Fat')).toBeTruthy();
    expect(within(panel).getByText('Trans Fat')).toBeTruthy();
    expect(within(panel).getByText('180 mg')).toBeTruthy();
    const coreTable = within(panel).getAllByRole('table')[0];
    expect(coreTable).toBeTruthy();
    expect(
      within(coreTable as HTMLElement).queryByText('Vitamin A (RAE)'),
    ).toBeNull();
    expect(within(coreTable as HTMLElement).queryByText('Sucrose')).toBeNull();
    expect(within(coreTable as HTMLElement).queryByText('Leucine')).toBeNull();
    expect(
      screen.getByText('Vitamins & Minerals').closest('details')?.open,
    ).toBe(false);
    expect(
      screen.getByText('Detailed Nutrients').closest('details')?.open,
    ).toBe(false);
  });

  it('does not show nutrition data source credits', () => {
    render(
      <NutritionFacts
        nutrients={sample}
        amountLabel="Per serving"
        secondaryAmountLabel="Total"
      />,
    );
    expect(screen.queryByText(/USDA/)).toBeNull();
    expect(screen.queryByText(/FoodData Central/)).toBeNull();
    expect(screen.queryByText(/Canadian Nutrient File/)).toBeNull();
    expect(screen.queryByText(/Open Food Facts/)).toBeNull();
    expect(screen.queryByText(/Open Database License/)).toBeNull();
  });

  it('expands vitamins with compound children and detailed nutrients', async () => {
    const user = userEvent.setup();
    render(
      <NutritionFacts
        nutrients={sample}
        amountLabel="Per serving"
        secondaryAmountLabel="Total"
      />,
    );

    await user.click(screen.getByText('Vitamins & Minerals'));
    expect(
      screen.getByText('Vitamins & Minerals').closest('details')?.open,
    ).toBe(true);
    expect(screen.getByText('Vitamin A (RAE)')).toBeTruthy();
    expect(screen.getByText('Retinol (preformed)')).toBeTruthy();
    expect(screen.getByText('Beta-carotene')).toBeTruthy();
    expect(screen.getByText('80 mcg')).toBeTruthy();
    expect(screen.getByText('Vitamin D2')).toBeTruthy();
    expect(screen.getByText('Vitamin D3')).toBeTruthy();
    expect(screen.getByText('Vitamin K1')).toBeTruthy();
    expect(screen.getByText('Vitamin K2')).toBeTruthy();

    await user.click(screen.getByText('Detailed Nutrients'));
    expect(
      screen.getByText('Detailed Nutrients').closest('details')?.open,
    ).toBe(true);
    expect(screen.getByText('Sucrose')).toBeTruthy();
    expect(screen.queryByText('Leucine')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show zero amounts' }));
    expect(screen.getByText('Leucine')).toBeTruthy();
  });

  it('shows one quiet partial note and no warning list', () => {
    render(
      <NutritionFacts
        nutrients={sample}
        amountLabel="Daily total"
        partialNote="Honey could not be converted to grams or lacked nutrition data, so these totals are incomplete."
      />,
    );

    const note = screen.getByRole('note', { name: 'Partial nutrition' });
    expect(note.textContent).toContain('Honey could not be converted');
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(/Partial\. Some ingredients/)).toBeNull();
  });
});
