// node check-engine.js : prints steps and comparisons as JSON for compare_with_python.py, then timings.
const P = require('./engine.js'), fs = require('fs');
const inp = JSON.parse(fs.readFileSync(0)), T = inp.trees.map(P.parse), s = t => t === null ? null : P.write(t).text.replace(/ /g, '').replace(/0/g, '()');
console.log(JSON.stringify({ steps: T.map(t => inp.ns.map(n => s(P.step(t, n)))), cmp: T.map(a => T.map(b => P.cmp(a, b))) }));
