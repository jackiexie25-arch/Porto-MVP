-- Two asks from a trial parent (2 December 2026). See DECISIONS.md, "Parent feedback, December 2026".
--
-- 1. A third way to describe the child: some families want neither "is autistic" nor "has autism",
--    only the child's name. Porto never prints the label on the card, so this only records their choice.
-- 2. An "Everyday needs" card section, for the small things a child always has or needs
--    (a water bottle by the bed, something to hold). One answer, kept in `body` like calms and avoid,
--    so card_details_ok() already allows it: its `else` branch permits no detail keys.

alter type public.language_style add value 'name_only';

alter type public.card_section_kind add value 'everyday' before 'avoid';
