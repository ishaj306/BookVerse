import PageHead from '@/components/PageHead';
import PublicShell from '@/components/PublicShell';
import { CONTACT_EMAIL, REPO_URL } from '@/lib/site';

export const metadata = {
  title: 'Privacy',
  description: 'What BookVerse stores about you, who handles it, and how to take it with you or delete it.',
};

const UPDATED = '6 October 2026';

export default function Privacy() {
  return (
    <PublicShell>
      <div className="page page-narrow">
        <PageHead eyebrow={`Updated ${UPDATED}`} title="Privacy" />

        <p style={{ fontSize: 18, lineHeight: 1.65 }}>
          BookVerse is a personal reading archive. Your shelves, notes and ratings are yours. This page says, in plain words, what is stored, who handles it, and how to take it with you or delete it.
        </p>

        <section className="stack block" style={{ gap: 12 }}>
          <h2 className="h-sec">What is stored</h2>
          <ul className="stack" style={{ gap: 8, lineHeight: 1.6, paddingLeft: 20, margin: 0 }}>
            <li><strong>Your account.</strong> You sign in with Google. BookVerse receives your name, email address and profile picture from Google, through Clerk.</li>
            <li><strong>Your reading.</strong> The books on your shelves, their status, your ratings, your progress, and the date and size of each reading session.</li>
            <li><strong>Your writing.</strong> Inscriptions (thoughts and quotes), their tags, the shelves you create, the threads you draw between books, your goals, and the display name and bio you choose to add.</li>
            <li><strong>Public book information.</strong> When you search, the title, author, cover and description of each result is saved so the next search is quick. That table is shared and holds no information about you.</li>
          </ul>
        </section>

        <section className="stack block" style={{ gap: 12 }}>
          <h2 className="h-sec">Who handles it</h2>
          <ul className="stack" style={{ gap: 8, lineHeight: 1.6, paddingLeft: 20, margin: 0 }}>
            <li><strong>Clerk</strong> runs sign-in and keeps your account details and sign-in sessions.</li>
            <li><strong>Supabase</strong> hosts the database that holds your reading and writing. Each row is locked to your account.</li>
            <li><strong>Vercel</strong> hosts the website. Like any host, it sees your IP address in its request logs. Vercel Speed Insights adds anonymous page-speed numbers (which page, how fast, a rough device and country). It sets no cookies and does not follow you between sites.</li>
            <li><strong>Google Books and Open Library</strong> answer book searches. They receive the words you searched for, sent from our server, not your name or email.</li>
          </ul>
          <p className="muted" style={{ lineHeight: 1.6 }}>Nothing is sold. There are no ads, and no advertising or analytics trackers. The only cookies are the ones Clerk needs to keep you signed in.</p>
        </section>

        <section className="stack block" style={{ gap: 12 }}>
          <h2 className="h-sec">Your choices</h2>
          <ul className="stack" style={{ gap: 8, lineHeight: 1.6, paddingLeft: 20, margin: 0 }}>
            <li><strong>Take it with you.</strong> On your profile, “Download my data” gives you everything above as one file.</li>
            <li><strong>Change it.</strong> Your name, bio, shelves, ratings and inscriptions can all be edited or removed at any time.</li>
            <li><strong>Delete it.</strong> On your profile, “Delete my account” removes your reading, your writing and your sign-in account. It cannot be undone, and nothing is kept back.</li>
          </ul>
        </section>

        <section className="stack block" style={{ gap: 12 }}>
          <h2 className="h-sec">How long it is kept</h2>
          <p style={{ lineHeight: 1.65 }}>For as long as your account exists. Deleting your account deletes the data with it. Backups kept by the hosting providers age out on their own schedule.</p>
        </section>

        <section className="stack block" style={{ gap: 12 }}>
          <h2 className="h-sec">Questions</h2>
          <p style={{ lineHeight: 1.65 }}>
            {CONTACT_EMAIL ? (
              <>Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</>
            ) : (
              <>BookVerse is a personal project. Open an issue at <a href={REPO_URL}>{REPO_URL.replace('https://', '')}</a> and it will be answered there.</>
            )}
          </p>
        </section>
      </div>
    </PublicShell>
  );
}
