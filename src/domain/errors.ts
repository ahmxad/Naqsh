export type DomainErrorCode =
  | 'invalid_slug'
  | 'duplicate_slug'
  | 'missing_publication_date'
  | 'invalid_note_key'
  | 'duplicate_note_key'
  | 'empty_note'
  | 'category_cycle'
  | 'category_in_use'
  | 'duplicate_category_slug'
  | 'source_in_use'
  | 'self_relation'
  | 'duplicate_relation'
  | 'invalid_relation_type'
  | 'upload_failed'
  | 'unsupported_image'
  | 'duplicate_media'
  | 'missing_alt'
  | 'rebuild_unavailable'
  | 'not_configured'
  | 'verification_failed'
  | 'login_failed'
  | 'rate_limited'
  | 'not_found';

/** An expected, user-correctable failure (the admin UI shows `message`). */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
