/** The slow queries of a PostgreSQL database, from pg_stat_statements, and what an index could do for them. */

/** A part of an execution plan, as EXPLAIN writes it. */
export interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  Schema?: string;
  Alias?: string;
  Filter?: string;
  'Plan Rows'?: number;
  'Workers Planned'?: number;
  Plans?: PlanNode[];
}

export interface WholeRead {
  schema: string;
  table: string;
  filter?: string;
  /** Rows the planner expects to be left. */
  left: number;
  /** Columns, or lower(column), that the filter compares with one value. */
  equal: string[];
}

/** Splits "(a) AND (b)" at its top level. An OR anywhere on it means that no part can be used alone. */
function conditions(filter: string): string[] {
  let text = filter.trim();
  const closes = (from: number) => {
    let depth = 0;
    let quoted = '';
    for (let i = from; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === quoted) quoted = ''; }
      else if (c === "'" || c === '"') quoted = c;
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) return i;
    }
    return -1;
  };
  while (text[0] === '(' && closes(0) === text.length - 1) text = text.slice(1, -1).trim();
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') { i = closes(i); if (i < 0) return []; }
    else if (text[i] === "'" || text[i] === '"') { i = text.indexOf(text[i], i + 1); if (i < 0) return []; }
    else if (/^ OR /.test(text.slice(i, i + 4))) return [];
    else if (/^ AND /.test(text.slice(i, i + 5))) { parts.push(text.slice(start, i)); start = i + 5; }
  }
  parts.push(text.slice(start));
  return parts.length > 1 ? parts.flatMap(conditions) : [text];
}

const NAME = String.raw`(?:[a-z_][a-z0-9_]*|"(?:[^"]|"")+")`;
const CAST = String.raw`(?:::[a-z ]+(?:\(\d+\))?)?`;
/** Only between kinds of text does an index on the column still help. */
const TEXT = String.raw`(?:::(?:text|bpchar|character(?: varying)?)(?:\(\d+\))?)?`;
/** "o.customer_id = $1", also behind a cast or inside lower(). The value may not be another column. */
const EQUAL = new RegExp(String.raw`^(lower\()?\(*(?:${NAME}\.)?(${NAME})\)*${TEXT}\)*${TEXT} = \(*(?:(?:lower|upper)\()?\(*(?:\$\d+|'(?:[^']|'')*'|-?\d+(?:\.\d+)?|(?:InitPlan|SubPlan) .*)\)*${CAST}\)*${CAST}$`);

export function equalColumns(filter: string): string[] {
  return conditions(filter).flatMap((part) => {
    const match = EQUAL.exec(part);
    return match ? [match[1] ? `lower(${match[2]})` : match[2]] : [];
  });
}

/** Every table the plan reads from start to end. */
export function wholeReads(node: PlanNode, share = 1): WholeRead[] {
  // Below this point several processes divide the rows, and the plan counts those of one
  const workers = node['Workers Planned'] ?? 0;
  const below = workers ? workers + Math.max(0, 1 - 0.3 * workers) : share;
  const own = node['Node Type'] === 'Seq Scan' && node['Relation Name']
    ? [{ schema: node.Schema ?? 'public', table: node['Relation Name'], filter: node.Filter, left: (node['Plan Rows'] ?? 0) * share, equal: node.Filter ? equalColumns(node.Filter) : [] }]
    : [];
  return [...own, ...(node.Plans ?? []).flatMap((child) => wholeReads(child, below))];
}
