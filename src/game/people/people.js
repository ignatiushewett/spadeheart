// Who people are, to look at and to hear: a man or a woman, and the rest of their look (engine/actors.js personLook), kept on them.
import { personLook } from '../../engine/actors.js';

const FEMALE = new Set(`Dee Ana Priya Yuki Rosa Noor Fatima Mei Kasia Nadia Lena Aaliyah Adaeze Agnes Aiko Alba Alma Amara Anika Asha Astrid
Ayesha Bea Bianca Birdie Brigid Camille Carmen Celia Chloe Cleo Connie Dalia Delia Devi Dolores Dorothy Ebony Edith Efua Elif Elena
Esther Farah Fern Fiona Flora Gemma Gloria Grace Greta Hana Hattie Helen Holly Ida Imani Inez Ines Irene Ivy Jada Jia Joelle Josie June
Katya Kavya Keisha Lara Leila Lian Lily Lin Lucia Lydia Mabel Magda Mara Marisol Marta Maya Mila Miriam Neela Nell Nina Nkechi Nora
Odessa Olga Oona Pearl Petra Pilar Ramona Raquel Rhea Ruth Sabina Sadie Salma Selma Shanice Simone Sofia Stella Svetlana Talia Tamika
Tess Thea Trina Uma Valentina Vera Vivian Wanda Willa Xiomara Yara Yasmin Yvonne Zainab Zara Zofia Zora Odalys Maeve Esi Halima Bella
Nia Bronwyn Maureen Ma Mrs. Mrs Ms. Miss Mother Sister Grandma Aunt`.split(/\s+/));
const MALE = new Set(`Marcus Tomasz Leon Ike Gil Eddie Darnell Hector Ravi Otis Vince Abe Adrian Ahmed Aleksei Amir Andre Angelo Anton Arjun
Armando Aurelio Bao Basil Benji Bernard Bilal Bohdan Bruno Caleb Cedric Chidi Clyde Colm Damian Dante Darius Dariusz Dembe Desmond Diego
Dimitri Dominic Duc Dwayne Elias Emeka Emil Ezra Felix Femi Gabe Gideon Goran Gus Hank Hassan Henrik Hiro Hugo Hyun Ibrahim Ilya Isaac
Ivan Jamal Janusz Jasper Javier Jimmy Joaquin Jonah Juan Junior Kieran Kamal Kareem Kelvin Kenji Khalid Kofi Kwame Lamar Lars Leroy Liam
Lionel Lorenzo Luther Mads Malik Manny Mateo Mehmet Milo Minh Moses Musa Nabil Nasir Nate Nico Nikolai Obi Olu Omar Orlando Oscar Pablo
Paolo Pedro Quentin Quincy Rafael Rahul Rashid Reuben Rocco Roman Salim Santiago Seamus Sergei Silas Sione Solomon Sunil Tariq Teddy
Thabo Theo Tobias Tunde Uri Viktor Wade Walt Wei Wendell Winston Xavier Yusuf Zaid Zeke Dutch Cole Arthur Reggie Declan Isaiah Deacon
Pops Mr. Mr Father Brother Grandpa Uncle Big`.split(/\s+/));
// The people the settlements are built round, where the name alone does not say.
const CAST = {
  abara: 0, lucky: 1, bits: 0, ramos: 1, wen: 1, tam: 0, jules: 1, dwyer: 0, hobbs: 0, ellis: 0, rennick: 0, sprocket: 1, hex: 1, lark: 1,
  rook: 0, tiny: 0, petrakis: 1, okafor: 1, halloran: 1, rat: 1, brandt: 1, loretta: 1, sister: 1, tierney: 1, carvalho: 1, ybarra: 1,
};

// And those whose own look is settled, rather than as it falls (personLook's options).
const OWN = {
  loretta: { skin: 11, hair: 0, style: 0, neck: 0, glasses: false },   // Odessa Calloway: as she was first drawn, dark, with short black hair
};

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// A woman? From who they are in the story, else their name, else as it falls.
export function femaleByName(name, loreId) {
  if (loreId && CAST[loreId] !== undefined) return CAST[loreId] === 1;
  for (const w of String(name || '').split(/\s+/)) { if (FEMALE.has(w)) return true; if (MALE.has(w)) return false; }
  return hash(String(name || '')) % 2 === 0;
}

// Someone's look and sex, worked out once and kept on them.
export function lookOf(n) {
  if (n.look === undefined) {
    if (n.female === undefined) n.female = femaleByName(n.name, n.loreId);
    n.look = personLook(hash(`${n.name}|${n.loreId || ''}|${n.camp ?? ''}|${n.kind || ''}|${n.variant}`), { female: n.female, kid: !!n.kid, ...OWN[n.loreId] });
  }
  return n.look;
}

// Half of them go without their settlement's colours: no armband, and plain clothes where the place has clothes of its own. Always the same
// ones, and never the watch, the leaders or a patrol, who have to be told apart.
const COLOURS = new Set(['resident', 'vendor', 'named', 'wanderer']);
export function plainly(n) {
  if (n.plain === undefined) n.plain = COLOURS.has(n.kind) && ((hash(`${n.name}|${n.camp ?? ''}|colours`) >>> 17) & 1) === 1;
  return n.plain;
}
