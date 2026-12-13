// Local practice session only. No access to browser saves, inventory or the main engine.
import {createRace} from '/race.mjs';
import {createRaceStore} from '/race-store.mjs';
import {COURSES} from '/race-rules.mjs';

const data = await (await fetch('/data.json')).json();
for (const asset of Object.values(data.assets)) asset.image = '/' + asset.image;
const records = new Map();
const store = createRaceStore({getItem: k => records.get(k), setItem: (k,v) => records.set(k,v)},
  {cars: data.cars.map(c => c.key), courses: COURSES.map(c => c.key)});
const button = document.querySelector('main button');
const race = createRace(data, {store, owned: () => Object.fromEntries(data.cards.map(c => [c.id,true])),
  sfx() {}, onDismiss() { button.focus(); }});
button.disabled = false;
button.onclick = () => race.open('d');
button.click();
