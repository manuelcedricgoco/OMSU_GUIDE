import { Link } from 'react-router';
import { headingId, parseInline, parseMarkdown } from '../lib/markdown.js';
import { Notice } from './Bits.jsx';

function TextLink({ url, children }) {
  if (url.startsWith('/')) {
    return (
      <Link className="link" to={url}>
        {children}
      </Link>
    );
  }
  if (url.startsWith('#')) {
    return (
      <a className="link" href={url}>
        {children}
      </a>
    );
  }
  if (url.startsWith('https://')) {
    return (
      <a className="link" href={url} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  return children;
}

function Inline({ text, links }) {
  return parseInline(text).map((part, position) => {
    const key = `${position}`;
    if (part.type === 'bold') return <strong key={key}>{part.text}</strong>;
    if (part.type === 'code') return <code key={key}>{part.text}</code>;
    if (part.type === 'link' && links) {
      return (
        <TextLink key={key} url={part.url}>
          {part.text}
        </TextLink>
      );
    }
    return part.text;
  });
}

function Heading({ level, children, id }) {
  const Tag = `h${level}`;
  return <Tag id={id}>{children}</Tag>;
}

function Block({ block, links, headings }) {
  const inline = (text) => <Inline text={text} links={links} />;
  switch (block.type) {
    case 'heading':
      if (!headings) return <p className="font-bold">{inline(block.text)}</p>;
      return (
        <Heading level={block.level} id={headingId(block.text)}>
          {inline(block.text)}
        </Heading>
      );
    case 'list': {
      const List = block.ordered ? 'ol' : 'ul';
      return (
        <List>
          {block.items.map((item, position) => (
            <li key={`${position}`}>{inline(item)}</li>
          ))}
        </List>
      );
    }
    case 'note':
      return <Notice>{inline(block.text)}</Notice>;
    case 'table':
      return (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                {block.head.map((cell, position) => (
                  <th key={`${position}`} scope="col">
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, position) => (
                <tr key={`${position}`}>
                  {row.map((cell, column) => (
                    <td key={`${column}`}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return <p className="whitespace-pre-line">{inline(block.text)}</p>;
  }
}

/**
 * Shows a text written in simple Markdown. Text from AI is shown without its
 * links and headings: the pages it came from are listed under it instead.
 */
export function Markdown({ text, links = false, headings = false, className = '' }) {
  return (
    <div className={`prose ${className}`}>
      {parseMarkdown(text).map((block, position) => (
        <Block key={`${position}`} block={block} links={links} headings={headings} />
      ))}
    </div>
  );
}
