// Stage 0, linear monsters: stacked heads, ogre eyes, worm segments. Every hit removes one.
// State: { n } = how many are left. Dead at 0.
export const stack = {
  kind: 'stack',
  create({ n }) {
    n = BigInt(n);
    if (n < 1n) throw Error('A linear monster needs at least one segment.');
    return { n };
  },
  hit({ n }) {
    return { state: n > 1n ? { n: n - 1n } : null, change: { type: 'drop', left: n - 1n } };
  },
  life: ({ n }) => n,
  skip({ n }, _round, hits) {
    return hits < n ? { state: { n: n - hits }, used: hits } : { state: null, used: n };
  },
};
