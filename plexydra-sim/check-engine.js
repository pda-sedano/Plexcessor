// Reads trees as JSON, prints steps and comparisons as JSON. Used by compare_with_python.py and compare_coloured.py.
const P = require('./engine.js'), fs = require('fs'), inp = JSON.parse(fs.readFileSync(0));
const s = t => { if (t === null) return null; const x = P.write(t).text; return inp.plain || inp.games ? x : x.replace(/ /g, '').replace(/0/g, '()'); };
if (inp.games) console.log(JSON.stringify(inp.games.map(([t, c, k]) => { let x = P.parse(t); return Array.from({ length: k }, () => s(x = P.step(x, c++))); })));
else { const T = inp.trees.map(P.parse); console.log(JSON.stringify({ steps: T.map(t => inp.ns.map(n => s(P.step(t, n)))), cmp: T.map(a => T.map(b => P.cmp(a, b))) })); }
