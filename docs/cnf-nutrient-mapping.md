# CNF nutrient mapping

This is the Canadian Nutrient File 2026 map onto Vita's canonical nutrients in `apps/api/src/nutrition/canonical-nutrients.ts`. The translator is plain code in `apps/api/src/nutrition/cnf/`. There is no mapping configuration language.

CNF amounts are per 100 g of edible food. The translator checks both the CNF nutrient code and the CNF unit. A mapped code with the wrong unit fails the import.

Distinct compounds stay separate. Retinol, beta-carotene, alpha-carotene, beta-cryptoxanthin, folate forms, vitamin D2, vitamin D3, and individual sugars each keep their own catalog rows.

## Equivalent measurements

| Rule      | CNF codes                                                                             | Catalog result                                                |
| --------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Energy    | Prefer `208` kilocalories. Use `268` kilojoules only when `208` is absent.            | `calories` in `kcal`. `268` is also stored as `energy_kj`.    |
| Vitamin D | Prefer `328` micrograms. Convert `324` International Units only when `328` is absent. | `vitamin_d` in `mcg`. `324` is also stored as `vitamin_d_iu`. |

Conversions:

- kilocalories = kilojoules / 4.184
- vitamin D micrograms = International Units / 40

Both results are rounded half-up to 6 decimal places.

## Mapped codes

| CNF code | CNF name                            | CNF unit           | Vita code             | Vita unit |
| -------- | ----------------------------------- | ------------------ | --------------------- | --------- |
| 203      | Protein                             | Gram               | `protein`             | g         |
| 204      | Fat (total lipids)                  | Gram               | `total_fat`           | g         |
| 205      | Carbohydrate, total (by difference) | Gram               | `total_carbohydrates` | g         |
| 207      | Ash, total                          | Gram               | `ash`                 | g         |
| 208      | Energy (kilocalories)               | kilocalorie        | `calories`            | kcal      |
| 210      | Sucrose                             | Gram               | `sucrose`             | g         |
| 211      | Glucose                             | Gram               | `glucose`             | g         |
| 212      | Fructose                            | Gram               | `fructose`            | g         |
| 213      | Lactose                             | Gram               | `lactose`             | g         |
| 214      | Maltose                             | Gram               | `maltose`             | g         |
| 221      | Alcohol                             | Gram               | `alcohol`             | g         |
| 255      | Moisture                            | Gram               | `water`               | g         |
| 262      | Caffeine                            | Milligram          | `caffeine`            | mg        |
| 263      | Theobromine                         | Milligram          | `theobromine`         | mg        |
| 268      | Energy (kilojoules)                 | kilojoule          | `energy_kj`           | kJ        |
| 269      | Sugars, total                       | Gram               | `total_sugars`        | g         |
| 287      | Galactose                           | Gram               | `galactose`           | g         |
| 291      | Fibre, total dietary                | Gram               | `dietary_fiber`       | g         |
| 301      | Calcium                             | Milligram          | `calcium`             | mg        |
| 303      | Iron                                | Milligram          | `iron`                | mg        |
| 304      | Magnesium                           | Milligram          | `magnesium`           | mg        |
| 305      | Phosphorus                          | Milligram          | `phosphorus`          | mg        |
| 306      | Potassium                           | Milligram          | `potassium`           | mg        |
| 307      | Sodium                              | Milligram          | `sodium`              | mg        |
| 309      | Zinc                                | Milligram          | `zinc`                | mg        |
| 312      | Copper                              | Milligram          | `copper`              | mg        |
| 315      | Manganese                           | Milligram          | `manganese`           | mg        |
| 317      | Selenium                            | Microgram          | `selenium`            | mcg       |
| 319      | Retinol                             | Microgram          | `retinol`             | mcg       |
| 320      | Retinol activity equivalents        | Microgram          | `vitamin_a_rae`       | mcg       |
| 321      | Beta carotene                       | Microgram          | `beta_carotene`       | mcg       |
| 322      | Alpha carotene                      | Microgram          | `alpha_carotene`      | mcg       |
| 323      | Alpha-tocopherol                    | Milligram          | `vitamin_e`           | mg        |
| 324      | Vitamin D (International Units)     | International Unit | `vitamin_d_iu`        | IU        |
| 325      | Vitamin D2, ergocalciferol          | Microgram          | `vitamin_d2`          | mcg       |
| 326      | Vitamin D3, cholecalciferol         | Microgram          | `vitamin_d3`          | mcg       |
| 328      | Vitamin D (D2 + D3)                 | Microgram          | `vitamin_d`           | mcg       |
| 334      | Beta cryptoxanthin                  | Microgram          | `beta_cryptoxanthin`  | mcg       |
| 337      | Lycopene                            | Microgram          | `lycopene`            | mcg       |
| 338      | Lutein and zeaxanthin               | Microgram          | `lutein_zeaxanthin`   | mcg       |
| 401      | Vitamin C                           | Milligram          | `vitamin_c`           | mg        |
| 404      | Thiamine                            | Milligram          | `thiamin`             | mg        |
| 405      | Riboflavin                          | Milligram          | `riboflavin`          | mg        |
| 406      | Niacin (nicotinic acid) preformed   | Milligram          | `niacin`              | mg        |
| 410      | Pantothenic acid                    | Milligram          | `pantothenic_acid`    | mg        |
| 415      | Vitamin B-6                         | Milligram          | `vitamin_b6`          | mg        |
| 417      | Total folacin                       | Microgram          | `folate_total`        | mcg       |
| 418      | Vitamin B-12                        | Microgram          | `vitamin_b12`         | mcg       |
| 421      | Choline, total                      | Milligram          | `choline`             | mg        |
| 428      | Vitamin K (menaquinone-4)           | Microgram          | `vitamin_k2`          | mcg       |
| 429      | Vitamin K (dihydrophylloquinone)    | Microgram          | `vitamin_k_dihydro`   | mcg       |
| 430      | Vitamin K (phylloquinone)           | Microgram          | `vitamin_k1`          | mcg       |
| 431      | Folic acid                          | Microgram          | `folic_acid`          | mcg       |
| 432      | Naturally occurring folate          | Microgram          | `food_folate`         | mcg       |
| 435      | Dietary folate equivalents          | Microgram          | `folate_dfe`          | mcg       |
| 501      | Tryptophan                          | Gram               | `tryptophan`          | g         |
| 502      | Threonine                           | Gram               | `threonine`           | g         |
| 503      | Isoleucine                          | Gram               | `isoleucine`          | g         |
| 504      | Leucine                             | Gram               | `leucine`             | g         |
| 505      | Lysine                              | Gram               | `lysine`              | g         |
| 506      | Methionine                          | Gram               | `methionine`          | g         |
| 507      | Cystine                             | Gram               | `cystine`             | g         |
| 508      | Phenylalanine                       | Gram               | `phenylalanine`       | g         |
| 509      | Tyrosine                            | Gram               | `tyrosine`            | g         |
| 510      | Valine                              | Gram               | `valine`              | g         |
| 511      | Arginine                            | Gram               | `arginine`            | g         |
| 512      | Histidine                           | Gram               | `histidine`           | g         |
| 513      | Alanine                             | Gram               | `alanine`             | g         |
| 514      | Aspartic acid                       | Gram               | `aspartic_acid`       | g         |
| 515      | Glutamic acid                       | Gram               | `glutamic_acid`       | g         |
| 516      | Glycine                             | Gram               | `glycine`             | g         |
| 517      | Proline                             | Gram               | `proline`             | g         |
| 518      | Serine                              | Gram               | `serine`              | g         |
| 521      | Hydroxyproline                      | Gram               | `hydroxyproline`      | g         |
| 601      | Cholesterol                         | Milligram          | `cholesterol`         | mg        |
| 605      | Fatty acids, trans, total           | Gram               | `trans_fat`           | g         |
| 606      | Fatty acids, saturated, total       | Gram               | `saturated_fat`       | g         |
| 621      | DHA                                 | Gram               | `dha`                 | g         |
| 629      | EPA                                 | Gram               | `epa`                 | g         |
| 631      | DPA                                 | Gram               | `dpa`                 | g         |
| 645      | Fatty acids, monounsaturated, total | Gram               | `monounsaturated_fat` | g         |
| 646      | Fatty acids, polyunsaturated, total | Gram               | `polyunsaturated_fat` | g         |
| 851      | ALA (18:3 n-3)                      | Gram               | `ala`                 | g         |

CNF `323` is alpha-tocopherol in milligrams, which is the vitamin E measurement Vita already stores as `vitamin_e`. Other tocopherols stay unmapped.

## Unmapped nutrients

Any CNF nutrient that is not in the table above is stored as a detailed catalog nutrient with code `CNF-<Nutrient_Code>`. The English CNF name and a normalized unit are kept. The import report lists those source codes.

Examples from CNF 2026 that stay unmapped:

| CNF code                                                 | Why it stays separate                                               |
| -------------------------------------------------------- | ------------------------------------------------------------------- |
| 260, 261                                                 | Mannitol and sorbitol are not canonical sugars.                     |
| 329, 330                                                 | Hydroxy vitamin D forms are not vitamin D2, D3, or total vitamin D. |
| 341, 342, 343, 573                                       | Other or added tocopherols are not alpha-tocopherol.                |
| 409                                                      | Niacin equivalents are not preformed niacin.                        |
| 416                                                      | Biotin has no canonical row yet.                                    |
| 454                                                      | Betaine has no canonical row yet.                                   |
| 550                                                      | Aspartame is not a sugar.                                           |
| 578                                                      | Added vitamin B-12 is not total vitamin B-12.                       |
| Individual fatty acids other than ALA, EPA, DHA, and DPA | Totals stay mapped. Individual acids stay detailed.                 |
| 619                                                      | Undifferentiated 18:3 is not ALA. ALA is `851`.                     |

CNF foods stay separate from USDA foods even when `USDA_NDB_Code` is present.
