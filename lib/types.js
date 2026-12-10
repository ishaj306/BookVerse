// @ts-check
/**
 * The shapes the API returns, written once. Nothing runs here: it exists so
 * the editor (and `npm run typecheck`) can check code that uses them. Import a
 * type where you need it:
 *
 *   /** @param {import('@/lib/types').Folio} folio *\/
 */

/** @typedef {'want' | 'reading' | 'read' | 'paused' | 'dnf'} Status */

/**
 * A book as a list or a shelf needs it.
 * @typedef {object} BookSummary
 * @property {string} id
 * @property {string} title
 * @property {string | null} author
 * @property {string | null} cover_url
 * @property {number | null} pages
 * @property {string[]} genres
 * @property {string | null} [publication_date]
 */

/**
 * A book with everything, for its own page.
 * @typedef {BookSummary & { description: string | null, isbn: string | null, source_id: string }} Book
 */

/**
 * One book on the reader's shelves.
 * @typedef {object} LibraryEntry
 * @property {string} id
 * @property {string} book_id
 * @property {Status} status
 * @property {number | null} rating
 * @property {number} progress
 * @property {string | null} started_at
 * @property {string | null} finished_at
 * @property {string} created_at
 * @property {string} updated_at
 * @property {BookSummary | null} [book]
 */

/**
 * @typedef {object} Inscription
 * @property {string} id
 * @property {string} book_id
 * @property {string | null} content
 * @property {string | null} quote
 * @property {number | null} page_number
 * @property {string[]} tags
 * @property {string} created_at
 */

/**
 * @typedef {object} ReadingSession
 * @property {string} id
 * @property {string} book_id
 * @property {number | null} pages_read
 * @property {number | null} duration_minutes
 * @property {string} session_date
 */

/**
 * A shelf as the library lists it.
 * @typedef {object} Shelf
 * @property {string} id
 * @property {string} name
 * @property {string | null} [description]
 * @property {string[]} book_ids
 * @property {number} book_count
 */

/**
 * A shelf as one book's page lists it.
 * @typedef {{ id: string, name: string, has_book: boolean }} FolioShelf
 */

/**
 * A thread from one book to another.
 * @typedef {{ id: string, title: string, type: 'manual' | 'shared_tag' | 'shared_genre', label: string | null }} Thread
 */

/**
 * A tag on a book, and where it came from: a quick tag put on the book ("book"),
 * a tag on one of its inscriptions only ("inscription"), or both.
 * @typedef {{ tag: string, source: 'book' | 'inscription' | 'both' }} FolioTag
 */

/**
 * Everything one book's page needs (GET /api/folio/[id]).
 * @typedef {object} Folio
 * @property {Book} book
 * @property {LibraryEntry | null} entry
 * @property {Inscription[]} inscriptions
 * @property {ReadingSession[]} sessions
 * @property {FolioShelf[]} shelves
 * @property {Thread[]} threads
 * @property {FolioTag[]} tags
 */

/**
 * One page of the library (GET /api/library). `total` counts everything that
 * matches the filters, `counts` (when asked for) each status under the same shelf and search.
 * @typedef {{ data: LibraryEntry[], total: number, offset: number, counts?: Record<string, number> }} LibraryPage
 */

/**
 * One result of a book search (GET /api/books/search). A book that came in several
 * editions is one result: this is the copy shown, `edition_count` says how many
 * there are and `editions` holds the facts that tell the others apart.
 * @typedef {object} SearchBook
 * @property {string} id
 * @property {string} title
 * @property {string | null} author
 * @property {string | null} cover_url
 * @property {number | null} pages
 * @property {string[]} genres
 * @property {string | null} publication_date
 * @property {string | null} [publisher]
 * @property {string | null} [language]
 * @property {number} edition_count
 * @property {{ id: string, publisher: string | null, publication_date: string | null, pages: number | null, language: string | null, cover_url: string | null }[]} editions
 * @property {Status | null} user_status the reader's own status for it, if any edition is on their shelves
 * @property {string | null} owned_id the copy the reader has, when it is not the one shown
 */

/**
 * One batch of search results. `next` is what to ask for after this batch, or null.
 * @typedef {{ books: SearchBook[], next: number | null, source: string, degraded: boolean, totalItems: number }} SearchPage
 */

/**
 * One book being read, as the home page lists it.
 * @typedef {{ id: string, book_id: string, progress: number, started_at: string | null, book: BookSummary }} ReadingBook
 */

/**
 * The home page's analytics (GET /api/home -> analytics), the parts the page changes.
 * @typedef {object} HomeAnalytics
 * @property {number} year
 * @property {number} booksReadCount
 * @property {number} totalPages
 * @property {Record<string, { pages: number, minutes: number, sessions: number }>} heatmapData
 * @property {{ current: number, longest: number }} streak
 * @property {ReadingBook[]} currentlyReading
 * @property {{ id: string, type: string, target: number, current: number, year: number }[]} goals
 */

/**
 * Everything the signed-in home page needs (GET /api/home).
 * @typedef {object} HomeData
 * @property {HomeAnalytics} analytics
 * @property {{ id: string, title: string }[]} stars
 * @property {{ source: string, target: string, type: string, weight: number }[]} edges
 * @property {(Inscription & { book_title: string | null })[]} inscriptions
 * @property {ReadingBook[]} upNext books on the want-to-read shelf, newest first
 */

export {};
