-- Stage 4 seed: the 31 made-up v6 ETFs (generated from reference/prototype-v6.html by the v6 code
-- itself: FCAT, FUNDS, riskN, and each fund's mu / sd / p0 from mul(hash(id))), then 3 years of
-- daily prices, and a wallet + plans for every existing teen.

insert into public.etf_categories (code, title, purpose, moves, sort_order) values
  ('au', 'Australian shares', 'Long-term growth from Australian businesses, often with dividends.', 'Rises and falls with the Australian share market. It can drop 20% or more in a bad year.', 1),
  ('sm', 'Small and mid companies', 'Growth from smaller companies that may grow faster than large ones.', 'Usually moves more than large companies, up and down.', 2),
  ('gl', 'Global shares', 'Growth spread across many countries, not just Australia.', 'Moves with world markets and with the Australian dollar.', 3),
  ('em', 'Emerging markets', 'Growth from economies that are still developing quickly.', 'Can swing a lot with politics, currencies and commodity prices.', 4),
  ('se', 'Sectors and themes', 'A focused bet on one industry, such as technology or healthcare.', 'Less spread out, so it can rise or fall much more than the broad market.', 5),
  ('pr', 'Property', 'Income and growth from owners of shopping centres, offices and warehouses.', 'Sensitive to interest rates and the property cycle.', 6),
  ('bo', 'Bonds', 'Steadier value and regular interest.', 'Usually moves less than shares. It can fall when interest rates rise.', 7),
  ('ca', 'Cash and short-term', 'Keeping value steady while earning some interest.', 'Barely moves. Growth is low and may not keep up with rising prices.', 8),
  ('di', 'Diversified mixes', 'A ready-made mix of shares, bonds and cash in one fund.', 'Moves less than an all-shares fund, more than an all-bonds fund.', 9),
  ('et', 'Ethically screened', 'Shares chosen using a published set of ethical rules about what is left out.', 'Moves with share markets. Leaving some industries out can make it behave differently.', 10);

insert into public.etfs (code, name, short_name, category, fee, risk, description) values
  ('EX01', 'Example Australian 200 Fund', 'Australian 200', 'au', 0.07, 'Higher', 'The 200 largest companies on the ASX.'),
  ('EX02', 'Example Australian 50 Leaders Fund', 'Australian 50 Leaders', 'au', 0.10, 'Higher', 'The 50 largest Australian companies.'),
  ('EX03', 'Example Australian Dividend Fund', 'Australian Dividend', 'au', 0.30, 'Higher', 'Australian companies chosen for paying regular dividends.'),
  ('EX04', 'Example Broad Australian Market Fund', 'Broad Australian Market', 'au', 0.05, 'Higher', 'About 300 large and medium Australian companies.'),
  ('EX05', 'Example Australian Small Companies Fund', 'Australian Small Companies', 'sm', 0.35, 'Highest', 'About 200 smaller Australian companies.'),
  ('EX06', 'Example Australian Mid-Cap Fund', 'Australian Mid-Cap', 'sm', 0.30, 'Highest', 'Medium-sized Australian companies outside the top 50.'),
  ('EX07', 'Example World Shares Fund', 'World Shares', 'gl', 0.12, 'Higher', 'About 1,500 large companies in developed countries.'),
  ('EX08', 'Example US 500 Fund', 'US 500', 'gl', 0.04, 'Higher', 'The 500 largest companies in the United States.'),
  ('EX09', 'Example Global Shares (Currency Hedged) Fund', 'Global Shares (Currency Hedged)', 'gl', 0.20, 'Higher', 'Large global companies, with most currency moves removed.'),
  ('EX10', 'Example All-World Fund', 'All-World', 'gl', 0.18, 'Higher', 'Companies in both developed and emerging countries.'),
  ('EX11', 'Example Europe Shares Fund', 'Europe Shares', 'gl', 0.30, 'Higher', 'Large companies across Europe.'),
  ('EX12', 'Example Asia Leaders Fund', 'Asia Leaders', 'gl', 0.40, 'Higher', 'Large companies in Asian markets.'),
  ('EX13', 'Example Emerging Markets Fund', 'Emerging Markets', 'em', 0.35, 'Highest', 'Companies in fast-growing economies such as India, Brazil and parts of Asia.'),
  ('EX14', 'Example Emerging Markets Leaders Fund', 'Emerging Markets Leaders', 'em', 0.45, 'Highest', 'The largest companies in emerging markets.'),
  ('EX15', 'Example Global Technology Fund', 'Global Technology', 'se', 0.48, 'Highest', 'Large technology companies around the world.'),
  ('EX16', 'Example Global Healthcare Fund', 'Global Healthcare', 'se', 0.45, 'Highest', 'Healthcare and medical companies around the world.'),
  ('EX17', 'Example Global Infrastructure Fund', 'Global Infrastructure', 'se', 0.50, 'Highest', 'Owners of toll roads, airports, pipelines and power networks.'),
  ('EX18', 'Example Australian Resources Fund', 'Australian Resources', 'se', 0.34, 'Highest', 'Australian mining and energy companies.'),
  ('EX19', 'Example Australian Property Fund', 'Australian Property', 'pr', 0.23, 'Highest', 'Australian listed property trusts: shopping centres, offices and warehouses.'),
  ('EX20', 'Example Global Property Fund', 'Global Property', 'pr', 0.40, 'Higher', 'Listed property companies around the world.'),
  ('EX21', 'Example Australian Bond Fund', 'Australian Bond', 'bo', 0.15, 'Lower', 'Loans to Australian governments and companies.'),
  ('EX22', 'Example Government Bond Fund', 'Government Bond', 'bo', 0.12, 'Lower', 'Loans to Australian federal and state governments.'),
  ('EX23', 'Example Global Bond (Hedged) Fund', 'Global Bond (Hedged)', 'bo', 0.20, 'Lower', 'Loans to governments and companies worldwide, with most currency moves removed.'),
  ('EX24', 'Example Corporate Bond Fund', 'Corporate Bond', 'bo', 0.25, 'Lower', 'Loans to large companies that pay interest.'),
  ('EX25', 'Example Cash Fund', 'Cash', 'ca', 0.18, 'Lowest', 'Bank deposits that earn interest.'),
  ('EX26', 'Example Short-Term Bond Fund', 'Short-Term Bond', 'ca', 0.15, 'Lowest', 'Loans that are repaid within a few years.'),
  ('EX27', 'Example Balanced Mix Fund', 'Balanced Mix', 'di', 0.27, 'Medium', 'A ready-made mix of about 50% shares and 50% bonds and cash.'),
  ('EX28', 'Example Growth Mix Fund', 'Growth Mix', 'di', 0.27, 'Medium', 'A ready-made mix of about 70% shares and 30% bonds and cash.'),
  ('EX29', 'Example High Growth Mix Fund', 'High Growth Mix', 'di', 0.27, 'Medium', 'A ready-made mix of about 90% shares and 10% bonds.'),
  ('EX30', 'Example Ethically Screened Global Fund', 'Ethically Screened Global', 'et', 0.40, 'Higher', 'Global companies that pass a published set of ethical screens.'),
  ('EX31', 'Example Ethically Screened Australian Fund', 'Ethically Screened Australian', 'et', 0.35, 'Highest', 'Australian companies that pass a published set of ethical screens.');

insert into private.etf_model (etf_code, mu, sd, p0) values
  ('EX01', 0.006363964941445738, 0.041227806011214854, 48),
  ('EX02', 0.006082922151032836, 0.0435691611841321, 58),
  ('EX03', 0.005990949851833284, 0.041767939958721405, 53),
  ('EX04', 0.005794019719026983, 0.03913006510585547, 56),
  ('EX05', 0.007213211116148159, 0.05020667598117143, 61),
  ('EX06', 0.007569915057579055, 0.050821552444715055, 15),
  ('EX07', 0.007442535803467036, 0.04474738530786708, 53),
  ('EX08', 0.006908030403219164, 0.04212819804847241, 46),
  ('EX09', 0.007497750348644331, 0.044839242168422784, 20),
  ('EX10', 0.006628314127912745, 0.04317772066472098, 25),
  ('EX11', 0.007391667358484119, 0.04598312799157575, 65),
  ('EX12', 0.0074752438173629355, 0.0417841650640592, 41),
  ('EX13', 0.006435170707525685, 0.05166047781775705, 19),
  ('EX14', 0.007649129247199744, 0.054163313977653164, 52),
  ('EX15', 0.008075277256965639, 0.059197896958328784, 21),
  ('EX16', 0.007585711158812046, 0.0626752818133682, 50),
  ('EX17', 0.007443708912655711, 0.061304733524098994, 19),
  ('EX18', 0.008288654808327555, 0.054928284488618376, 70),
  ('EX19', 0.005463193582370878, 0.046283619980094955, 50),
  ('EX20', 0.004676687689498067, 0.04523557896050624, 69),
  ('EX21', 0.00308734016334638, 0.010898638295195997, 73),
  ('EX22', 0.0032699431611690672, 0.011562359538115562, 58),
  ('EX23', 0.0032724055153783415, 0.012763058479875326, 45),
  ('EX24', 0.0027649289483204485, 0.013063079500570894, 56),
  ('EX25', 0.003607936952565797, 0.0011283782479539512, 17),
  ('EX26', 0.0034954228437738496, 0.0011444260045140981, 16),
  ('EX27', 0.005178590909810737, 0.02644966843072325, 41),
  ('EX28', 0.0048361945657525215, 0.023149194398429246, 56),
  ('EX29', 0.005447946745436638, 0.027012818326475098, 39),
  ('EX30', 0.0073310588281136, 0.0411826668404974, 21),
  ('EX31', 0.007192377287289127, 0.04707626483123749, 62);

-- 3 years of trading days up to today (Sydney). The market-tick job adds each new day.
select private.ensure_prices();

select private.setup_invest_for_teen(id) from public.teens;
