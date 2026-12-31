# Design guide

The style is quiet brutalism. The structure stays visible, with a hairline grid,
mono metadata, gutter labels and square corners, and nothing shouts. There are
no oversized caps and no inverted rows. Only panels that float above the page
cast a shadow.

## Type and colour

Text is set in Archivo and metadata in Space Mono. The wordmark and entry titles
are in a serif, Playfair Display.

One accent marks state: `#d63400` on light, `#ff6a41` on dark. It also colours
the "OJ" in the wordmark. When you hover over a row, the row takes a faint tint
and its title takes the accent.

Light and dark swap ink and paper on `data-theme`, with a cross-fade. The toggle
is one icon, whose sun and moon rotate and scale past each other.

The mark is a binary tree inside a delta shape: the structure of an algorithm,
and also the "A" in AncientOJ. It is in `components/Logo.tsx` and
`app/icon.svg`.

## Page layout

The grid runs edge to edge, and `--gut` sets the space inside it. Full-width
section bands separate the blocks, and nothing on the home page appears twice.

Most pages have no header. The nav says where you are, so each opens straight on
its content. The three that list what members make (the problemset, the blog and
Labs) have a low one, `PageHead`, at the same height on each. It has the page's
name, what you can start from there, if anything, and a grid drawn behind them.

Each filter bar fits on one line. Tags are plain dim mono text.

## Motion

The drawings are procedural, in WebGL (`frontend/lib/backdrop/`).

A page head's grid is still until the pointer is on it, and behaves differently
on each page. On the problemset, ripples go from square to square. On the blog,
the grid is a sheet pushed up from below. In Labs, every line is a string that
can be plucked. `waves.ts` has the physics. The grid comes to rest by itself,
and then asks for no frames. Nothing points at a touch screen, so there a stroke
crosses the grid by itself every couple of seconds, each time another way.

A section that isn't built yet has slabs that rise and sink, clear of the words.
They wait while they are out of sight.

For a reader who asked for less motion, every drawing is one still picture. When
the window changes size, the drawings fade and are drawn anew once it has
settled.

## UI primitives

Pages are built from the primitives in `frontend/components/ui/`, which its
`index.ts` exports. No page has its own version of a row, a filter, a button or
an expand. If nothing there fits, add a primitive.

These are the ones you will use most:

- Layout: `PageHead`, `Backdrop`, `SectionBar`/`Block`, `PageBar`/`SubBar`, `TabBar`, `SplitPane`, `Disclosure`, `Popover`, `Veil`, `Busy`
- Lists: `Feed`/`FeedRow`/`FeedRowExpandable`/`FeedRowPanel`, `Pagination`, `DefList`, `Tags`, `CollapseButton`, `AddRow`
- Filtering and choosing: `FilterBar`/`Field` (with `BarButton`, `Segmented`, `SelectField`, `SearchField`), `Menu`, `Choices`
- Forms: `FormRow`/`FormGrid` with `TextField`, `TextArea`, `NumberField`, `PasswordField`, `EditableText`, and `MemberPicker` for crediting members
- Writing: `MarkdownEditor`, `Composer`, `CodeEditor`, `RichText`, `Math`, `Art`
- People: `Avatar`, `ProfileCard`, `UserLink`, `Votes`, `Comments`, `PostBody`
- Feedback: `Going`, `Loading`, `FeedFailed`, `ErrorBox`, `toast`, `Offline`, `TextButton`, `ConfirmButton`
- Icons: `Glyph`, the grid and ink every one of them is drawn in

Three of them are used everywhere, so that heights and timings match:

- `Disclosure` is every animated expand.
- `BarButton` is every control in a filter bar.
- `Segmented` is every switch between views or options, inside a `FilterBar` or
  a `Field`.
