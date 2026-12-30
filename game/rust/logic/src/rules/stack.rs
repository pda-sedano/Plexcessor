//! Stage 0, linear monsters: stacked heads, ogre eyes, worm segments. Every hit removes one.
use super::{Change, Rule};
use crate::big::big;
use crate::{Big, Result};

/// n is how many are left. Dead at 0.
#[derive(Clone, Debug, PartialEq)]
pub struct Stack { pub n: Big }

impl Stack {
    pub fn new(n: Big) -> Result<Self> {
        if n < big(1) { return Err("A linear monster needs at least one segment.".into()); }
        Ok(Stack { n })
    }
}
impl Rule for Stack {
    fn hit(&self, _: &Big, _: Option<&Big>) -> Result<(Option<Self>, Change)> {
        let left: Big = &self.n - 1;
        Ok(((left > big(0)).then(|| Stack { n: left.clone() }), Change::Drop { left }))
    }
    fn life(&self, _: &Big) -> Option<Big> { Some(self.n.clone()) }
    fn skip(&self, _: &Big, hits: &Big) -> (Option<Self>, Big) {
        if *hits < self.n { (Some(Stack { n: &self.n - hits }), hits.clone()) } else { (None, self.n.clone()) }
    }
}
