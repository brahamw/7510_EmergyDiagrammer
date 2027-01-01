/*
 * Emergy Diagrammer - accounting: the Ellis House example and the blank buildings made from it.
 * Copyright (c) 2027 William W. Braham. MIT License.
 */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var D = node ? require('./accounting_data.js') : root.AccountingData;
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  /* an input; fixed = a constant that blank buildings keep */
  function inp(id, label, value, unit, fixed) { var o = { id: id, label: label, value: value, unit: unit || '' }; if (fixed) o.fixed = true; return o; }
  var P = ', Material Services & Concentrated Power';

  function ellis() {
    return {
      format: 'emergy-accounting', version: 1, title: 'Ellis House', building: 'House',
      vars: [
        inp('site_area', 'Site area', 1265.99, 'm2'), inp('floor_area', 'Floor area', 340.688, 'm2'), inp('footprint', 'Building footprint', 175.033, 'm2'),
        inp('occupants', 'Occupants', 4, 'people'), inp('rainfall', 'Annual rainfall', 1.0668, 'm/yr'), inp('income', 'Annual household income', 117596, '$/yr')
      ],
      sections: [
        { id: 'renewable', tier: 'Site', name: 'Renewable Inputs' }, { id: 'landscape', tier: 'Site', name: 'Landscape' }, { id: 'location', tier: 'Site', name: 'Location & Transportation' },
        { id: 'shelterCon', tier: 'Shelter', name: 'Building Construction, Shelter' }, { id: 'conditioning', tier: 'Shelter', name: 'Building Conditioning - Utilities' },
        { id: 'settingCon', tier: 'Setting', name: 'Building Construction, Setting' }, { id: 'kitchen', tier: 'Setting', name: 'Kitchen' + P },
        { id: 'bath', tier: 'Setting', name: 'Bathroom' + P }, { id: 'laundry', tier: 'Setting', name: 'Laundry' + P }, { id: 'work', tier: 'Setting', name: 'Work & entertainment' + P }
      ],
      flows: [
        { id: 'sun', name: 'Sunlight', cat: 'R', note: 1, unit: 'J', uev: 'sun', order: 1, place: [['renewable', 1]], formula: 'insolation*3600*site_area',
          inputs: [inp('insolation', 'Insolation', 1469015, 'Wh/m2 yr')], info: 'Annual insolation from TMY weather data. 3600 J/Wh.' },
        { id: 'rain', name: 'Rain (chemical potential)', cat: 'R', note: 2, unit: 'J', uev: 'rainChem', order: 2, place: [['renewable', 1]], formula: 'rainfall*site_area*1000000*gibbs*(1-runoff)',
          inputs: [inp('runoff', 'Fraction that runs off the site', 0.6), inp('gibbs', 'Gibbs free energy of rain', 4.72, 'J/g', true)], info: 'Gibbs free energy = (8.314 J/mole/deg)(287 K)/(18 g/mole) ln(999990 ppm/965000 ppm). 1E6 g/m3.' },
        { id: 'rainGeo', name: 'Rain (geo potential)', cat: 'R', note: 3, unit: 'J', uev: 'rainGeo', order: 3, place: [['renewable', 1]], formula: 'footprint*rainfall*roof_runoff*1000*height*9.8',
          inputs: [inp('height', 'Average height, roof to ground', 2, 'm'), inp('roof_runoff', 'Roof runoff fraction', 1, '', true)], info: 'Water 1000 kg/m3; gravity 9.8 m/s2.' },
        { id: 'wind', name: 'Wind (kinetic energy)', cat: 'R', note: 4, unit: 'J', uev: 'wind', order: 4, place: [['renewable', 1]], formula: 'site_area*air*drag*wind^3*31400000',
          inputs: [inp('wind', 'Geostrophic wind speed', 7.08, 'm/s'), inp('air', 'Air density', 1.25, 'kg/m3', true), inp('drag', 'Drag coefficient', 0.00187, '', true)], info: 'Geostrophic wind is about the surface wind speed divided by 0.6 (4.25 m/s for the Ellis House). 3.14E7 s/yr.' },
        { id: 'water', name: 'Water', kind: 'water', cat: 'material', note: 7, wasteNote: 8, unit: 'L', uev: 'water', wasteUev: 'wastewater', formula: 'occupants*liters*365',
          inputs: [inp('liters', 'Water per person', 381.6, 'L/day')], indoor: 0.6875, outdoor: 'landscape',
          uses: [{ name: 'Laundry', weight: 0.217, section: 'laundry', hot: true }, { name: 'Shower', weight: 0.168, section: 'bath', hot: true }, { name: 'Toilet', weight: 0.267, section: 'bath', hot: true },
            { name: 'Bathroom faucet', weight: 0.0785, section: 'bath', hot: true }, { name: 'Bath', weight: 0.017, section: 'bath', hot: true }, { name: 'Dishwasher', weight: 0.014, section: 'kitchen', hot: true }, { name: 'Kitchen faucet', weight: 0.0785, section: 'kitchen', hot: true }],
          info: 'Uses from the US EPA residential water use survey, 1999.' },
        { id: 'food', name: 'Food', cat: 'material', note: 9, unit: 'J', uev: 'food', order: 30, place: [['kitchen', 1]], formula: 'occupants*calories*4187*365', inputs: [inp('calories', 'Food per person', 2500, 'kcal/day')], info: '4187 J/kcal.' },
        { id: 'supplies', name: 'Non-durable Supplies', cat: 'material', note: 10, unit: '$', uev: 'money', order: 30, place: [['work', 1]], formula: 'supplies_income*supplies_share',
          inputs: [inp('supplies_income', 'Income used for supplies', 118000, '$/yr'), inp('supplies_share', 'Fraction spent on non-durable supplies', 0.15742, '')], info: '15.74% of income, less food and beverages, is the US average.' },
        { id: 'waste', name: 'Solid Waste', cat: 'material', note: 11, unit: 'kg', uev: 'solidWaste', order: 50, place: [['kitchen', .5], ['work', .5]], formula: 'occupants*waste_each', inputs: [inp('waste_each', 'Waste per person', 733, 'kg/yr')], info: '733 kg/yr per person is the US average.' },
        { id: 'fertP', name: 'Fertilizer, P', cat: 'material', note: 16, unit: 'g', uev: 'phosphorus', order: 35, place: [['landscape', 1]], formula: 'p_rate*site_area-footprint', inputs: [inp('p_rate', 'Phosphate applied', 3.5925, 'g/m2')] },
        { id: 'fertN', name: 'Fertilizer, N', cat: 'material', note: 16, unit: 'g', uev: 'nitrogen', order: 36, place: [['landscape', 1]], formula: 'n_rate*(site_area-footprint)', inputs: [inp('n_rate', 'Nitrogen applied', 10.65, 'g/m2')] },
        { id: 'tax', name: 'Location (annual property tax)', cat: 'location', note: 14, unit: '$', uev: 'money', order: 30, place: [['location', 1]], formula: 'property_tax', inputs: [inp('property_tax', 'Annual property tax', 9000, '$/yr')] },
        { id: 'commuteCar', name: 'Commuting, Car (fuel)', cat: 'location', note: 15, unit: 'J', uev: 'gasoline', order: 31, place: [['location', 1]], formula: 'car_commuters*car_miles*car_days/mpg*114000*1055',
          inputs: [inp('car_commuters', 'Commuters by car', 1, 'people'), inp('car_miles', 'Daily commute', 32, 'mi/day'), inp('car_days', 'Days per year', 220, 'days/yr'), inp('mpg', 'Fuel economy', 27.5, 'mi/gal', true)], info: '114,000 Btu/gal; 1055 J/Btu.' },
        { id: 'commuteTrain', name: 'Commuting, Train (electricity)', cat: 'location', note: 15, unit: 'J', uev: 'electricity', order: 32, place: [['location', 1]], formula: 'rail_commuters*rail_miles*rail_days*rail_kwh*3600000',
          inputs: [inp('rail_commuters', 'Commuters by train', 1, 'people'), inp('rail_miles', 'Daily commute', 30, 'mi/day'), inp('rail_days', 'Days per year', 220, 'days/yr'), inp('rail_kwh', 'Electricity per passenger mile', 0.1447, 'kWh/mi', true)] },
        { id: 'cars', name: 'Cars', hierName: 'Cars (depreciated)', cat: 'asset', note: 6, unit: 'kg', uev: 'car', life: 14, order: 33, place: [['location', 1]], formula: 'cars*car_mass', inputs: [inp('cars', 'Number of cars', 2), inp('car_mass', 'Mass of a car', 1361, 'kg', true)] },
        { id: 'laborSite', name: 'Labor, Site', baseName: 'Household Labor, Homeowner', hierName: 'Labor, Homeowner', cat: 'labor', note: 13, unit: 'J', uev: 'labor', order: 60, place: [['landscape', 1]], formula: 'hours*2500*4186/8', inputs: [inp('hours', 'Hours of work', 146, 'hr/yr')], info: '2500 kcal/day, 4186 J/kcal, 8 hr/day.' },
        { id: 'laborShelter', name: 'Labor, Shelter', baseName: 'Household Labor, Homeowner', hierName: 'Labor, Homeowner', cat: 'labor', note: 13, unit: 'J', uev: 'labor', order: 60, place: [['shelterCon', 1]], formula: 'hours*2500*4186/8', inputs: [inp('hours', 'Hours of work', 91, 'hr/yr')], info: 'Hours from the US Department of Labor survey.' },
        { id: 'laborSetting', name: 'Labor, Setting', baseName: 'Household Labor, Homeowner', hierName: 'Labor, Homeowner', cat: 'labor', note: 13, unit: 'J', uev: 'labor', order: 60, place: [['kitchen', 1]], formula: 'hours*2500*4186/8', inputs: [inp('hours', 'Hours of work', 1100, 'hr/yr')], info: 'Hours from the US Department of Labor survey.' },
        { id: 'fedTax', name: 'Federal Tax', cat: 'export', note: 18, unit: '$', uev: 'money', formula: 'fed_rate*income', inputs: [inp('fed_rate', 'Federal tax rate', 0.28)] },
        { id: 'stateTax', name: 'State Tax', cat: 'export', note: 18, unit: '$', uev: 'money', formula: 'state_rate*income', inputs: [inp('state_rate', 'State tax rate', 0.031)] },
        { id: 'income', name: 'Household Income', cat: 'import', note: 17, unit: '$', uev: 'money', formula: 'income', inputs: [] }
      ],
      energy: {
        sources: [
          { id: 'gas', name: 'Natural Gas', short: 'Gas', uev: 'natGas', amount: D.gasJ, unit: 'J' }, { id: 'elec', name: 'Electricity', short: 'Elec.', uev: 'electricity', amount: D.elecJ, unit: 'J' },
          { id: 'oil', name: 'Oil, Heat', short: 'Oil', uev: 'oilHeat', amount: 0, unit: 'J' }, { id: 'solar', name: 'Solar Thermal', short: 'Solar', uev: 'solarThermal', amount: 0, unit: 'J' }, { id: 'pv', name: 'Photovoltaic Electricity', short: 'PV', uev: 'pv', amount: 0, unit: 'J' }
        ],
        uses: D.endUse.map(function (r) {
          var S = { 'Space Heating': ['heating', 'Heating', 'conditioning', 40], 'Space Cooling': ['cooling', 'Cooling', 'conditioning', 41], 'Ventilation': ['vent', 'Ventilation', 'conditioning', 42], 'Lighting': ['lighting', 'Illumination', 'conditioning', 43],
            'Water Heating': ['hotwater', 'Water - Heating', null, 22], 'Wet Cleaning': ['wet', 'Elec - Wet Cleaning', 'laundry', 40], 'Refrigeration': ['fridge', 'Food - Refrigeration', 'kitchen', 40], 'Cooking': ['cooking', 'Food - Cooking', 'kitchen', 41],
            'Electronics': ['electronics', 'Elec. - Electronics', 'work', 55], 'Computers': ['computers', 'Elec. - Electronics', 'work', 55], 'Other': ['other', 'Elec. - Electronics', 'work', 55] }[r[0]];
          var sh = {}; if (r[1] !== null) sh.gas = r[1]; if (r[2] !== null) sh.elec = r[2];
          return { id: S[0], name: r[0], row: S[1], place: S[2] ? [[S[2], 1]] : 'hotwater', order: S[3], shares: sh };
        })
      },
      groups: copy(D.groups), contents: copy(D.contents), uevs: copy(D.uevs),
      review: [
        { id: 'elec', title: 'Grid electricity', text: 'The workbook mix gives 2.185E5 sej/J. The Diagrammer library gives 1.776E5, mainly because its UEV for nuclear is 62,310, not 254,706.', from: [['uevs.electricity.use', 'mix']], to: [['uevs.electricity.use', 'lib']] },
        { id: 'water', title: 'Public water supply (river)', text: 'The workbook has 1.551E9 sej/L. The library has 1.173E9 (Tampa, river source).', from: [['uevs.water.use', 'value']], to: [['uevs.water.use', 'lib']] },
        { id: 'labor', title: 'Homeowner labor', text: 'The workbook uses "Labor", 3.56E7 sej/J. The library also has "Home labor", 2.21E7. Both cite Odum 1996.', from: [['uevs.labor.lib', D.uevs.labor.lib]], to: [['uevs.labor.lib', 'Others|Home labor|Odum, 1996|sej/J']] },
        { id: 'fertP', title: 'Phosphorus fertilizer', text: 'The workbook formula has no parentheses, so the footprint is subtracted from the grams applied instead of from the site area.', from: [['flows.fertP.formula', 'p_rate*site_area-footprint']], to: [['flows.fertP.formula', 'p_rate*(site_area-footprint)']] },
        { id: 'income', title: 'Income used for supplies', text: 'The workbook uses $118,000 for supplies and $117,596 for income and taxes. This uses one income for both.', from: [['flows.supplies.formula', 'supplies_income*supplies_share']], to: [['flows.supplies.formula', 'income*supplies_share']] },
        { id: 'hot', title: 'Hot water and toilets', text: 'The workbook divides water heating by all indoor water, including toilets. This leaves toilets out. It moves emergy between rooms and does not change the total.', from: [['flows.water.uses.2.hot', true]], to: [['flows.water.uses.2.hot', false]] },
        { id: 'hdpe', title: 'HDPE density', text: 'The workbook has 30 kg/m3, which is typical of foam. Solid HDPE is about 950. Check whether the quantity is foam or solid.', from: [['groups.shelter.rows.shelter7.density', 30]], to: [['groups.shelter.rows.shelter7.density', 950]] },
        { id: 'asphalt', title: 'Asphalt paving density', text: 'The workbook has 720.8 kg/m3 for the driveway. Compacted asphalt paving is about 2,300.', from: [['groups.sitework.rows.sitework6.density', copy(D.groups[0].rows[5].density)]], to: [['groups.sitework.rows.sitework6.density', 2300]] }
      ]
    };
  }

  var TYPES = {
    house: { name: 'House', text: 'Kitchen, bathroom, laundry, and work and entertainment' },
    office: { name: 'Office', text: 'Workspaces, kitchen and break room, restrooms' },
    school: { name: 'School', text: 'Classrooms, kitchen and dining, restrooms' },
    other: { name: 'Other building', text: 'One general activity section to rename or divide' }
  };

  /** A blank building: the same structure as the Ellis House, with its quantities cleared. */
  function starter(type) {
    var m = ellis(), house = type === 'house', f = {};
    delete m.review;
    m.title = 'New ' + TYPES[type].name.toLowerCase(); m.building = TYPES[type].name;
    m.vars.forEach(function (v) { v.value = null; });
    m.flows.forEach(function (x) { f[x.id] = x; x.inputs.forEach(function (i) { if (!i.fixed) i.value = null; }); });
    f.fertP.formula = 'p_rate*(site_area-footprint)';
    f.supplies.formula = 'income*supplies_share'; f.supplies.inputs.shift();
    f.water.uses[2].hot = false;
    m.energy.sources.forEach(function (s) { s.amount = null; s.unit = 'kWh'; });
    m.energy.sources[0].unit = 'therm';
    m.energy.uses.forEach(function (u) { u.shares = {}; });
    m.groups.forEach(function (g) { g.rows.forEach(function (r) { r.qty = null; }); });
    m.contents.items = [];
    if (!house) {
      var name = { office: ['Kitchen & break room', 'Restrooms', 'Workspaces'], school: ['Kitchen & dining', 'Restrooms', 'Classrooms'], other: ['', '', 'Activities'] }[type];
      var one = type === 'other', gone = one ? ['kitchen', 'bath', 'laundry'] : ['laundry'];
      m.sections = m.sections.filter(function (s) { return gone.indexOf(s.id) < 0; });
      ['kitchen', 'bath', 'work'].forEach(function (id, i) { m.sections.forEach(function (s) { if (s.id === id) s.name = name[i] + P; }); });
      var to = function (p) { return p.map(function (q) { return gone.indexOf(q[0]) < 0 ? q : ['work', q[1]]; }); };
      m.flows.forEach(function (x) { if (x.place) x.place = to(x.place); });
      if (one) f.waste.place = [['work', 1]];
      m.energy.uses = m.energy.uses.filter(function (u) { return u.id !== 'wet'; });
      m.energy.uses.forEach(function (u) { if (u.place !== 'hotwater') u.place = to(u.place); });
      f.water.uses = one ? [{ name: 'All indoor uses', weight: 1, section: 'work', hot: true }] :
        [{ name: 'Kitchen', weight: null, section: 'kitchen', hot: true }, { name: 'Restroom faucets', weight: null, section: 'bath', hot: true }, { name: 'Toilets', weight: null, section: 'bath', hot: false }];
      f.water.indoor = null; f.water.info = '';
      m.vars.forEach(function (v) { if (v.id === 'income') v.label = 'Annual revenue or budget'; });
      m.vars.push(inp('days', 'Days in use', null, 'days/yr'));
      f.water.formula = 'occupants*liters*days'; f.food.formula = 'occupants*calories*4187*days';
      f.supplies.formula = 'supplies_cost'; f.supplies.inputs = [inp('supplies_cost', 'Spending on supplies', null, '$/yr')]; f.supplies.info = '';
      f.waste.info = ''; f.cars.off = f.fedTax.off = f.stateTax.off = true;
      f.income.name = 'Revenue or Budget';
      ['laborSite', 'laborShelter', 'laborSetting'].forEach(function (k) { f[k].baseName = f[k].hierName = 'Labor, Occupants & Staff'; f[k].info = '2500 kcal/day, 4186 J/kcal, 8 hr/day.'; });
      f.laborSetting.place = [['work', 1]];
    }
    return m;
  }

  var api = { ellis: ellis, starter: starter, TYPES: TYPES, LIFE: D.lifespans, LIFE_REFS: D.lifeRefs };
  if (node) module.exports = api; else root.AccountingModels = api;
})(typeof window !== 'undefined' ? window : this);
