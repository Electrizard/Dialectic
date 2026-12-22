import { Fragment, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { TopBar } from '@/components/ds/TopBar';
import { SiteFooter } from '@/components/ds/SiteFooter';
import { useAuthDialog } from '@/components/auth/AuthDialogProvider';
import { parseMarkdown, placeholdersIn, type Block, type Inline } from '@/lib/markdown';
import privacySource from '../../legal/privacy-policy.md?raw';
import termsSource from '../../legal/terms-of-service.md?raw';

const SOURCES = { terms: termsSource, privacy: privacySource } as const;

function inline(nodes: Inline[]): ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case 'text': return <Fragment key={i}>{n.v}</Fragment>;
      case 'br': return <br key={i} />;
      case 'strong': return <strong key={i}>{inline(n.c)}</strong>;
      case 'em': return <em key={i}>{inline(n.c)}</em>;
      case 'link':
        return n.href.startsWith('/')
          ? <Link key={i} className="linkish" to={n.href}>{inline(n.c)}</Link>
          : <a key={i} className="linkish" href={n.href} rel="noopener noreferrer" target={n.href.startsWith('https:') ? '_blank' : undefined}>{inline(n.c)}</a>;
    }
  });
}

function block(b: Block, i: number): ReactNode {
  switch (b.t) {
    case 'h': {
      const H = `h${b.level}` as 'h1' | 'h2' | 'h3' | 'h4';
      return <H key={i} id={b.id}>{inline(b.c)}</H>;
    }
    case 'p': return <p key={i}>{inline(b.c)}</p>;
    case 'ul': return <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>;
    case 'table':
      return (
        <div key={i} className="legal-table">
          <table>
            <thead><tr>{b.head.map((c, j) => <th key={j} scope="col">{inline(c)}</th>)}</tr></thead>
            <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
  }
}

/**
 * /terms and /privacy: the documents in legal/, rendered as written. While a
 * document still has placeholders ([LEGAL NAME] and the like) the page says it
 * is a draft, so an unfinished version is never presented as final.
 */
export default function Legal({ kind }: { kind: keyof typeof SOURCES }) {
  const openAuth = useAuthDialog();
  const source = SOURCES[kind];
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  const draft = useMemo(() => placeholdersIn(source).length > 0, [source]);
  return (
    <>
      <TopBar onSignIn={() => openAuth('signin')} />
      <main className="pg legal">
        {draft && (
          <p className="legal-draft" role="note">
            <b>Draft.</b> This document is still being finalized and isn’t in effect yet. Bracketed text marks details still to be filled in.
          </p>
        )}
        <article className="legal-doc">{blocks.map(block)}</article>
      </main>
      <SiteFooter />
    </>
  );
}
