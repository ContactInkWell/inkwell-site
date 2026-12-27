/* Inkwell — original demo stories. All titles, authors and text are original fiction written for this demo. */

window.GENRES = [
  "Fantasy",
  "Romance",
  "Science Fiction",
  "Mystery",
  "Thriller",
  "Horror",
  "Adventure",
  "Teen Fiction",
  "Drama",
  "Humor",
  "Non-fiction",
  "Historical Fiction",
  "Contemporary",
  "Dark Romance",
  "Fantasy Romance",
  "Psychological Thriller",
  "Contemporary Romance",
  "Education",
  "Gaming",
  "Stocks & Money",
  "Daily Life",
  "Classics",
  "Poetry",
  "Philosophy",
  "Biography",
  "History"
];

window.GENRE_COUNTS = {
    "Fantasy": 6152,
    "Romance": 6374,
    "Science Fiction": 14061,
    "Mystery": 8479,
    "Thriller": 2990,
    "Horror": 4204,
    "Adventure": 11899,
    "Teen Fiction": 1890,
    "Drama": 72134,
    "Humor": 7739,
    "Non-fiction": 75570,
    "Historical Fiction": 2641,
    "Contemporary": 0,
    "Dark Romance": 2589,
    "Fantasy Romance": 0,
    "Psychological Thriller": 1809,
    "Contemporary Romance": 0,
    "Education": 5321,
    "Gaming": 4508,
    "Stocks & Money": 3572,
    "Daily Life": 3045,
    "Poetry": 148,
    "Classics": 32,
    "Philosophy": 4,
    "Biography": 11,
    "History": 2
};;

window.MOTIFS = {
  contour:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.3" opacity=".6"><path d="M-10 78 C 40 38, 90 118, 140 78 S 220 38, 230 88"/><path d="M-10 106 C 40 66, 90 146, 140 106 S 220 66, 230 116"/><path d="M-10 134 C 40 94, 90 174, 140 134 S 220 94, 230 144"/><circle cx="150" cy="228" r="36"/><circle cx="150" cy="228" r="23"/><circle cx="150" cy="228" r="4" fill="currentColor"/></g></svg>',
  steam:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.4" opacity=".6"><path d="M70 220 C 52 190, 92 170, 72 138 S 78 86, 70 66"/><path d="M104 222 C 86 190, 126 168, 106 134 S 114 84, 104 58"/><path d="M138 220 C 120 190, 160 170, 140 138 S 148 86, 138 66"/><path d="M42 226 H166"/><circle cx="104" cy="252" r="22" opacity=".7"/></g></svg>',
  stars:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="currentColor"><circle cx="34" cy="52" r="2.2"/><circle cx="82" cy="34" r="1.5"/><circle cx="140" cy="70" r="2.6"/><circle cx="168" cy="40" r="1.4"/><circle cx="58" cy="112" r="1.6"/><circle cx="112" cy="128" r="1.3"/><circle cx="160" cy="150" r="2.1"/><circle cx="40" cy="176" r="1.5"/><circle cx="92" cy="206" r="2"/><circle cx="148" cy="228" r="1.6"/><circle cx="62" cy="252" r="1.3"/><circle cx="120" cy="268" r="2.2"/><path d="M122 150 a46 46 0 1 0 30 78 a38 38 0 1 1 -30 -78z" opacity=".85"/></g></svg>',
  arches:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.6" opacity=".6"><path d="M20 300 V190 a80 80 0 0 1 160 0 V300"/><path d="M42 300 V192 a58 58 0 0 1 116 0 V300"/><path d="M64 300 V194 a36 36 0 0 1 72 0 V300"/><path d="M86 300 V196 a14 14 0 0 1 28 0 V300"/><circle cx="100" cy="106" r="10"/></g></svg>',
  static:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="currentColor" opacity=".55"><circle cx="28" cy="40" r="2"/><circle cx="54" cy="40" r="2"/><circle cx="80" cy="40" r="2"/><circle cx="106" cy="40" r="2"/><circle cx="132" cy="40" r="2"/><circle cx="158" cy="40" r="2"/><circle cx="184" cy="40" r="2"/><circle cx="28" cy="66" r="2"/><circle cx="54" cy="66" r="2"/><circle cx="80" cy="66" r="2"/><circle cx="106" cy="66" r="2"/><circle cx="132" cy="66" r="2"/><circle cx="158" cy="66" r="2"/><circle cx="184" cy="66" r="2"/><circle cx="28" cy="92" r="2"/><circle cx="54" cy="92" r="2"/><circle cx="80" cy="92" r="2"/><circle cx="106" cy="92" r="2"/><circle cx="132" cy="92" r="2"/><circle cx="158" cy="92" r="2"/><circle cx="184" cy="92" r="2"/><circle cx="28" cy="118" r="2"/><circle cx="54" cy="118" r="2"/><circle cx="80" cy="118" r="2"/><circle cx="106" cy="118" r="2"/><circle cx="132" cy="118" r="2"/><circle cx="158" cy="118" r="2"/><circle cx="184" cy="118" r="2"/><circle cx="28" cy="144" r="2"/><circle cx="54" cy="144" r="2"/><circle cx="80" cy="144" r="2"/><circle cx="106" cy="144" r="2"/><circle cx="132" cy="144" r="2"/><circle cx="158" cy="144" r="2"/><circle cx="184" cy="144" r="2"/><circle cx="28" cy="170" r="2"/><circle cx="54" cy="170" r="2"/><circle cx="80" cy="170" r="2"/><circle cx="106" cy="170" r="2"/><circle cx="132" cy="170" r="2"/><circle cx="158" cy="170" r="2"/><circle cx="184" cy="170" r="2"/><path d="M132 118 h26 v52 h-26z" fill="none" stroke="currentColor" stroke-width="2"/></g></svg>',
  curtain:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.5" opacity=".6"><path d="M10 -10 C 40 70, 10 150, 44 220 S 30 290, 20 310"/><path d="M52 -10 C 82 70, 52 150, 86 220 S 72 290, 62 310"/><path d="M190 -10 C 160 70, 190 150, 156 220 S 170 290, 180 310"/><path d="M148 -10 C 118 70, 148 150, 114 220 S 128 290, 138 310"/><path d="M6 26 H194"/><circle cx="100" cy="128" r="20"/><path d="M100 148 V226"/></g></svg>',
  sun:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.5" opacity=".65"><circle cx="100" cy="150" r="40"/><path d="M100 86 V66 M100 234 V214 M36 150 H56 M144 150 H164 M55 105 L70 120 M145 105 L130 120 M55 195 L70 180 M145 195 L130 180"/><path d="M-10 262 C 40 232, 70 232, 100 262 S 160 292, 210 262"/><path d="M-10 282 C 40 252, 70 252, 100 282 S 160 312, 210 282"/></g></svg>',
  hill:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.5" opacity=".65"><circle cx="146" cy="86" r="26"/><path d="M-10 250 C 40 170, 90 170, 130 220 S 190 240, 210 200"/><path d="M-10 272 C 50 210, 100 210, 140 250 S 190 270, 210 240"/><path d="M-10 294 C 50 250, 110 250, 150 280 S 195 292, 210 276"/><path d="M46 210 l14 -34 l14 34 M60 176 V140 M60 140 l22 8 l-22 10"/></g></svg>',
  lines:
    '<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.4" opacity=".55"><path d="M26 48 H174 M26 76 H174 M26 104 H140 M26 132 H174 M26 160 H160 M26 188 H174 M26 216 H120 M26 244 H174 M26 272 H150"/><path d="M56 20 V290" stroke-width="1" opacity=".5"/></g></svg>'
};

window.STORIES = []

/* Cover palettes used for stories that readers publish from the Write page. */
window.WRITE_PALETTES = [
  ["#0b2a33", "#1a6570", "#f4c95d", "#f6f1e4"],
  ["#3b1f2b", "#a2455a", "#ffd6a5", "#fff6ec"],
  ["#0b1026", "#2b3a8c", "#8fd3ff", "#eef2ff"],
  ["#2d2a1f", "#6b5a2e", "#e8c468", "#f7f1de"],
  ["#160f1f", "#4a1d5c", "#b6ff5c", "#f3e9ff"],
  ["#173f3a", "#4f8f73", "#ffe08a", "#f3fbef"],
  ["#3a0d1c", "#8f1f3a", "#f0b35e", "#fff0e0"],
  ["#1c1c24", "#4b4b6b", "#ffb86b", "#f4f1ea"]
];
