// @ts-check
/**
 * Shapes everything BookVerse holds about a reader into one readable file.
 * Pure functions, so the format can be tested without a database.
 */

export const EXPORT_FORMAT = 'bookverse-export-v1';

export { chunk } from './db.js';

const bookRef = (books, id) => {
  const b = books.get(id);
  return b ? { id, title: b.title, author: b.author, isbn: b.isbn } : { id };
};

/**
 * @param {object} rows - what the database returned for this reader
 * @param {Record<string, any> | null} [rows.profile]
 * @param {Record<string, any>[]} [rows.library]      user_books rows
 * @param {Record<string, any>[]} [rows.journal]      journal_entries rows
 * @param {Record<string, any>[]} [rows.sessions]     reading_sessions rows
 * @param {Record<string, any>[]} [rows.shelves]      shelves rows, each with `shelf_books: [{ book_id, added_at }]`
 * @param {Record<string, any>[]} [rows.connections]  manual book_connections rows
 * @param {Record<string, any>[]} [rows.goals]        goals rows
 * @param {Record<string, any>[]} [rows.bookTags]     book_tags rows ({ book_id, tag })
 * @param {Map<string, Record<string, any>>} books  book_cache rows by id
 * @param {Date} [now]
 */
export function buildExport(rows, books, now = new Date()) {
  const { profile, library = [], journal = [], sessions = [], shelves = [], connections = [], goals = [], bookTags = [] } = rows;
  const tagsByBook = new Map();
  for (const row of bookTags) {
    if (!tagsByBook.has(row.book_id)) tagsByBook.set(row.book_id, []);
    tagsByBook.get(row.book_id).push(row.tag);
  }

  return {
    format: EXPORT_FORMAT,
    exported_at: now.toISOString(),
    note: 'Everything BookVerse holds about you. Books are listed by title and author so this file reads on its own.',
    profile: profile
      ? { name: profile.name, bio: profile.bio, avatar_url: profile.avatar_url, member_since: profile.created_at }
      : null,
    library: library.map((ub) => ({
      book: bookRef(books, ub.book_id),
      status: ub.status,
      rating: ub.rating,
      progress_pages: ub.progress,
      started_at: ub.started_at,
      finished_at: ub.finished_at,
      added_at: ub.created_at,
      tags: tagsByBook.get(ub.book_id) || [],
    })),
    inscriptions: journal.map((e) => ({
      book: bookRef(books, e.book_id),
      content: e.content,
      quote: e.quote,
      page_number: e.page_number,
      tags: e.tags || [],
      written_at: e.created_at,
    })),
    reading_sessions: sessions.map((s) => ({
      book: bookRef(books, s.book_id),
      date: s.session_date,
      pages_read: s.pages_read,
      minutes: s.duration_minutes,
    })),
    shelves: shelves.map((shelf) => ({
      name: shelf.name,
      description: shelf.description,
      books: (shelf.shelf_books || []).map((sb) => ({ ...bookRef(books, sb.book_id), added_at: sb.added_at })),
    })),
    threads: connections.map((c) => ({
      from: bookRef(books, c.from_book_id),
      to: bookRef(books, c.to_book_id),
      label: c.label,
    })),
    goals: goals.map((g) => ({ type: g.type, target: g.target, year: g.year, deadline: g.deadline })),
  };
}

/** The file name a browser should save the export under. */
export function exportFileName(now = new Date()) {
  return `bookverse-export-${now.toISOString().slice(0, 10)}.json`;
}
