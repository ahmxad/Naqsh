-- Built-in connection kinds (production data). More kinds are added as rows, without a migration.
-- (from → to) reads "to is from's <label>": predecessor A → B means B preceded A, so A shows on B as a consequence.
INSERT INTO relation_types (key, label, inverse_label, symmetric) VALUES
  ('related-event', 'Related event', 'Related event', 1),
  ('predecessor', 'Predecessor', 'Consequence', 0),
  ('related-person', 'Related person', 'Related person', 1),
  ('related-civilization', 'Related civilization', 'Related civilization', 1),
  ('contrasting-account', 'Contrasting account', 'Contrasting account', 1);
