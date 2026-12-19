# `@vita/units`

Pure TypeScript cooking units for Vita. The package has no I/O, no network access, and no runtime dependency on `apps/api`, `apps/web`, or the other workspace packages.

Recipes, the pantry, and the food log can share this code later. Nothing here reads stored settings. Callers pass `IMPERIAL` or `METRIC` when they want a display choice. `guessUnitSystem` and `resolveUnitSystem` only look at the values they are given.

## Units

Volume, mass, and length convert inside their own dimension. Volume converts to mass only when the caller passes a density. Length does not convert to volume or mass. Counts do not convert at all, including to each other. A pinch is not treated as a fraction of a teaspoon, and Vita does not assume the density of water.

| Id                                | Dimension | System   | Base size                                  |
| --------------------------------- | --------- | -------- | ------------------------------------------ |
| `tsp`                             | volume    | imperial | 1/768 US gallon                            |
| `tbsp`                            | volume    | imperial | 3 tsp                                      |
| `fl oz`                           | volume    | imperial | 2 tbsp                                     |
| `cup`                             | volume    | imperial | 8 fl oz                                    |
| `pint`                            | volume    | imperial | 2 cups                                     |
| `quart`                           | volume    | imperial | 2 pints                                    |
| `gallon`                          | volume    | imperial | 4 quarts                                   |
| `mL`                              | volume    | metric   | 1 mL                                       |
| `L`                               | volume    | metric   | 1000 mL                                    |
| `mg`                              | mass      | metric   | 1 mg                                       |
| `g`                               | mass      | metric   | 1000 mg                                    |
| `kg`                              | mass      | metric   | 1000 g                                     |
| `oz`                              | mass      | imperial | 1/16 lb                                    |
| `lb`                              | mass      | imperial | 0.45359237 kg                              |
| `mm`                              | length    | metric   | 1 mm                                       |
| `cm`                              | length    | metric   | 10 mm                                      |
| `m`                               | length    | metric   | 1000 mm                                    |
| `in`                              | length    | imperial | 25.4 mm (127/5)                            |
| `ft`                              | length    | imperial | 304.8 mm (1524/5), 12 in                   |
| `each`                            | count     | none     | not convertible (`count` parses as `each`) |
| `pinch`, `dash`, `clove`, `slice` | count     | none     | not convertible                            |

`oz` is avoirdupois mass. `fl oz` is US liquid volume. Parsing `ounce` means mass. Parsing `fluid ounce` means volume.

The US liquid gallon is 231 cubic inches, and one inch is 0.0254 m, so one gallon is 3785.411784 mL. One teaspoon is 1/768 of that gallon. The international avoirdupois pound is 0.45359237 kg. The international inch is 25.4 mm, and one foot is 12 inches.

Mass units are the same for a kitchen weight and a body weight. `displayQuantity` keeps 200 g in grams and 150 lb in pounds, and it uses kilograms once the amount reaches 1 kg.

## Converting

```ts
import { convert, density, quantity } from '@vita/units';

convert(quantity(3, 'tsp'), 'tbsp');
// { amount: 1, unit: 'tbsp' }

convert(quantity(250, 'mL'), 'g', {
  density: density(quantity(1, 'g'), quantity(1, 'mL')),
});
// { amount: 250, unit: 'g' }
```

`convert` throws a `UnitError` subclass and does not return a number when:

- the units are different counts, or a count is paired with volume or mass (`NonConvertibleUnitError`)
- volume and mass are paired and no density was passed (`IncompatibleDimensionError`)
- the amount is not a finite number (`InvalidAmountError`)
- the density is missing a positive finite mass and a positive finite volume (`InvalidDensityError`)
- the unit id is not one of the ids above (`UnknownUnitError`)

A density passed to a same-dimension conversion is validated and then ignored. It does not change the result.

## Display

`displayQuantity(quantity, system)` rescales into the requested system. It picks the largest unit in that system whose absolute amount is at least 1. If every unit is smaller than 1, it uses the smallest unit. The comparison is exact, before binary rounding.

- `displayQuantity(quantity(1500, 'mL'), 'METRIC')` is `{ amount: 1.5, unit: 'L' }`
- `displayQuantity(quantity(3, 'tsp'), 'IMPERIAL')` is `{ amount: 1, unit: 'tbsp' }`
- `displayQuantity(quantity(250, 'mL'), 'METRIC')` stays 250 mL
- `displayQuantity(quantity(1.5, 'tsp'), 'IMPERIAL')` stays 1.5 tsp
- `displayQuantity(quantity(180, 'cm'), 'IMPERIAL')` is 5.905... ft, because 180 cm is more than 1 foot
- `displayQuantity(quantity(1, 'ft'), 'METRIC')` is 30.48 cm
- counts are returned unchanged in either system

`displayQuantity` does not round. `formatQuantity` does.

## Parsing

`parseQuantity` accepts a string with an amount and a unit, separated by whitespace:

- mixed numbers: `1 1/2 cups`, `1-1/2 cups`, `1½ cups`
- simple fractions: `1/4 tsp`
- decimals: `2.5 kg`, `.5 g`
- plurals and aliases: `teaspoons`, `Tablespoon`, `fluid ounces`, `ml`, `lbs`, `count`, `inches`, `feet`, `centimetres`

The result uses the canonical id (`cup`, `mL`, `each`). Names are case-insensitive. Periods in names are ignored, so `fl. oz.` parses as `fl oz`.

Empty text, a missing unit, a range such as `1-2 cups`, scientific notation, and a trailing ingredient name (`1 cup of flour`) throw `UnparseableQuantityError` or `UnknownUnitError`. A zero denominator throws `UnparseableQuantityError`.

## Precision and rounding

Conversion factors are exact integer ratios of the definitions above. `convert` multiplies those ratios with the exact rational form of the binary64 amount, then returns the nearest binary64 value. Ties follow IEEE 754 round-ties-to-even.

Consequences:

- A result that is a safe integer is that integer. `3 tsp` is `1 tbsp`, not `0.999999999999`.
- `1 gallon` is the binary64 value of `3785.411784` mL (`3785411784 / 1000000`).
- `1 lb` is the binary64 value of `453.59237` g.
- Round-tripping through another unit comes back within one unit in the last place of the intermediate value. For kitchen-sized amounts that is far below one part in a billion. It is not always bit-identical, because the public API returns binary64 numbers.
- Amounts that overflow the finite binary64 range throw `InvalidAmountError`. The functions do not return `Infinity` or `NaN`.
- `-0` is treated as zero.

`formatAmount` and `formatQuantity` are the only functions that round for display. They round half away from zero to at most 3 digits after the decimal point (or the `maxFractionDigits` you pass, from 0 through 12), then strip trailing zeros. `1.25` formatted to 1 digit is `1.3`. `-1.5` formatted to 0 digits is `-2`. The plural name follows the rounded text, so a value that rounds to `1` uses the singular name.

`formatAmount` rounds the exact rational of the binary64 value it receives. It does not re-parse the decimal you originally typed.

## Default system

`guessUnitSystem` maps a browser locale or a region code to `IMPERIAL` or `METRIC`. `US`, `LR`, and `MM` (including locales such as `en-US`, `en_LR`, and `my-MM`) are imperial. Every other region is metric. A missing, blank, or unparseable value is metric. A language with no region, such as `en`, is metric. The function does not expand a language-only tag into a region.

`resolveUnitSystem` picks one system from three levels:

1. `recipeOverride` when it is `IMPERIAL` or `METRIC`
2. otherwise `moduleOverride` when it is `IMPERIAL` or `METRIC`
3. otherwise `instanceDefault`

`null` and `undefined` mean that level is unset. An instance default is required. A value that is present and is not `IMPERIAL` or `METRIC` throws `InvalidUnitSystemError`, including an override that a higher level would have shadowed.

Volume, weight, and length each have a default. `guessUnitSystemDefaults` uses the same region rule and returns all three. `resolveUnitSystemForDimension` and `resolveUnitSystems` apply the same order per dimension: a recipe or item override, then a module override, then the instance default for that dimension. A bare `IMPERIAL` or `METRIC` at a level applies to every dimension. An object sets only the dimensions it names. Mass is the `weight` setting. Counts have no system.

```ts
import {
  guessUnitSystem,
  guessUnitSystemDefaults,
  resolveUnitSystem,
  resolveUnitSystems,
} from '@vita/units';

guessUnitSystem('en-US'); // 'IMPERIAL'
guessUnitSystem('fr-FR'); // 'METRIC'
guessUnitSystem(null); // 'METRIC'

guessUnitSystemDefaults('en-US');
// { volume: 'IMPERIAL', weight: 'IMPERIAL', length: 'IMPERIAL' }

resolveUnitSystem({
  recipeOverride: null,
  moduleOverride: 'IMPERIAL',
  instanceDefault: 'METRIC',
});
// 'IMPERIAL'

resolveUnitSystems({
  recipeOverride: { volume: 'METRIC' },
  moduleOverride: { length: 'METRIC' },
  instanceDefault: {
    volume: 'IMPERIAL',
    weight: 'METRIC',
    length: 'IMPERIAL',
  },
});
// { volume: 'METRIC', weight: 'METRIC', length: 'METRIC' }
```

The app stores the instance defaults and the module overrides. This package does not.

## What this package does not do

- It does not read or store the instance default, or a module or recipe override. Pass those values into `resolveUnitSystem` or `resolveUnitSystems`, and pass the result into `displayQuantity`.
- It does not guess a density, and it does not convert pinch, dash, clove, slice, or each.
- It does not call a network service or read the filesystem.
