/**
 * A few CNF-shaped rows for tests. These are not a CNF download.
 * Columns match the official 2026 CSV files.
 */
export function cnfFixtureFiles(): Record<string, string> {
  return {
    'food_name.csv': withBom(
      [
        'Food_Code,Food_Description_EN,Food_Description_FR,Alternate_Description_EN,Alternate_Description_FR,Food_Source_Code,USDA_NDB_Code,CNF_Food_Group_Code,Comment_EN,Comment_FR,ScientificName,Food_Last_Updated_Date',
        '10,Cheese souffle,Soufflé au fromage,,,20,,22,,,,2012-06-28',
        '11,,Sans nom anglais,,,20,,22,,,,2012-06-28',
        "12,Olive oil,Huile d'olive,,,20,,4,,,,2012-06-28",
      ].join('\n'),
    ),
    'cnf_food_group.csv': withBom(
      [
        'CNF_Food_Group_Code,CNF_Food_Group_Description_EN,CNF_Food_Group_Description_FR',
        '22,Mixed Dishes,Mets composés',
        '4,Fats and Oils,Matières grasses et huiles',
      ].join('\n'),
    ),
    'nutrient_name.csv': withBom(
      [
        'Nutrient_Code,Nutrient_Symbol,Nutrient_Unit,Nutrient_Name_EN,Nutrient_Name_FR,Tagname,Nutrient_Decimals',
        '203,PROT,Gram,Protein,Protéines,PROCNT,2',
        '208,KCAL,kilocalorie,Energy (kilocalories),Énergie (kilocalories),ENERC_KCAL,0',
        '268,KJ,kilojoule,Energy (kilojoules),Énergie (kilojoules),ENERC_KJ,0',
        '260,MANN,Gram,Mannitol,Mannitol,MANN,2',
        '319,RT-µg,Microgram,Retinol,Rétinol,RETOL,0',
        '321,BC-µg,Microgram,Beta carotene,Bêta-carotène,CARTB,0',
        '324,D3+D2-IU,International Unit,Vitamin D (International Units),Vitamine D,VITD,0',
        '328,D3+D2-µg,Microgram,Vitamin D (D2 + D3),Vitamine D,VITD,1',
        '417,FOLA,Microgram,Total folacin,Folacine totale,FOL,0',
        '431,FOAC,Microgram,Folic acid,Acide folique,FOLAC,0',
        '432,FOLN,Microgram,Naturally occurring folate,Folate naturel,FOLFD,0',
        '435,DFE,Microgram,Dietary folate equivalents,Équivalents de folate alimentaire,FOLDFE,0',
      ].join('\n'),
    ),
    'nutrient_amount.csv': withBom(
      [
        'Food_Code,Nutrient_Code,Nutrient_Amount,STD_Error,Observations,Nutrient_Source_Code,Nutrient_Last_Updated_Date',
        '10,203,9.544150000,0.0000,0.0,51,2010-04-16',
        '10,208,221,0,0,51,2010-04-16',
        '10,268,925,0,0,51,2010-04-16',
        '10,260,0.12,0,0,51,2010-04-16',
        '10,319,12,0,0,51,2010-04-16',
        '10,321,4,0,0,51,2010-04-16',
        '10,324,40,0,0,51,2010-04-16',
        '10,328,1.0,0,0,51,2010-04-16',
        '10,417,20,0,0,51,2010-04-16',
        '10,431,5,0,0,51,2010-04-16',
        '10,432,15,0,0,51,2010-04-16',
        '10,435,23,0,0,51,2010-04-16',
        '10,999,1,0,0,51,2010-04-16',
        '12,268,3700,0,0,51,2010-04-16',
        '12,324,80,0,0,51,2010-04-16',
        '12,203,,0,0,51,2010-04-16',
        '12,260,-1,0,0,51,2010-04-16',
        '99,203,1,0,0,51,2010-04-16',
      ].join('\n'),
    ),
    'measure_weight_conversion.csv': withBom(
      [
        'Food_Code,Measure_Type_Code,Measure_Code,Measure_Weight_Conversion,Measure_Weight_Conversion_Last_Updated_Date',
        '10,6,415,100.38,1997-05-01',
        '10,6,341,40.1520004,1997-05-01',
        '10,3,900,12,1997-05-01',
        '10,9,901,80,1997-05-01',
        '10,6,902,0.0000004,1997-05-01',
        '10,6,1116,175,2014-07-31',
        '12,6,500,250,1997-05-01',
      ].join('\n'),
    ),
    'measure_type.csv': withBom(
      [
        'Measure_Type_Code,Measure_Type_Description_EN,Measure_Type_Description_FR',
        '3,Refuse,Portion non comestible',
        "6,User-defined,Défini par l'utilisateur",
        '9,Yield,Rendement',
      ].join('\n'),
    ),
    'measure_name.csv': withBom(
      [
        'Measure_Code,Measure_Description_and_Unit_EN,Measure_Description_and_Unit_FR',
        '415,250 ml,250 ml',
        '341,100 ml,100 ml',
        '900,1 bone,1 os',
        '901,1 yield,1 rendement',
        '902,trace,trace',
        '500,1 pudding cup,1 coupe de pouding',
      ].join('\n'),
    ),
  };
}

export function cnfFixtureMissingColumn(): Record<string, string> {
  const files = cnfFixtureFiles();
  files['food_name.csv'] = withBom(
    'Food_Code,Food_Description_FR\n10,Soufflé au fromage\n',
  );
  return files;
}

function withBom(text: string): string {
  return `\uFEFF${text}\n`;
}
