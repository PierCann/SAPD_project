// Evidenziazione minima per gli snippet TypeScript del catalogo.
const TOKENS = new RegExp([
  /(?<comment>\/\/.*|\/\*[\s\S]*?\*\/)/,
  /(?<string>'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)/,
  /(?<keyword>\b(?:abstract|as|async|await|break|case|class|const|constructor|else|export|extends|false|for|function|get|if|implements|import|interface|let|new|null|of|private|protected|public|readonly|return|set|static|super|switch|this|throw|true|type|undefined|while)\b)/,
  /(?<type>\b(?:string|number|boolean|void|unknown|any)\b|\b[A-Z]\w*)/,
  /(?<number>\b\d+(?:\.\d+)?\b)/,
].map(part => part.source).join('|'), 'g');

export function CodeViewer({ code }: { code: string }) {
  const parts: { text: string; kind?: string }[] = [];
  let end = 0;
  for (const match of code.matchAll(TOKENS)) {
    if (match.index > end) parts.push({ text: code.slice(end, match.index) });
    const kind = Object.entries(match.groups ?? {}).find(([, value]) => value !== undefined)?.[0];
    parts.push({ text: match[0], kind });
    end = match.index + match[0].length;
  }
  parts.push({ text: code.slice(end) });

  return (
    <pre className="code" tabIndex={0} aria-label="Codice della domanda">
      <code>{parts.map(({ text, kind }, i) => kind ? <span key={i} className={`code__${kind}`}>{text}</span> : text)}</code>
    </pre>
  );
}
