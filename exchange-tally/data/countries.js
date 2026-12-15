/* Exchange Tally: tipping customs for sit-down restaurants, by country (researched 15 Dec 2026).
   Each entry: cc (ISO 3166), cur (ISO 4217), and what is usually added to the menu price at a table:
     tax  : number = a sales tax added to the bill; 'var' = added but varies by state or province (you set it);
            {p, check:true} = may be added, check the bill
     svc  : {p, mode} mode 'added' = on the bill by law or custom; 'often' = often on the bill, check;
            'asked' = offered at the till, you may decline; 'incl' = already in the prices
     tip  : [lo, hi] extra tip people usually leave on top (0,0 = no tipping)
     def  : what one tap adds (tax on/off, svc on/off, tip %)
     note : optional extra line (a key in lang/tool.csv)
     src  : where it comes from
   Percentages are of the menu prices (the subtotal). Customs change: the guide says so, and the person can change every number. */
window.XT_COUNTRIES = [
  { cc:'DO', cur:'DOP', tax:18, svc:{p:10,mode:'added'}, tip:[10,15], def:{tax:1,svc:1,tip:10},
    src:['https://chambers.com/practice-guides/guides/corporate-tax-2026/dominican-republic/trends-and-developments','https://assets.kpmg.com/content/dam/kpmg/es/pdf/2017/08/Republica%20Dominicana%202017.pdf','https://www.frommers.com/tips/money-and-currency/tipping-in-the-dominican-republic/'] },
  { cc:'HT', cur:'HTG', svc:{p:10,mode:'often'}, tip:[10,15], def:{tip:10},
    src:['https://www.travelwithhello.com/blog/haiti-currency-money-guide','https://wildexpedition.com/es/paises/haiti/'] },
  { cc:'PR', cur:'USD', tax:'var', tip:[15,20], def:{tip:18},
    src:['https://www.tripmasters.com/puerto_rico_tipping/cms'] },
  { cc:'JM', cur:'JMD', svc:{p:10,mode:'often'}, tip:[10,15], def:{tip:10},
    src:['https://wise.com/us/travel-money/tip-calculator/jamaica','https://www.jamaicaobserver.com/2023/02/28/tipping-in-jamaica/'] },
  { cc:'CU', cur:'CUP', tip:[10,15], def:{tip:10}, note:'rateGap',
    src:['https://wise.com/us/travel-money/tip-calculator/cuba','https://authentic-cuba-travel.helpscoutdocs.com/article/218-is-tipping-recommended'] },
  { cc:'MX', cur:'MXN', tip:[10,15], def:{tip:10},
    src:['https://www.cbsnews.com/sanfrancisco/news/tipping-etiquette-around-the-world/'] },
  { cc:'CR', cur:'CRC', tax:13, svc:{p:10,mode:'added'}, tip:[0,10], def:{tax:1,svc:1,tip:0},
    src:['https://www.fodors.com/world/mexico-and-central-america/costa-rica/travel-tips/taxes-57103820','https://www.frommers.com/tips/money-and-currency/tipping-in-costa-rica-a-gratuities-guide-for-hotels-restaurants-and-tours'] },
  { cc:'PA', cur:'USD', tax:{p:7,check:true}, svc:{p:10,mode:'often'}, tip:[10,10], def:{tip:10},
    src:['https://panamarelocationtours.com/tipping-in-panama','https://www.tripmasters.com/tipping_in_panama/cms?cms=7312'] },
  { cc:'CO', cur:'COP', svc:{p:10,mode:'asked'}, tip:[0,0], def:{svc:1,tip:0},
    src:['https://www.turismocity.com.ar/promociones_aereas/p-Cuanto_se_deja_de_propina_en_cada_pais-2325.html'] },
  { cc:'BR', cur:'BRL', svc:{p:10,mode:'added'}, tip:[0,5], def:{svc:1,tip:0},
    src:['https://www.jacadatravel.com/the-explorer/top-tips-tipping-latin-america/','https://www.lonelyplanet.com/articles/tipping-customs-americas'] },
  { cc:'AR', cur:'ARS', tip:[10,10], def:{tip:10}, note:'cubierto',
    src:['https://www.argentina.travel/en/news/how-much-should-you-tip-at-a-bar-or-restaurant-in-argentina','https://landingpadba.com/tipping-and-gratuities-in-argentina/'] },
  { cc:'CL', cur:'CLP', tip:[10,10], def:{tip:10}, note:'suggested',
    src:['https://dicaschile.com.br/chile/gorjetas-no-chile-como-e-quanto-dar/','https://www.easyexpat.com/en/faq/entertainment/q117.htm'] },
  { cc:'PE', cur:'PEN', tip:[10,15], def:{tip:10},
    src:['https://www.cbsnews.com/sanfrancisco/news/tipping-etiquette-around-the-world/','https://theweek.com/articles/579567/how-much-tip-guide-globetrotters'] },
  { cc:'US', cur:'USD', tax:'var', tip:[15,20], def:{tip:18}, note:'preTax',
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] },
  { cc:'CA', cur:'CAD', tax:'var', tip:[15,20], def:{tip:15}, note:'preTax',
    src:['https://chatgpt.ca/blog/tipping-guide-canada','https://www.lonelyplanet.com/news/tipping-customs-around-the-world'] },
  { cc:'GB', cur:'GBP', svc:{p:12.5,mode:'often'}, tip:[10,10], def:{tip:10},
    src:['https://europe.stripes.com/military-life/restaurant-tipping-in-europe.html'] },
  { cc:'FR', cur:'EUR', svc:{p:15,mode:'incl'}, tip:[0,10], def:{tip:0},
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] },
  { cc:'ES', cur:'EUR', tip:[5,10], def:{tip:5}, note:'roundUp',
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] },
  { cc:'PT', cur:'EUR', tip:[5,10], def:{tip:5},
    src:['https://www.kayak.com/news/?p=82896','https://www.postoffice.co.uk/travel-money/tipping-in-spain'] },
  { cc:'IT', cur:'EUR', svc:{p:10,mode:'often'}, tip:[0,10], def:{tip:0}, note:'coperto',
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] },
  { cc:'DE', cur:'EUR', tip:[5,10], def:{tip:5}, note:'roundUp',
    src:['https://www.postoffice.co.uk/travel-money/tipping-in-spain','https://europe.stripes.com/military-life/restaurant-tipping-in-europe.html'] },
  { cc:'NL', cur:'EUR', tip:[5,10], def:{tip:5},
    src:['https://europe.stripes.com/military-life/restaurant-tipping-in-europe.html'] },
  { cc:'JP', cur:'JPY', tip:[0,0], def:{tip:0}, note:'noTip',
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] },
  { cc:'KR', cur:'KRW', tip:[0,0], def:{tip:0}, note:'noTip',
    src:['https://sisters.aarp.org/travel/international-tipping-customs-behaviors/'] },
  { cc:'CN', cur:'CNY', tip:[0,0], def:{tip:0}, note:'noTip',
    src:['https://www.skyscanner.com/tips-and-inspiration/tipping-internationally'] },
  { cc:'IN', cur:'INR', svc:{p:10,mode:'often'}, tip:[5,10], def:{tip:10},
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] },
  { cc:'LB', cur:'LBP', tip:[10,10], def:{tip:10},
    src:['https://www.kupi.com/en/blog/tips-in-the-middle-east-and-africa'] },
  { cc:'AE', cur:'AED', svc:{p:10,mode:'often'}, tip:[10,15], def:{tip:10},
    src:['https://visitdubai.com/cs/articles/tipping-in-dubai','https://www.lonelyplanet.com/articles/tipping-customs-middle-east'] },
  { cc:'ZA', cur:'ZAR', svc:{p:10,mode:'often'}, tip:[10,15], def:{tip:10},
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] },
  { cc:'NG', cur:'NGN', tax:12.5, svc:{p:10,mode:'often'}, tip:[5,10], def:{tax:1,tip:5}, note:'lagos',
    src:['https://zikoko.com/?p=344018','https://www.tripmasters.com/tipping_in_nigeria/cms?cms=12723&wF=0&wH=0'] },
  { cc:'AU', cur:'AUD', tip:[0,10], def:{tip:0},
    src:['https://www.which.co.uk/reviews/travel-money/article/tipping-abroad-a3O4v4P7Xy3S'] }
];
/* where a phone's region points, for the home currency (anything not here falls back to US dollars) */
window.XT_REGION_CUR = { US:'USD', PR:'USD', CA:'CAD', MX:'MXN', DO:'DOP', HT:'HTG', JM:'JMD', CU:'CUP', CR:'CRC', PA:'USD',
  CO:'COP', BR:'BRL', AR:'ARS', CL:'CLP', PE:'PEN', GB:'GBP', JP:'JPY', KR:'KRW', CN:'CNY', IN:'INR', LB:'LBP', AE:'AED',
  ZA:'ZAR', NG:'NGN', AU:'AUD', NZ:'NZD', CH:'CHF', SE:'SEK', NO:'NOK', DK:'DKK', PL:'PLN', CZ:'CZK', HU:'HUF', TR:'TRY',
  IL:'ILS', EG:'EGP', MA:'MAD', KE:'KES', GH:'GHS', SN:'XOF', CI:'XOF', CM:'XAF', SG:'SGD', HK:'HKD', TW:'TWD', TH:'THB',
  PH:'PHP', VN:'VND', ID:'IDR', MY:'MYR', SA:'SAR', QA:'QAR', TT:'TTD', BS:'BSD', BB:'BBD', GT:'GTQ', HN:'HNL', NI:'NIO',
  SV:'USD', EC:'USD', UY:'UYU', PY:'PYG', BO:'BOB', VE:'VES',
  AT:'EUR', BE:'EUR', CY:'EUR', EE:'EUR', FI:'EUR', FR:'EUR', DE:'EUR', GR:'EUR', IE:'EUR', IT:'EUR', LV:'EUR', LT:'EUR',
  LU:'EUR', MT:'EUR', NL:'EUR', PT:'EUR', SK:'EUR', SI:'EUR', ES:'EUR', HR:'EUR', BG:'EUR' };
