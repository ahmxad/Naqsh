import type { categories, media, notes, posts, relations, relationTypes, sources } from './schema';

export type Post = typeof posts.$inferSelect;
export type NewPost = typeof posts.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Source = typeof sources.$inferSelect;
export type NewSource = typeof sources.$inferInsert;
export type Note = typeof notes.$inferSelect;
export type NewNote = typeof notes.$inferInsert;
export type RelationType = typeof relationTypes.$inferSelect;
export type NewRelationType = typeof relationTypes.$inferInsert;
export type Relation = typeof relations.$inferSelect;
export type Media = typeof media.$inferSelect;
