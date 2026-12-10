'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import Bookcase from '@/components/Bookcase';
import { Empty, Failed, Skeleton } from '@/components/States';
import PageHead from '@/components/PageHead';
import TagLink from '@/components/TagLink';
import { useApi } from '@/lib/client-api';
import { useDocumentTitle } from '@/lib/hooks';

/** One tag's thread: the books that carry it, what you wrote about it, and the tags it keeps company with. */
export default function TagThread() {
  const params = useParams();
  const raw = Array.isArray(params.tag) ? params.tag[0] : params.tag;
  let tag = raw;
  try {
    tag = decodeURIComponent(raw);
  } catch {
    // keep the raw segment
  }

  const thread = useApi(`/api/tag/${encodeURIComponent(tag)}`);
  const data = thread.data;
  useDocumentTitle(`#${tag}`);

  if (thread.loading) {
    return <div className="page"><Skeleton w={120} h={12} /><Skeleton w="min(420px, 70%)" h={64} r={10} /><Skeleton h={180} r={12} /></div>;
  }
  if (!data) {
    return <div className="page"><Failed title="This thread did not load" message={thread.error} onRetry={thread.reload} /></div>;
  }

  const books = data.books.map((row) => row.book);

  return (
    <div className="page">
      <Link href="/journal" className="link-back">← The Journal</Link>
      <PageHead eyebrow="A thread" title={<><span className="accent">#</span>{data.tag}</>}>
        <Link className="btn btn-soft btn-sm" href={`/journal?tag=${encodeURIComponent(data.tag)}`}>Open in the journal</Link>
      </PageHead>

      {books.length === 0 && data.inscriptions.length === 0 ? (
        <Empty title="Nothing carries this tag" text="Tag a book, or an inscription, and the thread appears here." href="/library" action="Open the library" />
      ) : (
        <>
          <section className="stack" style={{ gap: 18 }}>
            <h2 className="h-sec">{books.length} {books.length === 1 ? 'book' : 'books'}</h2>
            <Bookcase books={books} hrefFor={(b) => `/book/${b.id}`} />
          </section>

          {data.related.length > 0 && (
            <section className="stack" style={{ gap: 14 }}>
              <h2 className="h-sec">Often with</h2>
              <div className="pillrow">{data.related.map((r) => <TagLink key={r.tag} tag={r.tag} count={r.count} />)}</div>
            </section>
          )}

          {data.inscriptions.length > 0 && (
            <section className="stack" style={{ gap: 6 }}>
              <h2 className="h-sec" style={{ marginBottom: 12 }}>What you wrote</h2>
              <div>
                {data.inscriptions.map((e) => (
                  <article key={e.id} className="entry">
                    <div className="stack" style={{ gap: 4 }}>
                      <Link href={`/book/${e.book_id}`} style={{ fontWeight: 600 }}>{e.book?.title || 'A book'}</Link>
                      <span className="muted" style={{ fontSize: 13 }}>{new Date(e.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    </div>
                    <div className="stack" style={{ gap: 10 }}>
                      {e.quote && <p className="quote">{e.quote}</p>}
                      {e.content && <p style={{ lineHeight: 1.65, maxWidth: '62ch', whiteSpace: 'pre-line' }}>{e.content}</p>}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
