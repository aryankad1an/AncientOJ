import type { Language } from "./content";
import { type highlight, subsequence } from "./editor";

type Index = ReturnType<typeof highlight>;
export type Choice = { label: string; kind: string; detail: string; insert: string };
const MAX = 12;

// Only offer receiver-specific operations after an access operator. A signature
// describes the call, while the insertion leaves room for the solver's arguments.
const members: Record<string, Record<string, string>> = {
  cpp20: {
    "*": "push_back(value) emplace_back(args) pop_back() size() empty() begin() end() rbegin() rend() front() back() clear() insert(value) erase(pos) find(key) count(key) resize(n) reserve(n) at(i) top() push(value) pop() first second substr(pos,len)",
    std: "vector string pair map set unordered_map queue stack deque priority_queue cout cin endl sort(first,last) min(a,b) max(a,b) lower_bound(first,last,value) upper_bound(first,last,value) accumulate(first,last,init) reverse(first,last) gcd(a,b) swap(a,b)",
    cin: "tie(stream) get() getline(buffer,n) ignore()",
    cout: "tie(stream) flush() precision(n)",
    ios: "sync_with_stdio(sync)",
    vector: "push_back(value) emplace_back(args) pop_back() size() empty() begin() end() rbegin() rend() front() back() clear() insert(pos,value) erase(pos) resize(n) reserve(n) at(i) assign(n,value) data() capacity()",
    string: "size() length() substr(pos,len) find(text) rfind(text) append(text) push_back(ch) pop_back() empty() clear() begin() end() front() back() c_str() replace(pos,len,text) erase(pos,len) at(i)",
    map: "find(key) count(key) contains(key) insert(pair) erase(key) size() empty() begin() end() clear() at(key) lower_bound(key) upper_bound(key)",
    stack: "top() push(value) pop() size() empty() emplace(args)",
    queue: "front() back() push(value) pop() size() empty() emplace(args)",
    priority_queue: "top() push(value) pop() size() empty() emplace(args)",
  },
  python3: {
    "*": "append(value) extend(iterable) pop() insert(i,value) remove(value) sort() reverse() index(value) count(value) split(sep) strip() join(iterable) items() keys() values() get(key) add(value) update(iterable) lower() upper()",
    sys: "stdin stdout stderr setrecursionlimit(limit) exit()",
    stdin: "buffer read() readline() readlines()",
    buffer: "read() readline()",
    stdout: "write(text) flush()",
    math: "gcd(a,b) lcm(a,b) ceil(x) floor(x) sqrt(x) isqrt(n) log(x) inf pi",
    heapq: "heappush(heap,item) heappop(heap) heapify(list)",
    bisect: "bisect_left(a,x) bisect_right(a,x) insort(a,x)",
    list: "append(value) extend(iterable) pop() insert(i,value) remove(value) sort() reverse() index(value) count(value) clear() copy()",
    dict: "get(key) items() keys() values() update(iterable) pop(key) setdefault(key,default) clear() copy()",
    set: "add(value) remove(value) discard(value) update(iterable) union(other) intersection(other) difference(other) pop() clear()",
  },
  java17: {
    "*": "length() size() isEmpty() add(value) get(i) set(i,value) put(key,value) contains(key) containsKey(key) remove(key) append(value) charAt(i) substring(start,end) toString() split(regex) readLine() nextInt() nextLong() nextToken()",
    System: "out in err arraycopy(src,i,dst,j,n) currentTimeMillis()",
    out: "println(value) print(value) printf(format,args) flush()",
    Arrays: "sort(array) fill(array,value) binarySearch(array,key) copyOf(array,length) asList(values)",
    Math: "min(a,b) max(a,b) abs(value) sqrt(value) pow(a,b) floor(value) ceil(value)",
    Integer: "parseInt(text) MAX_VALUE MIN_VALUE",
    Long: "parseLong(text) MAX_VALUE MIN_VALUE",
    Collections: "sort(list) reverse(list) binarySearch(list,key)",
    Scanner: "nextInt() nextLong() next() nextLine() nextDouble() hasNext() hasNextInt() hasNextLine() close()",
    BufferedReader: "readLine() read() ready() close()",
    StringTokenizer: "nextToken() hasMoreTokens() countTokens()",
    String: "length() charAt(i) substring(start,end) indexOf(text) split(regex) equals(other) compareTo(other) trim() contains(text) toCharArray() isEmpty()",
    StringBuilder: "append(value) length() toString() reverse() setLength(n) charAt(i) insert(i,value) delete(start,end)",
    ArrayList: "add(value) get(i) set(i,value) size() contains(value) remove(i) clear() isEmpty() sort(comparator) indexOf(value)",
    HashMap: "put(key,value) get(key) getOrDefault(key,defaultValue) containsKey(key) containsValue(value) keySet() entrySet() size() remove(key) clear() isEmpty()",
  },
  rust: {
    "*": "push(value) pop() len() is_empty() iter() iter_mut() into_iter() next() unwrap() expect(message) parse() collect() map(f) filter(f) enumerate() sum() sort() sort_unstable() split_whitespace() split_ascii_whitespace() trim() read_line(buffer) read_to_string(buffer) to_string() clone()",
    Vec: "new() with_capacity(n) from(value)",
    String: "new() from(value) with_capacity(n)",
    io: "stdin() stdout() BufWriter Read Write",
    std: "io cmp collections mem str",
    vec: "push(value) pop() len() is_empty() iter() iter_mut() into_iter() sort() sort_unstable() reverse() clear() get(i) last() insert(i,value) remove(i) extend(iterable) contains(value)",
    string: "split_whitespace() split_ascii_whitespace() trim() lines() chars() bytes() len() is_empty() push_str(text) push(ch) clear() parse()",
  },
};

// Inspect short declaration fragments only for the active receiver. The
// highlighter already excluded identifiers in comments and string literals.
function receiverType(src: string, index: Index, name: string, start: number, lang: string) {
  for (let i = index.names.length - 1; i >= 0; i--) {
    const sym = index.names[i];
    if (sym.word !== name || sym.at >= start) continue;
    if (lang === "cpp20" || lang === "java17") {
      const before = src.slice(Math.max(0, sym.at - 160), sym.at);
      const type = before.match(/\b(\w+)(?:<[^;\n{}]+>)?\s+[&*]*$/)?.[1];
      if (type && Object.hasOwn(members[lang], type)) return type;
    } else {
      const after = src.slice(sym.at + name.length, sym.at + name.length + 80);
      if (lang === "python3") {
        const init = after.match(/^[ \t]*=[ \t]*(\[|\{|list\(|dict\(|set\()/)?.[1];
        if (init) return init === "[" ? "list" : init === "{" ? "dict" : init.slice(0, -1);
      } else if (lang === "rust") {
        const init = after.match(/^\s*[:=]\s*(Vec\b|vec!|String\b)/)?.[1];
        if (init) return init === "String" ? "string" : "vec";
      }
    }
  }
}

const calls: Record<string, string> = {
  cpp20: "sort(first,last) reverse(first,last) lower_bound(first,last,value) upper_bound(first,last,value) min(a,b) max(a,b) swap(a,b) accumulate(first,last,init) make_pair(a,b)",
  python3: "print(values) input() len(obj) range(stop) map(fn,iterable) sorted(iterable) enumerate(iterable) abs(value) min(values) max(values) sum(iterable) zip(iterables) reversed(iterable)",
  rust: "println!() print!() vec!() format!()",
};

function operations(list: string, kind: string): Choice[] {
  return list.split(" ").map((signature) => {
    const paren = signature.indexOf("(");
    const label = paren < 0 ? signature : signature.slice(0, paren);
    return {
      label, kind, detail: paren < 0 ? kind : signature.slice(paren),
      insert: paren < 0 ? label : label + (signature.endsWith("()") && !label.endsWith("!") ? "()" : "($)"),
    };
  });
}

export function vocabulary(lang: Language) {
  const items: Choice[] = lang.snippets.map(s => ({
    label: s.trigger, detail: s.label, insert: s.body, kind: "snippet",
  }));
  if (calls[lang.id]) items.push(...operations(calls[lang.id], "function"));
  for (const [kind, names] of [["keyword", lang.keywords], ["type", lang.types], ["library", lang.builtins], ["library", lang.functions]] as const) {
    for (const label of names) items.push({ label, kind, detail: kind, insert: label });
  }
  return items;
}

/** Walk the highlight index instead of tokenizing and sorting the file again.
 * Keep just the best matches, preferring nearby symbols over distant names. */
export function completions(
  src: string, pos: number, explicit: boolean, lang: Language, index: Index, words: Choice[],
) {
  if (index.ignored.some(r => r.from < pos && pos <= r.to)) return null;
  let start = pos, end = pos;
  while (start && /\w/.test(src[start - 1])) start--;
  while (end < src.length && /\w/.test(src[end])) end++;
  const prefix = src.slice(start, pos);
  const lower = prefix.toLowerCase();
  const receiver = src.slice(Math.max(0, start - 100), start).match(/(\w+|[)\]])(\.|::|->)$/);
  if ((!explicit && !receiver && prefix.length < 2) || /^\d/.test(prefix)) return null;

  const best: { choice: Choice; score: number }[] = [];
  const offer = (choice: Choice, priority: number) => {
    const label = choice.label;
    const folded = label.toLowerCase();
    const match = label === prefix ? 0 : label.startsWith(prefix) ? 1 :
      folded.startsWith(lower) ? 2 : lower.length > 1 && subsequence(lower, label) ? 3 : 4;
    if (match === 4) return;
    const score = match * 10 + priority;
    if (best.length === MAX && score >= best[MAX - 1].score) return;
    const same = best.findIndex(b => b.choice.label === label);
    if (same >= 0) {
      if (best[same].score <= score) return;
      best.splice(same, 1);
    }
    const before = best.findIndex(b => b.score > score);
    best.splice(before < 0 ? best.length : before, 0, { choice, score });
    if (best.length > MAX) best.pop();
  };

  if (receiver) {
    const table = members[lang.id];
    const name = receiver[1];
    const type = receiver[2] !== "::" && receiverType(src, index, name, start - receiver[0].length, lang.id);
    const list = table?.[type || name] ?? table?.["*"];
    if (typeof list === "string") {
      for (const choice of operations(list, "member")) offer(choice, 0);
    }
  } else {
    for (const choice of words) offer(choice, choice.kind === "snippet" ? 2 : 3);
  }
  for (const symbol of index.names) {
    if (symbol.at === start || symbol.word.length < 2) continue;
    if (receiver) {
      const prev = src.slice(Math.max(0, symbol.at - receiver[0].length), symbol.at);
      if (prev !== receiver[0]) continue;
    }
    const label = symbol.word;
    const kind = symbol.call ? "function" : "local";
    offer({ label, kind, detail: symbol.call ? "(…)" : "in file", insert: symbol.call ? label + "($)" : label },
      1 + Math.min(0.99, Math.abs(symbol.at - pos) / 65536));
  }
  // A completed name should leave Enter free to start the next line.
  if (!best.length || (!explicit && best[0].choice.insert === prefix)) return null;
  return { start, end, pos, prefix, items: best.map(b => b.choice) };
}

export type Suggestions = NonNullable<ReturnType<typeof completions>>;
