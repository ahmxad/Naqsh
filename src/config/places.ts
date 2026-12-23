/** The photographs that make up the site's rooms, with the credit each licence asks for (listed on /credits/). */
import fezCourtyard from '../assets/places/fez-courtyard.webp';
import fezCourtyardPhone from '../assets/places/fez-courtyard-phone.webp';
import shirazLight from '../assets/places/shiraz-light.jpg';
import shirazLightPhone from '../assets/places/shiraz-light-phone.jpg';
import lahoreGate from '../assets/places/lahore-gate.jpg';
import samarkandDoor from '../assets/places/samarkand-door.jpg';
import marrakechDoor from '../assets/places/marrakech-door.jpg';
import kashanGlass from '../assets/places/kashan-glass.jpg';
import fezPassage from '../assets/places/fez-passage.jpg';
import kashanHouse from '../assets/places/kashan-house.jpg';
import kashanOculus from '../assets/places/kashan-oculus.jpg';
import isfahanBazaar from '../assets/places/isfahan-bazaar.jpg';
import kashanThreshold from '../assets/places/kashan-threshold.jpg';
import granadaNight from '../assets/places/granada-night.jpg';

/** The strips of the two gate photographs an upright phone shows, cropped so they stay sharp and small. */
export const gateStrips = { wall: fezCourtyardPhone, hall: shirazLightPhone };

export const places = {
  fezCourtyard: {
    image: fezCourtyard,
    name: "Bou Inania Madrasa",
    where: "Fez, Morocco",
    alt: "The shaded courtyard of a madrasa: carved plaster and cedar above green zellige tile, and an arched doorway",
    photographer: "Petar Milošević",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Main_courtyard_of_Bou_Inania_Madrasa,_Fez,_Marocco.jpg",
    changes: "cropped, doorway cut out",
  },
  shirazLight: {
    image: shirazLight,
    name: "Nasir al-Mulk Mosque",
    where: "Shiraz, Iran",
    alt: "Morning sun through stained glass, throwing red, blue and green light across carpets under tiled vaults",
    photographer: "Diego Delso",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Mezquita_de_Nasirolmolk,_Shiraz,_Ir%C3%A1n,_2016-09-24,_DD_66-68_HDR.jpg",
    changes: "resized, cropped on phones",
  },
  lahoreGate: {
    image: lahoreGate,
    name: "Wazir Khan Mosque",
    where: "Lahore, Pakistan",
    alt: "An entrance arch framed in blue and yellow tile, with a Persian couplet in nastaliq above it",
    photographer: "Muhammad Umair Mirza",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Mosaic_at_Entrance_of_Wazir_Khan_Mosque,_Lahore.jpg",
    changes: "cropped",
  },
  samarkandDoor: {
    image: samarkandDoor,
    name: "Shah-i-Zinda",
    where: "Samarkand, Uzbekistan",
    alt: "Sunlight on a carved wooden door set in blue tile, at the top of worn brick steps",
    photographer: "Petar Milošević",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:%D0%9C%D0%B0%D0%B2%D0%B7%D0%BE%D0%BB%D0%B5%D0%B9_%D1%8D%D0%BC%D0%B8%D1%80%D0%B0_%D0%91%D1%83%D1%80%D1%83%D0%BD%D0%B4%D1%83%D0%BA%D0%B0,_%D0%A1%D0%B0%D0%BC%D0%B0%D1%80%D0%BA%D0%B0%D0%BD%D0%B4_(Amir_Burunduk_Mausoleum,_Shah-i-Zinda,_Samarkand).jpg",
    changes: "cropped",
  },
  marrakechDoor: {
    image: marrakechDoor,
    name: "Ben Youssef Madrasa",
    where: "Marrakech, Morocco",
    alt: "A tall cedar door carved with stars, between panels of zellige tile and white stucco",
    photographer: "SafiaMens",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Ornate_wooden_door_Ben_Youssef_Madrasa.jpg",
    changes: "cropped",
  },
  kashanGlass: {
    image: kashanGlass,
    name: "Tabatabaei House",
    where: "Kashan, Iran",
    alt: "A dark room lit by five arched stained-glass windows",
    photographer: "reibai",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    source: "https://commons.wikimedia.org/wiki/File:Stained_glass_work_at_the_Tab%C4%81tab%C4%81ei_House,_Kashan.jpg",
    changes: "cropped",
  },
  fezPassage: {
    image: fezPassage,
    name: "Bou Inania Madrasa",
    where: "Fez, Morocco",
    alt: "A vaulted plaster passage ending in a wooden door",
    photographer: "R Prazeres",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Bou_Inania_Madrasa_bab_al-hafa_DSCF4890.jpg",
    changes: "cropped",
  },
  kashanHouse: {
    image: kashanHouse,
    name: "Borujerdi House",
    where: "Kashan, Iran",
    alt: "The courtyard front of a brick merchant house, covered in carved stucco under a deep blue sky",
    photographer: "Diego Delso",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Casa_hist%C3%B3rica_de_Boroujerdi,_Kashan,_Ir%C3%A1n,_2016-09-19,_DD_32.jpg",
    changes: "cropped",
  },
  kashanOculus: {
    image: kashanOculus,
    name: "Tabatabaei House",
    where: "Kashan, Iran",
    alt: "A round inner court open to the sky, with a stone pool in the middle",
    photographer: "Diego Delso",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Casa_hist%C3%B3rica_de_Tabatabaeis,_Kashan,_Ir%C3%A1n,_2016-09-19,_DD_65.jpg",
    changes: "cropped",
  },
  isfahanBazaar: {
    image: isfahanBazaar,
    name: "Coppersmiths’ Bazaar",
    where: "Isfahan, Iran",
    alt: "A long vaulted bazaar lined with copper pots and brass samovars",
    photographer: "ترنج سپاهان",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Isfahan_(35).jpg",
    changes: "cropped",
  },
  kashanThreshold: {
    image: kashanThreshold,
    name: "Tabatabaei House",
    where: "Kashan, Iran",
    alt: "Someone standing in a bright doorway, seen from inside a dark brick room",
    photographer: "مرتضی آقابیگی",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Tabatabaei_house_kashan_iran_28032010547.jpg",
    changes: "cropped",
  },
  granadaNight: {
    image: granadaNight,
    name: "Court of the Myrtles, Alhambra",
    where: "Granada, Spain",
    alt: "Lamplit arches at night, mirrored in a still pool",
    photographer: "Grand Parc - Bordeaux",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    source: "https://commons.wikimedia.org/wiki/File:Nasride_Palace_-_La_Alhambra_de_Granada_Spain_Andalousia_-_Picture_Image_Photography_-_By_night_reflections_(14691494298).jpg",
    changes: "cropped",
  },
} as const;

export type Place = (typeof places)[keyof typeof places];

/** Doorways that stand for categories, in display order. */
export const doors: readonly Place[] = [places.lahoreGate, places.samarkandDoor, places.marrakechDoor, places.kashanGlass, places.fezPassage];
