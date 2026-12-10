import Link from 'next/link';

/** A tag as a link to its thread (/tag/gothic): every book and inscription that carries it. */
export default function TagLink({ tag, count, className = 'tag', title }) {
  return (
    <Link className={className} href={`/tag/${encodeURIComponent(tag)}`} title={title}>
      {tag}
      {count != null && <span className="num" style={{ opacity: 0.7 }}>{count}</span>}
    </Link>
  );
}
