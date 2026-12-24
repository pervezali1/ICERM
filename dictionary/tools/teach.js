// For teach.py: every run of one to six sentences of the paragraphs in paragraphs.txt, the English as the model gets it from
// the page, and names hidden in the Sindhi too. Prints [paragraph, first sentence, how many, English, Sindhi], ...
const fs = require("fs"), path = require("path"), Text = require("../translate-text.js");
const read = f => fs.readFileSync(path.join(__dirname, f), "utf8"), lists = Text.ready(JSON.parse(read("../data/translate.json")));
const [whole, alone] = read("paragraphs.txt").replace(/^#.*\n/gm, "").split("== sentences\n").map(t => t.trim());
const all = [...whole.split(/\n\s*\n/).map(p => p.split("\n")), ...alone.split("\n").filter(l => l.trim()).map(l => [l])], out = [];
all.forEach((lines, p) => {
  const x = lines.map(l => l.split(" | "));
  if (x.some(l => l.length !== 2)) throw new Error(lines.join("\n"));
  for (let i = 0; i < x.length; i++) for (let n = 1; n <= 6 && i + n <= x.length; n++) {
    const [english, sindhi] = [0, 1].map(k => x.slice(i, i + n).map(l => l[k]).join(" "));
    if (n > 1 && english.split(" ").length > 80) break;
    const { text, kept } = Text.hide(english, lists);
    let t = sindhi;
    kept.forEach(([name, before], j) => {
      const is = [before, name].find(w => t.includes(w));
      if (!is) throw new Error(name + " is not in: " + sindhi);
      t = t.replace(is, `<ID${j + 1}>`);
    });
    out.push([p, i, n, Text.plain(text), t]);
  }
});
process.stdout.write(JSON.stringify(out));
