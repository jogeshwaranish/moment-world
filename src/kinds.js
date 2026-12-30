// Every kind of thing a moment file can ask for by name.
import { furry } from './shapes.js';
import { person } from './person.js';
import { dog } from './dog.js';
import { cat } from './cat.js';
import * as land from './landscape.js';
import { things } from './things.js';

export const KINDS = { ...things, person, dog, cat, furry, peaks: land.peaks, clouds: land.clouds, ground: land.ground, hills: land.rolling, water: land.water, trees: land.trees, grass: land.grass, flowers: land.flowers, city: land.city, room: land.room, fire: land.fire, lights: land.lightString, birds: land.birds, fireworks: land.fireworks, specks: land.specks, tent: land.tent };
