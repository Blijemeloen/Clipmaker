// Productlijst van het LadiesNight-bestelformulier.
// Bij een nieuw formulier (nieuwe periode) deze lijst bijwerken.
export const CATALOG_PERIOD = "4 september 2026 - 15 januari 2027";

// [code, naam, prijs]; prijs null = bedrag wordt op het formulier ingevuld.
const ROWS = [
  // Verzorging
  ["A1", "Femme Intime Watermeloen", 28.99],
  ["A2", "Femme Intime Perzik", 28.99],
  ["A3", "Femme Intime Seductive", 28.99],
  ["A4", "DNA Bodyshave for men", 28.99],
  ["A5", "Feromonen Parfum - Seductive", 49.99],
  ["A7", "Feromonen Pillow & Body Mist Seductive", 27.99],
  ["A9", "Feromonen Parfum - Seductive for men", 44.99],
  ["A10", "Seductive Pakket", 89.99],
  // IntiDisc
  ["B1", "IntiDisc + Sleeve + Glijmiddel", 29.99],
  ["B2", "IntiDisc Sterilisator", 18.99],
  ["B3", "IntiDisc All Inclusive", 47.99],
  // Lustverhogend
  ["C1", "Viacream Ultimate for women", 19.99],
  ["C2", "Viacream Ultimate for men", 19.99],
  // Massage
  ["E1", "Ladies Glide 120ml", 27.99],
  ["E2", "Ladies Glide 150ml", 27.99],
  ["E4", "The Flame of Aphrodisia Bourbon", 26.99],
  ["E5", "The Flame of Aphrodisia Seductive", 26.99],
  ["E9", "Massage Handschoen", 29.99],
  // Smaakvol voorspel
  ["D3", "Oral Pleasures Pornstar Martini", 19.99],
  ["D6", "Oral Pleasures Warming Caramel", 19.99],
  ["D8", "Oral Pleasures Likeur 43 + 26", 19.99],
  ["D9", "Oral Pleasures Crème Brûlée", 19.99],
  // Clitorale stimulatie
  ["G3", "I Want", 34.99],
  ["G5", "Venus XL", 39.99],
  ["G6", "Blaze", 49.99],
  ["G7", "Tickler", 79.99],
  ["G8", "Cherry", 54.99],
  ["G21", "Playr", 59.99],
  ["G22", "Juliska 2.0", 59.99],
  ["G23", "Magnificent", 59.99],
  ["G26", "Moonlight", 69.99],
  ["G29", "Kisses", 39.99],
  ["G30", "Aphrodite", 54.99],
  ["G31", "Medusa", 44.99],
  ["G32", "Lilith", 49.99],
  ["G33", "Moiren", 49.99],
  // Vaginale stimulatie
  ["K6", "Lover Plus", 49.99],
  ["K7", "The Royal", 69.99],
  ["K8", "Adam 2.0", 39.99],
  // Vaginale & clitorale stimulatie
  ["H4", "Little Rabbit", 59.99],
  ["H5", "Mini Tarzan", 69.99],
  ["H13", "The New Tarzan", 89.99],
  ["H14", "Hera DeLuxe", 79.99],
  ["H16", "The Duchess", 79.99],
  ["H17", "Pallas", 49.99],
  // G-spot stimulatie
  ["I2", "Grazia", 79.99],
  ["I4", "Olivia", 39.99],
  ["I5", "Iris", 49.99],
  ["I6", "Precious Pearl", 39.99],
  // Clitorale & G-spot stimulatie
  ["L4", "The Magic Stick DeLuxe", 89.99],
  ["L9", "La Reina", 89.99],
  ["L10", "Marquise", 89.99],
  // Clitoraal, G-spot & vaginale stimulatie
  ["V1", "Jenny", 119.99],
  ["V2", "Elora", 69.99],
  ["V3", "Passione", 99.99],
  // Voor hem
  ["J1", "Mansturbator Set", 29.99],
  ["J5", "Rockhard", 19.99],
  ["J8", "His Pleasure Set", 29.99],
  // Voor samen
  ["P1", "Enjoy4Two", 69.99],
  ["P2", "BBHS", 29.99],
  ["P4", "Maestro", 49.99],
  ["P5", "Share And Care", 49.99],
  ["P6", "Hidden Pleasure", 49.99],
  ["P14", "Uvibe 4.0", 89.99],
  ["P18", "Playtime", 79.99],
  ["P19", "Eros", 79.99],
  // Anale stimulatie
  ["M2", "SYA", 49.99],
  ["M4", "Special Glide 50ml", 14.99],
  ["M8", "El Diamante", 49.99],
  // 50 Shades
  ["N1", "Spanker", 19.99],
  ["N3", "The Biatch", 59.99],
  ["N4", "Bosslady", 24.99],
  ["N6", "Diva", 19.99],
  ["N7", "Geisha Secrets", 26.99],
  ["N14", "Secret Playroom", 59.99],
  // By Kaat
  ["Z1", "DailyKaat", 99.99],
  ["Z2", "Kegeltraining by Kaat", 39.99],
  ["Z3", "Dilatoren by Kaat", 49.99],
  ["Z5", "What Couples Want by Kaat", 19.99],
  ["Z6", "Let's Talk About Sex", 14.99],
  ["Z9", "Truth/Dare or Guess Friends Edition by Kaat", 69.99],
  // Fun
  ["Y1", "IJsjesmal Party Editie", 24.99],
  ["Y2", "Dirty Secs", 19.99],
  // Hygiëne
  ["R1", "Toycleaner", 9.99],
  // LadiesNight Samplepack
  ["S1", "LadiesNight Samplepack", 19.99],
  // Giftcard (bedrag zelf ingevuld, min. 10 en oplopend met 5)
  ["T1", "Cadeaukaart Nachtkastje.nl", null],
  // VIP-product (alleen met VIP-kaart, max. 1 per persoon)
  ["U1", "Dirty Secs (VIP)", 15.99],
  ["U2", "Eros (VIP)", 63.99],
  ["U3", "Tickler (VIP)", 63.99],
];

export const CATALOG = Object.fromEntries(ROWS.map(([code, name, price]) => [code, { code, name, price }]));

export const SHIPPING = { thuis: 7.5, nietBijBuren: 0.5 };

// Compacte lijst voor in de prompt.
export function catalogText() {
  return ROWS.map(([code, name]) => `${code} ${name}`).join("\n");
}
