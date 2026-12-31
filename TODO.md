Scorecard
Do we need turn?
Do we need rendering information?
Proper context menu - use tsx
- [x] Ports on cell edges
- [x] Links follow cell edges
--kite9-type vs k9-type
Diagram Element Factory should go?  -- All elements involved in connections should be in the HTML, otherwise a) they won't have IDs and b) they'll be too hard to change.  Actually, same reason.  
fanning
Type Guards stuff.
Callbacks for setting route / building the diagram.
Code smell in apply-layout (moved to @kite9/preview; still tags kite9-container).
compaction png is in a file called boot. 
Remove mentions of ADL.
Link Labels
Grid display should be a decorator
treatAsLeaf?
Figure out how to deal with ports/directed/undecided - they need to have a fixed order if nothing else.  THis means we can't mix pixel and percentage values.
    public horizontalMergesFirst: boolean,
Simplify GroupAxis (or remove it)
Remove container push logic on layers (not used)