// The Pay Dirt songbook: the tunes core/music.js plays. Six are original (written for this game) and six are
// public-domain traditional tunes in a newer acoustic (newgrass / folk-pop) arrangement. See music-notes.md.
//
// How a tune is written:
//   beats  beats in a bar (2 for reels, 3 for waltzes, 4 for the rest); bpm counts those beats
//   grid   slots in a bar. Each melody token fills one slot: a note ("F#5"), "-" (hold the last note) or
//          "." (rest). A note may start with "/" (slide into it) or "~" (ornament it).
//   chords one bar per "|", a bar may hold several chords (they split it evenly)
//   form   the order of sections. { p: part, lead: instrument, back: who backs it, v: how far the lead
//          varies the tune (0 plain .. 2 most), harm: a second instrument playing a third under the lead,
//          dyn: loudness, perc: drums (modern tunes) }. { kick: part } is a 2-bar kick-off (the end of that
//          part), { intro: "chords" } a chords-only intro. Every tune ends with a cadence the engine adds.
//   back   "full", "band" (no fiddle pads), "light" (guitar and bass), "bare" (bass only), "pads", "guitar", "solo"
//   perc   "off", "light", "full", "build" (comes in over the section); only modern tunes have drums
export const TUNES = [
  // ======================= originals =======================
  {
    name: "Tailings Pile Reel", src: "original", mood: "lively", key: "A", beats: 2, grid: 8, bpm: 114, feel: "reel",
    parts: {
      A: { chords: "A | A | D | A | A | F#m | E | E A",
        mel: "A4 - C#5 E5 A5 E5 C#5 E5 | F#5 E5 C#5 A4 B4 C#5 B4 A4 | F#4 A4 D5 F#5 E5 D5 C#5 B4 | A4 C#5 E5 C#5 B4 A4 F#4 E4 |"
          + "A4 - C#5 E5 A5 G#5 A5 B5 | C#6 B5 A5 F#5 E5 C#5 A4 C#5 | B4 - G#4 B4 E5 D5 C#5 B4 | B4 G#4 E4 G#4 A4 - - ." },
      B: { chords: "D | A | D | E | D | A | E | E A",
        mel: "A5 - F#5 A5 D6 A5 F#5 D5 | E5 - C#5 E5 A5 E5 C#5 A4 | D5 E5 F#5 A5 B5 A5 F#5 D5 | E5 - B4 E5 G#5 B5 G#5 E5 |"
          + "F#5 - D5 F#5 A5 F#5 D5 A4 | C#5 B4 A4 C#5 E5 A5 E5 C#5 | B4 C#5 D5 E5 F#5 E5 D5 B4 | C#5 B4 G#4 B4 A4 - - ." },
    },
    form: [
      { kick: "A", lead: "fiddle" },
      { p: "A", lead: "fiddle", back: "band" }, { p: "A", lead: "fiddle", back: "full", v: 1 },
      { p: "B", lead: "fiddle", back: "full" }, { p: "B", lead: "fiddle", back: "full", v: 1 },
      { p: "A", lead: "banjo", back: "band" }, { p: "A", lead: "banjo", back: "band", v: 1 },
      { p: "B", lead: "banjo", back: "band" }, { p: "B", lead: "banjo", back: "band", v: 1 },
      { p: "A", lead: "mandolin", back: "full" }, { p: "A", lead: "mandolin", back: "full", v: 1 },
      { p: "B", lead: "mandolin", back: "full", v: 1 }, { p: "B", lead: "harmonica", back: "light" },
      { p: "A", lead: "banjo", back: "bare", dyn: 0.75 }, { p: "A", lead: "banjo", back: "light", dyn: 0.9, v: 1 },
      { p: "B", lead: "fiddle", back: "full", harm: "mandolin", v: 2 }, { p: "B", lead: "fiddle", back: "full", harm: "mandolin", v: 2 },
      { p: "A", lead: "fiddle", back: "full", v: 2, dyn: 1.05 },
    ],
  },
  {
    name: "Bucketful Breakdown", src: "original", mood: "lively", key: "G", beats: 2, grid: 8, bpm: 120, feel: "reel",
    parts: {
      A: { chords: "G | G | C | G | G | Em | D | D G",
        mel: "D5 - - B4 - - G4 - | A4 B4 D5 E5 D5 B4 A4 G4 | E5 - - C5 - - G4 - | D5 E5 D5 B4 G4 A4 B4 D5 |"
          + "G5 - - D5 - - B4 - | A4 B4 D5 B4 A4 G4 E4 G4 | F#4 A4 D5 - C5 A4 F#4 A4 | A4 F#4 D4 F#4 G4 - - ." },
      B: { chords: "Em | Em | C | G | Em | C | D | D G",
        mel: "B4 - - E5 - - G5 - | F#5 E5 D5 B4 G4 B4 E5 B4 | C5 - - E5 - - G5 - | G5 F#5 E5 D5 B4 A4 G4 B4 |"
          + "E5 - - G5 - - B5 - | A5 G5 E5 C5 E5 G5 E5 C5 | D5 - A4 D5 F#5 E5 D5 C5 | A4 F#4 D4 F#4 G4 - - ." },
    },
    form: [
      { kick: "A", lead: "banjo" },
      { p: "A", lead: "banjo", back: "light" }, { p: "A", lead: "banjo", back: "band", v: 1 },
      { p: "B", lead: "banjo", back: "band" }, { p: "B", lead: "banjo", back: "band", v: 1 },
      { p: "A", lead: "fiddle", back: "full" }, { p: "A", lead: "fiddle", back: "full", v: 1 },
      { p: "B", lead: "fiddle", back: "full" }, { p: "B", lead: "fiddle", back: "full", v: 1 },
      { p: "A", lead: "mandolin", back: "full" }, { p: "B", lead: "mandolin", back: "full", v: 1 },
      { p: "A", lead: "harmonica", back: "light" }, { p: "B", lead: "harmonica", back: "light", v: 1 },
      { p: "A", lead: "banjo", back: "bare", dyn: 0.75 }, { p: "A", lead: "banjo", back: "band", v: 1 },
      { p: "B", lead: "fiddle", back: "full", harm: "mandolin", v: 2 }, { p: "B", lead: "banjo", back: "full", v: 2, dyn: 1.05 },
    ],
  },
  {
    name: "Ranger Station Stroll", src: "original", mood: "calm", key: "C", beats: 4, grid: 8, bpm: 100, swing: 0.18, feel: "walk",
    parts: {
      A: { chords: "C | C | F | C | C | A7 | D7 G7 | C",
        mel: "E4 - G4 - C5 - - D5 | E5 - D5 C5 A4 - G4 - | F4 - A4 - C5 - D5 - | E5 - - - . . G4 A4 |"
          + "C5 - C5 D5 E5 - G5 - | G5 - E5 C#5 A4 - G4 - | F#4 - A4 D5 B4 - G4 F4 | E4 - G4 - C5 - - ." },
      B: { chords: "F | F | C | A7 | D7 | G7 | C | C",
        mel: "A4 - C5 - F5 - E5 - | D5 - C5 A4 F4 - A4 - | G4 - C5 - E5 - D5 - | C#5 - E5 - A5 - G5 - |"
          + "F#5 - - E5 D5 - A4 - | B4 - D5 - F5 - D5 B4 | C5 - E5 - G5 - E5 - | C5 - - - . . . ." },
    },
    form: [
      { intro: "C | G7" },
      { p: "A", lead: "harmonica", back: "band" }, { p: "A", lead: "fiddle", back: "full" },
      { p: "B", lead: "harmonica", back: "full", v: 1 }, { p: "A", lead: "mandolin", back: "band" },
      { p: "B", lead: "fiddle", back: "full", v: 1 }, { p: "A", lead: "guitar", back: "pads", dyn: 0.85 },
      { p: "B", lead: "harmonica", back: "full", harm: "fiddle", v: 1 }, { p: "A", lead: "fiddle", back: "full", harm: "harmonica", v: 1 },
    ],
  },
  {
    name: "Home Creek Waltz", src: "original", mood: "calm", key: "D", beats: 3, grid: 6, bpm: 96, feel: "waltz",
    parts: {
      A: { chords: "D | D | G | D | D | Bm | E7 | A7 | D | D | G | G | D | A7 | D | D",
        mel: "A4 - - - D5 - | F#5 - - - E5 D5 | B4 - - - D5 - | A4 - - - F#4 A4 | D5 - - - F#5 - | F#5 - E5 - D5 - | G#4 - B4 - E5 - | E5 - - - C#5 B4 |"
          + "A4 - - - D5 - | F#5 - - - A5 - | B5 - A5 - G5 - | D5 - - - B4 - | F#5 - E5 - D5 - | E5 - - - C#5 - | D5 - - - - - | - - - - . ." },
      B: { chords: "G | G | D | D | A7 | A7 | D | D7 | G | G | D | B7 | Em | A7 | D | D",
        mel: "B4 - - - D5 - | G5 - - - F#5 G5 | A5 - - - F#5 - | D5 - - - - - | C#5 - - - E5 - | G5 - - - F#5 E5 | F#5 - - - D5 - | C5 - - - A4 - |"
          + "B4 - - - D5 - | G5 - - - B5 - | A5 - - - F#5 - | D#5 - - - F#5 - | G5 - - - E5 - | C#5 - E5 - G5 - | F#5 - - - E5 C#5 | D5 - - - . ." },
    },
    form: [
      { intro: "D | G | A7 | D" },
      { p: "A", lead: "fiddle", back: "full" }, { p: "B", lead: "fiddle", back: "full" },
      { p: "A", lead: "accordion", back: "light" }, { p: "B", lead: "mandolin", back: "full" },
      { p: "A", lead: "harmonica", back: "full", v: 1 }, { p: "A", lead: "fiddle", back: "full", harm: "mandolin", v: 1 },
    ],
  },
  {
    name: "Lantern on the Creek", src: "original", mood: "calm", key: "E", beats: 4, grid: 8, bpm: 72, feel: "ballad",
    parts: {
      A: { chords: "E | A | E | B7 | E | A | E B7 | E",
        mel: "G#4 - B4 - E5 - - - | C#5 - B4 - A4 - - - | G#4 - F#4 - E4 - G#4 - | A4 - G#4 - F#4 - - - |"
          + "G#4 - B4 - E5 - F#5 - | G#5 - F#5 - E5 - C#5 - | B4 - G#4 - F#4 - A4 - | G#4 - - - E4 - - -" },
      B: { chords: "C#m | C#m | A | E | A | E | F#7 B7 | E",
        mel: "E5 - - - C#5 - E5 - | G#5 - - - E5 - - - | F#5 - E5 - C#5 - A4 - | B4 - - - G#4 - - - |"
          + "A4 - C#5 - E5 - A5 - | G#5 - F#5 - E5 - B4 - | A#4 - C#5 - D#5 - A4 - | B4 - G#4 - E4 - - -" },
    },
    form: [
      { intro: "E | B7", back: "guitar" },
      { p: "A", lead: "harmonica", back: "light" }, { p: "A", lead: "fiddle", back: "full" },
      { p: "B", lead: "harmonica", back: "full", v: 1 }, { p: "A", lead: "guitar", back: "pads" },
      { p: "B", lead: "fiddle", back: "full", harm: "harmonica", v: 1 }, { p: "A", lead: "harmonica", back: "light", dyn: 0.8 },
    ],
  },
  {
    name: "Saddle Ridge Lope", src: "original", mood: "calm", key: "F", beats: 4, grid: 8, bpm: 92, swing: 0.3, feel: "lope",
    parts: {
      A: { chords: "F | F | Bb | F | Dm | G7 | C7 | F",
        mel: "C5 - - A4 F4 - A4 - | C5 - D5 C5 A4 - - - | Bb4 - D5 - F5 - D5 - | C5 - - - A4 - F4 G4 |"
          + "A4 - D5 - F5 - E5 D5 | B4 - D5 - G5 - F5 - | E5 - D5 - C5 - Bb4 - | A4 - - - F4 - - -" },
      B: { chords: "Dm | Dm | Bb | F | Gm | C7 | F | F",
        mel: "D5 - - - F5 - A5 - | A5 - G5 - F5 - D5 - | F5 - - - D5 - Bb4 - | C5 - - - A4 - C5 - |"
          + "Bb4 - D5 - G5 - - - | E5 - G5 - Bb5 - G5 - | A5 - - - F5 - C5 - | F5 - - - . . . ." },
    },
    form: [
      { kick: "A", lead: "fiddle" },
      { p: "A", lead: "fiddle", back: "band" }, { p: "A", lead: "harmonica", back: "full" },
      { p: "B", lead: "fiddle", back: "full", v: 1 }, { p: "B", lead: "accordion", back: "light" },
      { p: "A", lead: "mandolin", back: "full" }, { p: "B", lead: "harmonica", back: "full", v: 1 },
      { p: "A", lead: "fiddle", back: "full", harm: "harmonica", v: 1 },
    ],
  },

  // ======================= public-domain traditional tunes, newer arrangements =======================
  // Melodies: Soldier's Joy, Cripple Creek, Old Joe Clark, Red River Valley and Streets of Laredo follow the
  // public-domain scores on their Wikipedia articles; Clementine is the well-known 1880s melody.
  // "Ar", "Br", "Cr" parts are the same tune over new (re-harmonised) chords.
  {
    name: "Soldier's Joy", src: "traditional fiddle reel (18th-19th c.)", mood: "lively", key: "D", beats: 2, grid: 8, bpm: 116, feel: "reel", modern: true,
    parts: {
      A: { chords: "D | D | D | A | D | D | D A | D",
        mel: "A4 - F#4 - D4 - F#4 - | A4 - D5 - D5 - D5 B4 | A4 - F#4 - D4 - F#4 - | E4 - E4 F#4 E4 - D5 B4 |"
          + "A4 - F#4 - D4 - F#4 - | A4 - D5 - D5 - D5 E5 | F#5 - - - E5 - - - | D5 - D5 F#5 D5 - D5 B4" },
      A2: { chords: "D | D | D | A | D | D | D A | D",
        mel: "A4 - F#4 - D4 - F#4 - | A4 - D5 - D5 - D5 B4 | A4 - F#4 - D4 - F#4 - | E4 - E4 F#4 E4 - D5 B4 |"
          + "A4 - F#4 - D4 - F#4 - | A4 - D5 - D5 - D5 E5 | F#5 - - - E5 - - - | D5 - D5 D5 D5 - D5 E5" },
      Ar: { chords: "D | Bm7 | Gmaj7 | A | D | Bm7 | Em7 A | D",
        mel: "A4 - F#4 - D4 - F#4 - | A4 - D5 - D5 - D5 B4 | A4 - F#4 - D4 - F#4 - | E4 - E4 F#4 E4 - D5 B4 |"
          + "A4 - F#4 - D4 - F#4 - | A4 - D5 - D5 - D5 E5 | F#5 - - - E5 - - - | D5 - D5 D5 D5 - D5 E5" },
      B: { chords: "D | G | D | A | D | G | D A | D",
        mel: "F#5 - G5 - A5 - G5 F#5 | E5 - E5 F#5 G5 - E5 G5 | F#5 - G5 - A5 - G5 F#5 | E5 D5 C#5 B4 A4 - D5 E5 |"
          + "F#5 - G5 - A5 - G5 F#5 | E5 - E5 F#5 G5 - G5 G5 | F#5 E5 D5 F#5 E5 D5 C#5 D5 | D5 - D5 D5 D5 - D5 E5" },
      B2: { chords: "D | G | D | A | D | G | D A | D",
        mel: "F#5 - G5 - A5 - G5 F#5 | E5 - E5 F#5 G5 - E5 G5 | F#5 - G5 - A5 - G5 F#5 | E5 D5 C#5 B4 A4 - D5 E5 |"
          + "F#5 - G5 - A5 - G5 F#5 | E5 - E5 F#5 G5 - G5 G5 | F#5 E5 D5 F#5 E5 D5 C#5 D5 | D5 - D5 F#5 D5 - B4 ." },
      Br: { chords: "Bm7 | Gmaj7 | D | A | Bm7 | Gmaj7 | Em7 A | D",
        mel: "F#5 - G5 - A5 - G5 F#5 | E5 - E5 F#5 G5 - E5 G5 | F#5 - G5 - A5 - G5 F#5 | E5 D5 C#5 B4 A4 - D5 E5 |"
          + "F#5 - G5 - A5 - G5 F#5 | E5 - E5 F#5 G5 - G5 G5 | F#5 E5 D5 F#5 E5 D5 C#5 D5 | D5 - D5 F#5 D5 - B4 ." },
    },
    form: [
      { kick: "A2", lead: "fiddle", perc: "off" },
      { p: "A", lead: "fiddle", back: "light", perc: "light" }, { p: "A2", lead: "fiddle", back: "band", perc: "build" },
      { p: "B", lead: "fiddle", back: "full", perc: "full" }, { p: "B2", lead: "fiddle", back: "full", perc: "full", v: 1 },
      { p: "A", lead: "banjo", back: "band", perc: "full" }, { p: "A2", lead: "banjo", back: "band", perc: "full", v: 1 },
      { p: "Br", lead: "mandolin", back: "full", perc: "full" }, { p: "Br", lead: "mandolin", back: "full", perc: "full", v: 1 },
      { p: "Ar", lead: "banjo", back: "bare", perc: "off", dyn: 0.75 }, { p: "Ar", lead: "fiddle", back: "light", perc: "build", dyn: 0.9 },
      { p: "B", lead: "fiddle", back: "full", harm: "mandolin", perc: "full", v: 1 }, { p: "B2", lead: "fiddle", back: "full", harm: "mandolin", perc: "full", v: 2 },
      { p: "A", lead: "fiddle", back: "full", perc: "full", v: 2, dyn: 1.05 }, { p: "A2", lead: "banjo", back: "full", perc: "full", v: 2, dyn: 1.05 },
    ],
  },
  {
    name: "Cripple Creek", src: "traditional Appalachian banjo tune (19th c.)", mood: "lively", key: "A", beats: 2, grid: 8, bpm: 120, feel: "reel", modern: true,
    parts: {
      A: { chords: "A | A | A | E A | A | A | A | E A",
        mel: "A5 - A5 A5 E5 - C#5 - | D5 - F#5 - E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - A4 A4 |"
          + "A5 - A5 A5 E5 - C#5 - | D5 - F#5 - E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - - ." },
      Ar: { chords: "A | D | F#m | E A | A | D | F#m | E A",
        mel: "A5 - A5 A5 E5 - C#5 - | D5 - F#5 - E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - A4 A4 |"
          + "A5 - A5 A5 E5 - C#5 - | D5 - F#5 - E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - - ." },
      B: { chords: "A | A | A | E A | A | A | A | E A",
        mel: "C#5 - C#5 C#5 B4 - A4 - | C#5 - C#5 C#5 E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - A4 B4 |"
          + "C#5 - C#5 C#5 B4 - A4 - | C#5 - C#5 C#5 E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - - ." },
      Br: { chords: "A | F#m | Dmaj7 | E A | A | F#m | Dmaj7 | E A",
        mel: "C#5 - C#5 C#5 B4 - A4 - | C#5 - C#5 C#5 E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - A4 B4 |"
          + "C#5 - C#5 C#5 B4 - A4 - | C#5 - C#5 C#5 E5 - A4 B4 | C#5 - C#5 C#5 B4 - A4 - | E4 - F#4 E4 A4 - - ." },
    },
    form: [
      { kick: "A", lead: "banjo", perc: "off" },
      { p: "A", lead: "banjo", back: "light", perc: "light" }, { p: "B", lead: "banjo", back: "band", perc: "build" },
      { p: "A", lead: "fiddle", back: "full", perc: "full" }, { p: "B", lead: "fiddle", back: "full", perc: "full", v: 1 },
      { p: "Ar", lead: "mandolin", back: "full", perc: "full" }, { p: "Br", lead: "mandolin", back: "full", perc: "full", v: 1 },
      { p: "A", lead: "harmonica", back: "band", perc: "light" }, { p: "B", lead: "harmonica", back: "band", perc: "light", v: 1 },
      { p: "Ar", lead: "banjo", back: "bare", perc: "off", dyn: 0.75 }, { p: "Br", lead: "banjo", back: "light", perc: "build", dyn: 0.9, v: 1 },
      { p: "A", lead: "fiddle", back: "full", harm: "mandolin", perc: "full", v: 2 }, { p: "B", lead: "fiddle", back: "full", harm: "mandolin", perc: "full", v: 2 },
      { p: "A", lead: "banjo", back: "full", perc: "full", v: 2, dyn: 1.05 }, { p: "B", lead: "banjo", back: "full", perc: "full", v: 2, dyn: 1.05 },
    ],
  },
  {
    name: "Old Joe Clark", src: "traditional Appalachian fiddle tune (19th c.)", mood: "lively", key: "A", mode: "mixo", beats: 2, grid: 8, bpm: 118, feel: "reel", modern: true,
    parts: {
      A: { chords: "A | A | A | E | A | A | A E | A",
        mel: "E5 - F#5 - G5 - F#5 - | E5 - D5 - C#5 - E5 E5 | E5 - F#5 - G5 - F#5 - | E5 - - - E5 - - - |"
          + "E5 - F#5 - G5 - F#5 - | E5 - D5 - C#5 - - - | A4 - A4 A4 B4 A4 G#4 - | A4 - - - A4 - - -" },
      Ar: { chords: "A | G | A | Em7 | A | G | D E | A",
        mel: "E5 - F#5 - G5 - F#5 - | E5 - D5 - C#5 - E5 E5 | E5 - F#5 - G5 - F#5 - | E5 - - - E5 - - - |"
          + "E5 - F#5 - G5 - F#5 - | E5 - D5 - C#5 - - - | A4 - A4 A4 B4 A4 G#4 - | A4 - - - A4 - - -" },
      B: { chords: "A | A | A | G | A | A | A G | A",
        mel: "A4 - - - A4 - - - | E5 - D5 - C#5 - - - | A4 - - - A4 - - - | B4 - - - B4 - - - |"
          + "A4 - - - A4 - - - | E5 - D5 - C#5 - - - | A4 - C#5 - B4 - G4 - | A4 - - - A4 - - -" },
      Br: { chords: "A | A | F#m | G | A | A | D G | A",
        mel: "A4 - - - A4 - - - | E5 - D5 - C#5 - - - | A4 - - - A4 - - - | B4 - - - B4 - - - |"
          + "A4 - - - A4 - - - | E5 - D5 - C#5 - - - | A4 - C#5 - B4 - G4 - | A4 - - - A4 - - -" },
    },
    form: [
      { kick: "A", lead: "fiddle", perc: "off" },
      { p: "A", lead: "fiddle", back: "light", perc: "light" }, { p: "A", lead: "fiddle", back: "band", perc: "build", v: 1 },
      { p: "B", lead: "fiddle", back: "full", perc: "full", v: 1 }, { p: "B", lead: "fiddle", back: "full", perc: "full", v: 2 },
      { p: "A", lead: "banjo", back: "band", perc: "full" }, { p: "B", lead: "banjo", back: "band", perc: "full", v: 1 },
      { p: "Ar", lead: "mandolin", back: "full", perc: "full", v: 1 }, { p: "Br", lead: "mandolin", back: "full", perc: "full", v: 1 },
      { p: "Ar", lead: "harmonica", back: "bare", perc: "off", dyn: 0.75 }, { p: "Br", lead: "harmonica", back: "light", perc: "build", dyn: 0.9, v: 1 },
      { p: "A", lead: "banjo", back: "full", perc: "full", v: 2 }, { p: "B", lead: "banjo", back: "full", perc: "full", v: 2 },
      { p: "A", lead: "fiddle", back: "full", harm: "mandolin", perc: "full", v: 2, dyn: 1.05 }, { p: "B", lead: "fiddle", back: "full", harm: "mandolin", perc: "full", v: 2, dyn: 1.05 },
    ],
  },
  {
    name: "Red River Valley", src: "traditional cowboy song (19th c.)", mood: "calm", key: "G", beats: 4, grid: 8, bpm: 84, feel: "ballad", modern: true,
    parts: {
      A: { chords: "G | G | G G7 | D7 | G | C | G D7 | G",
        mel: "B4 - B4 B4 B4 - A4 B4 | A4 - G4 - - - B4 B4 | B4 - G4 B4 D5 - C5 B4 | A4 - - - - - D5 C5 |"
          + "B4 - B4 A4 G4 - A4 B4 | D5 - C5 - - - E4 E4 | D4 - F#4 G4 A4 - B4 A4 | G4 - - - - - D4 G4" },
      Ar: { chords: "Em7 | Cmaj7 | G | Am7 D7 | Em7 | Am7 | Cmaj7 D7 | Gadd9",
        mel: "B4 - B4 B4 B4 - A4 B4 | A4 - G4 - - - B4 B4 | B4 - G4 B4 D5 - C5 B4 | A4 - - - - - D5 C5 |"
          + "B4 - B4 A4 G4 - A4 B4 | D5 - C5 - - - E4 E4 | D4 - F#4 G4 A4 - B4 A4 | G4 - - - - - D4 G4" },
    },
    form: [
      { intro: "Cmaj7 | Dsus4 D", back: "pads", perc: "off" },
      { p: "A", lead: "harmonica", back: "pads", perc: "off" }, { p: "A", lead: "fiddle", back: "full", perc: "light" },
      { p: "Ar", lead: "mandolin", back: "full", perc: "full" }, { p: "A", lead: "guitar", back: "pads", perc: "off", dyn: 0.8 },
      { p: "Ar", lead: "fiddle", back: "full", harm: "harmonica", perc: "build", v: 1 }, { p: "A", lead: "harmonica", back: "full", perc: "full", v: 1, dyn: 1.05 },
      { p: "Ar", lead: "fiddle", back: "pads", perc: "off", dyn: 0.8 },
    ],
  },
  {
    name: "Streets of Laredo", src: "traditional cowboy ballad (19th c.)", mood: "calm", key: "D", beats: 3, grid: 6, bpm: 100, feel: "waltz", modern: true,
    parts: {
      V: { chords: "D | G | D | A7 | Bm7 | A | D | A7 | D | G | D | A | Bm7 | Em7 | A7 | D",
        mel: "A4 - - G4 F#4 - | G4 - A4 - G4 - | F#4 - - E4 D4 - | C#4 - A3 - - A3 | D4 - - - D4 - | E4 - F#4 - G4 - | F#4 - E4 - D4 - | E4 - - - A4 - |"
          + "A4 - - G4 F#4 - | G4 - A4 - G4 - | F#4 - - E4 D4 - | C#4 - A3 - - A3 | D4 - - D4 D4 - | E4 - F#4 - G4 - | F#4 - C#4 - C#4 - | D4 - - - A4 -" },
      C: { chords: "D | D | G | G | D | Bm | D | A7 | D | D | G | G | D | Bm | A7 | D",
        mel: "D4 - - D4 D4 - | F#4 - A4 - - - | G4 - - G4 G4 - | B4 - D5 - - - | A4 - - A4 A4 - | B4 - A4 - F#4 - | D4 D4 E4 - F#4 - | E4 - - - A4 A4 |"
          + "D4 - - D4 D4 - | F#4 - A4 - - - | G4 - - G4 G4 - | B4 - D5 - - - | A4 - - A4 A4 - | B4 - A4 - F#4 F#4 | E4 - F#4 - E4 - | D4 - - - A4 -" },
      Cr: { chords: "Dadd9 | F#m7 | Gmaj7 | Em7 | D | Bm7 | Gmaj7 | A7 | Bm7 | F#m7 | Gmaj7 | Em7 | D | Bm7 | A7 | D",
        mel: "D4 - - D4 D4 - | F#4 - A4 - - - | G4 - - G4 G4 - | B4 - D5 - - - | A4 - - A4 A4 - | B4 - A4 - F#4 - | D4 D4 E4 - F#4 - | E4 - - - A4 A4 |"
          + "D4 - - D4 D4 - | F#4 - A4 - - - | G4 - - G4 G4 - | B4 - D5 - - - | A4 - - A4 A4 - | B4 - A4 - F#4 F#4 | E4 - F#4 - E4 - | D4 - - - A4 -" },
    },
    form: [
      { intro: "Gmaj7 | A7", back: "pads", perc: "off" },
      { p: "V", lead: "harmonica", back: "pads", perc: "off" }, { p: "C", lead: "fiddle", back: "full", perc: "light" },
      { p: "V", lead: "mandolin", back: "full", perc: "light" }, { p: "Cr", lead: "accordion", back: "light", perc: "build" },
      { p: "V", lead: "guitar", back: "pads", perc: "off", dyn: 0.8 }, { p: "Cr", lead: "fiddle", back: "full", harm: "harmonica", perc: "full", v: 1, dyn: 1.05 },
    ],
  },
  {
    name: "Clementine", src: "traditional gold-rush song (1880s)", mood: "calm", key: "G", beats: 3, grid: 6, bpm: 112, feel: "waltz", modern: true,
    parts: {
      A: { chords: "G | G | G | D | D7 | G | D | G",
        mel: "G4 - - D4 B4 B4 | B4 - - G4 G4 B4 | D5 - - D5 C5 B4 | A4 - - - A4 B4 | C5 - - C5 B4 A4 | B4 - - G4 G4 B4 | A4 - - D4 F#4 A4 | G4 - - - G4 G4" },
      Ar: { chords: "G | Em7 | Cmaj7 | D | Am7 | Em7 | Am7 D | Gadd9",
        mel: "G4 - - D4 B4 B4 | B4 - - G4 G4 B4 | D5 - - D5 C5 B4 | A4 - - - A4 B4 | C5 - - C5 B4 A4 | B4 - - G4 G4 B4 | A4 - - D4 F#4 A4 | G4 - - - G4 G4" },
    },
    form: [
      { intro: "G | Cmaj7 | G | D", back: "pads", perc: "off" },
      { p: "A", lead: "harmonica", back: "light", perc: "off" }, { p: "A", lead: "fiddle", back: "band", perc: "light" },
      { p: "Ar", lead: "mandolin", back: "full", perc: "light" }, { p: "Ar", lead: "accordion", back: "full", perc: "build" },
      { p: "A", lead: "banjo", back: "band", perc: "full" }, { p: "A", lead: "fiddle", back: "full", harm: "harmonica", perc: "full", v: 1 },
      { p: "Ar", lead: "guitar", back: "pads", perc: "off", dyn: 0.8 }, { p: "Ar", lead: "harmonica", back: "full", perc: "build", v: 1 },
      { p: "A", lead: "fiddle", back: "full", harm: "mandolin", perc: "full", v: 1, dyn: 1.05 },
    ],
  },
];
