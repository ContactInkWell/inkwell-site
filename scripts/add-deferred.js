const fs = require("fs");
const c = fs.readFileSync("js/app.js", "utf8");
const marker = '    { src: "js/data-catalog-OL-54.js", key: "CATALOG_BOOKS_OL_54" }\n  ];';
const entries = [];
for (let n = 5; n <= 33; n++) entries.push('    { src: "js/data-more-books-' + n + '.js", key: "MORE_REAL_STORIES_' + n + '" }');
const insertion = entries.join(",\n") + ",\n";
const newc = c.replace(marker, '    { src: "js/data-catalog-OL-54.js", key: "CATALOG_BOOKS_OL_54" },\n' + insertion + "  ];");
if (newc === c) { console.log("marker not found"); process.exit(1); }
fs.writeFileSync("js/app.js", newc);
console.log("done");