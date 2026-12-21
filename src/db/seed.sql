-- Development seed data (NOT production content). Loaded by `npm run db:seed:local` and by integration tests.
-- Statements are separated by Drizzle's breakpoint marker so tooling can batch them.
INSERT INTO categories (id, parent_id, slug, name, description, sort_order) VALUES
  (1, NULL, 'history', 'History', 'Events, people and societies of the past.', 0),
  (2, 1, 'islamic-world', 'Islamic World', NULL, 1),
  (3, 2, 'abbasid-caliphate', 'Abbasid Caliphate', 'The dynasty that ruled from Baghdad, 750–1258.', 0),
  (4, 3, 'house-of-wisdom', 'House of Wisdom', NULL, 0),
  (5, 4, 'translation-movement', 'Translation Movement', NULL, 0),
  (6, 1, 'ancient-mediterranean', 'Ancient Mediterranean', NULL, 0),
  (7, NULL, 'geography', 'Geography', 'Places, routes and the movement of people and ideas.', 1),
  (8, 7, 'silk-roads', 'Silk Roads', NULL, 0);
--> statement-breakpoint
INSERT INTO sources (id, kind, title, authors, publisher, published, year, url, accessed_at) VALUES
  (1, 'primary', 'Kitāb al-Fihrist', 'Ibn al-Nadīm', NULL, 'c. 987 CE', 987, NULL, NULL),
  (2, 'secondary', 'Greek Thought, Arabic Culture: The Graeco-Arabic Translation Movement in Baghdad and Early ʿAbbāsid Society', 'Gutas, Dimitri', 'Routledge', '1998', 1998, NULL, NULL),
  (3, 'primary', 'Jāmiʿ al-tawārīkh', 'Rashīd al-Dīn', NULL, 'early 14th century CE', 1307, NULL, NULL),
  (4, 'secondary', 'The Court of the Caliphs', 'Kennedy, Hugh', 'Weidenfeld & Nicolson', '2004', 2004, 'https://archive.org/details/courtofcaliphsri0000kenn', '2026-12-01'),
  (5, 'primary', 'al-Muqaddimah', 'Ibn Khaldūn', NULL, '1377 CE', 1377, NULL, NULL),
  (6, 'secondary', 'Paper Before Print: The History and Impact of Paper in the Islamic World', 'Bloom, Jonathan M.', 'Yale University Press', '2001', 2001, NULL, NULL);
--> statement-breakpoint
-- The image file is committed in the repo (ADR-003); it is a generated placeholder, not historical material.
INSERT INTO media (id, path, alt) VALUES
  (1, 'src/assets/media/seed/star-lattice.jpg', 'A lattice of interlaced eight-pointed stars in gold and cream on deep blue (placeholder cover)');
--> statement-breakpoint
INSERT INTO posts (id, slug, title, subtitle, excerpt, body, status, published_at) VALUES (1, 'house-of-wisdom-in-abbasid-baghdad', 'The House of Wisdom in Abbasid Baghdad', 'Libraries, patrons and translators', 'How caliphal patronage drew scholars and manuscripts to Baghdad.', 'Under the early Abbasids, Baghdad became a centre for translating Greek, Syriac and Persian works into Arabic.[^fihrist]

Historians now read the movement as driven by local social and political needs rather than by a single institution.[^gutas]

The Fihrist lists many of the translators by name.[^fihrist]', 'published', 1793610000000);
--> statement-breakpoint
INSERT INTO posts (id, slug, title, subtitle, excerpt, body, status, published_at) VALUES (2, 'mongol-siege-of-baghdad-1258', 'The Mongol Siege of Baghdad, 1258', NULL, 'The fall of the Abbasid capital to Hülegü’s army.', '## The siege

> [!fact]
> In February 1258 the army of Hülegü took Baghdad and ended the Abbasid caliphate there.[^rashid]

> [!interpretation]
> The scale of the killing reported by the chroniclers is probably exaggerated; modern accounts weigh their figures with caution.[^kennedy]

https://www.youtube.com/watch?v=aqzpX1fN0kM', 'published', 1795165200000);
--> statement-breakpoint
INSERT INTO posts (id, slug, title, subtitle, excerpt, body, lang, status, published_at) VALUES (3, 'ابن-خلدون-والمقدمة', 'ابن خلدون والمقدمة', NULL, 'مدخل إلى فكر ابن خلدون في العمران.', 'كتب ابن خلدون المقدمة سنة ١٣٧٧م.[^muqaddimah]', 'ar', 'published', 1796115600000);
--> statement-breakpoint
INSERT INTO posts (id, slug, title, subtitle, excerpt, body, status, published_at) VALUES (4, 'canary-draft-do-not-publish', 'CANARY-DRAFT: must never appear publicly', NULL, 'CANARY-DRAFT excerpt', 'CANARY-DRAFT body.[^canary]', 'draft', NULL);
--> statement-breakpoint
-- Post 5 exercises every per-post presentation override and a banner cover.
INSERT INTO posts (id, slug, title, subtitle, excerpt, body, status, published_at, cover_media_id, cover_style, layout, accent, theme) VALUES (5, 'samarkand-on-the-silk-roads', 'Samarkand on the Silk Roads', NULL, 'How a Sogdian trading city became known for paper.', 'Samarkand sat where caravan routes from China, India and Iran met.

> [!interpretation]
> The story that Chinese prisoners taken at Talas in 751 brought paper-making to Samarkand is probably a later legend; the craft more likely spread with ordinary trade.[^bloom]', 'published', 1792000000000, 1, 'banner', 'centered', 'madder', 'dark');
--> statement-breakpoint
INSERT INTO post_categories (post_id, category_id) VALUES
  (1, 5), (1, 4), (2, 3), (3, 2), (4, 5), (5, 8);
--> statement-breakpoint
INSERT INTO notes (id, post_id, key, source_id, locator, quote, text) VALUES
  (1, 1, 'fihrist', 1, 'ch. 7', NULL, NULL),
  (2, 1, 'gutas', 2, 'pp. 1–8', NULL, 'Gutas argues against treating the House of Wisdom as a translation academy.'),
  (3, 2, 'rashid', 3, NULL, NULL, NULL),
  (4, 2, 'kennedy', 4, NULL, NULL, NULL),
  (5, 3, 'muqaddimah', 5, NULL, NULL, NULL),
  (6, 4, 'canary', NULL, NULL, NULL, 'CANARY-DRAFT note'),
  (7, 5, 'bloom', 6, 'ch. 2', NULL, NULL);
--> statement-breakpoint
-- Connections. Symmetric pairs are stored with from < to. The canary draft (post 4) is linked both ways and must never show up publicly.
INSERT INTO relations (from_post_id, to_post_id, type_id, note) VALUES
  (2, 1, (SELECT id FROM relation_types WHERE key = 'predecessor'), 'The library the siege destroyed.'),
  (1, 3, (SELECT id FROM relation_types WHERE key = 'related-civilization'), NULL),
  (1, 4, (SELECT id FROM relation_types WHERE key = 'related-event'), 'CANARY-DRAFT connection note'),
  (4, 2, (SELECT id FROM relation_types WHERE key = 'predecessor'), 'CANARY-DRAFT connection note');
--> statement-breakpoint
-- Stable timestamps, so builds (and screenshot baselines) don't change with the day the seed was loaded.
UPDATE posts SET created_at = coalesce(published_at, 1793000000000), updated_at = coalesce(published_at, 1793000000000);
