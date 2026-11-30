// The mesoanalysis fields offered as the questions a chaser asks (the website's ingredients map, index.html, and
// the game's Analysis layer, server/GameFields.js): each question is answered by one field, and `why` says in
// plain words what the field shows and the rough numbers that matter (SPC's usual rules of thumb). Any other
// field is still offered under its own label. One list, so the website and the game ask the same questions.
export const FIELD_QUESTIONS = Object.freeze([
  { key: 'mlcape', ask: 'Where can storms grow?', short: 'Fuel', why: 'The fuel for updrafts. Above about 1,000 J/kg storms can be strong; above 2,500 they can explode.' },
  { key: 'mlcin', ask: 'Is the lid still on?', short: 'Cap', why: 'The cap holding storms down. Near 0 it is gone; above about 100 J/kg storms struggle to break through.' },
  { key: 'readiness', ask: 'Where will storms start?', short: 'Start', why: 'Where lift is winning against the cap. Storms form first where this is highest.' },
  { key: 'scp', ask: 'Could storms become supercells?', short: 'Supercells', why: 'Fuel and wind shear together. Above 1 supports supercells; above 4 strongly.' },
  { key: 'srh01', ask: 'Is there spin near the ground?', short: 'Spin', why: 'How much the lowest kilometre of wind turns into a storm. 150+ m²/s² favours tornadoes.' },
  { key: 'stp', ask: 'Tornado ingredients?', short: 'Tornado', why: 'Fuel, low cloud bases and turning winds together. Above 1 favours strong (EF2+) tornadoes.' },
  { key: 'dewpoint', ask: 'Where is the moisture?', short: 'Moisture', why: 'Gulf moisture feeding storms. Dewpoints in the 60s °F and up are rich.' },
  { key: 'shear06', ask: 'Is there enough wind shear?', short: 'Shear', why: 'The change in wind from the ground to 6 km. 40 kt and up organises storms into supercells.' }
]);
export const questionOf = key => FIELD_QUESTIONS.find(q => q.key === key) ?? null;
