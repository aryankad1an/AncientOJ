# UX — Stateful toggle labels

## 1. Scope

Covers the copy contract for every on/off control that lives in the filter bar
(`ToggleChip` and the `BarButton`s used as toggles): the label must say what the
*next* click does, not name a static concept.

No PRD or HLD exists for this — it is a consistency fix to shipped UI, not a new
feature, so nothing upstream is invented here. Three controls are already correct
and are the reference, not the work.

**Not designed here:** any change to filtering, sorting, the tag popover, the
results sheet, or what the toggles actually toggle. Visual treatment of the
buttons is untouched.

## 2. Existing System Inventory

Opened, not guessed at:

- `frontend/app/globals.css` — tokens `--ink`, `--ink-70`, `--paper`, `--line-2`,
  `--accent`, `--accent-ink`, `--gut`, `--ease`. Bar controls are `.seg > button`:
  10.5px mono, uppercase, `letter-spacing: 0.07em`, `white-space: nowrap`,
  `padding: 5px 11px`, 160ms `var(--ease)` transitions on background/colour/border.
  The on state is a filled cell (`--ink` fill, `--paper` text); hover on an on
  cell goes to `--accent`.
- `frontend/components/ui/BarButton.tsx` — the single bar-control primitive.
  Carries `on`, `expanded`, `disabled`, `title`. Content is a free slot.
- `frontend/components/ui/FilterBar.tsx` — `ToggleChip` is a thin `BarButton`
  wrapper: `on` + `onChange` + a free content slot. Already accepts any label.
- `frontend/components/ui/CollapseButton.tsx` — the chevron equivalent. Already
  swaps its accessible name between "Collapse …" and "Expand …". This is the
  product's existing precedent for state-dependent naming.
- `frontend/components/ui/Comments.tsx` — reply/add-comment buttons already swap
  to "cancel" when open.

**Controls already following the pattern (the reference):**

| Surface | Off label | On label |
|---|---|---|
| Post list — tags | `view tags` | `hide tags` |
| Post list — composer | `write entry` | `close draft` |
| Problem view — editor | `solve` | `hide editor` |
| Workbench — reset | `template` | `discard changes?` |
| Workbench — run | `run samples` | `run input` (follows custom-input state) |

**Controls drifting (the work):**

| Surface | Current label | Problem |
|---|---|---|
| Problem table — difficulty column | `view difficulty` (always) | reads as an invitation while the column is already shown, and is on by default |
| Problem table — tags | `view tags` (always) | same control, same words as the post list's — but that one toggles and this one doesn't |
| Workbench — custom input | `custom input` (always) | names a thing rather than an action; gives no way back |

Closest existing screen: the post list bar. It is the model to match.

## 3. Screens & Surfaces

No new surface. Three existing bar controls change their label text only.

1. **Problemset table bar** (`/problemset`) — filter strip above the table.
   Primary action unchanged: narrow the list. The two toggles sit last in the
   strip, after the tag popover.
2. **Workbench bar** (problem page, editor pane) — the custom-input toggle sits
   after `template`, before the filename note.

Visual hierarchy is unchanged: the bar reads left-to-right as filters first,
view switches last, primary action pushed right in `bar__end`.

## 4. Layout

Unchanged. `.bar` is a wrapping flex row; the toggles are `.seg` cells in normal
flow.

```
[ Difficulty ▾ ] [ Org ▾ ] [ Author ▾ ] [ tags ▾ ]  [HIDE DIFFICULTY] [HIDE TAGS]        [reset]
```

Narrow viewport: the bar already wraps (`flex-wrap: wrap`, `gap: 8px 22px`) and
each button is `white-space: nowrap`, so a longer label pushes the control to the
next line rather than truncating. No change needed.

**Width note:** `view difficulty` → `hide difficulty` and `view tags` → `hide
tags` are the same character count, so those two do not move at all.
`custom input` → `hide custom input` grows by five characters and can nudge the
following filename note or wrap the bar. That is the same behaviour the existing
`solve` → `hide editor` toggle already has, so it is in-idiom and accepted rather
than padded to a fixed width — fixed widths would be a new pattern.

## 5. Component Reuse Map

| Element | Decision | Which component | Why |
|---|---|---|---|
| Difficulty column toggle | **Reuse as-is** | `ToggleChip` | content is already a free slot; only the string passed in changes |
| Tags toggle (problem table) | **Reuse as-is** | `ToggleChip` | same |
| Custom input toggle | **Reuse as-is** | `ToggleChip` | same |
| Toggle button shell | **Reuse as-is** | `BarButton` | on/off visual states already exist and are correct |
| Filter strip | **Reuse as-is** | `FilterBar` | untouched |

Zero new components, zero extensions, zero new variants. Every offending control
already sits on a primitive that accepts arbitrary label content — the drift is
in what the call sites pass, not in what the primitive can do.

## 6. Component Contracts

`ToggleChip` (and any `BarButton` used as a toggle) must render a label that
names **the action the next click performs**, not the state the control is in:

- Off → the label offers the thing (`view tags`, `solve`, `custom input`).
- On → the label offers the way back (`hide tags`, `hide editor`, `hide custom input`).

The visual on state (filled cell) carries "this is currently active"; the label
carries "here is what happens next". They are complements, and the label must not
duplicate the fill's job by restating the current state.

Where a control's off-state label is a noun that names what it reveals
(`custom input`), the on-state label is that noun prefixed with `hide` rather
than a re-worded off state — renaming the off state would change what the control
appears to promise, and this control also switches which input `run` uses, so
`view custom input` would under-describe it.

Nothing about the component's structure, sizing, or state visuals changes.

## 7. Design Tokens

Tokens used: `--ink`, `--paper`, `--ink-70`, `--line-2`, `--accent`,
`--accent-ink`, `--gut`, `--ease` — all via the existing `.seg > button` rules.

**New tokens: none.** This change touches strings only; it introduces no colour,
spacing, radius, or timing value.

## 8. States & Empty/Error Behavior

Per toggle, both reachable states — there are only two, and neither can fail,
load, or arrive partially, because the state is local and synchronous:

| Control | Off (label) | On (label) | Default |
|---|---|---|---|
| Problem table — difficulty | `view difficulty` | `hide difficulty` | on → renders `hide difficulty` on first paint |
| Problem table — tags | `view tags` | `hide tags` | on → renders `hide tags` on first paint |
| Workbench — custom input | `custom input` | `hide custom input` | off → renders `custom input` on first paint |

**Empty / loading / error / partial / busy: not applicable and genuinely
unreachable.** These are local view switches over data already in the client;
they issue no request, so there is nothing to load, fail, or half-arrive. The
problem table's own empty state ("No problems match those filters.") is unchanged
and unrelated to these controls.

**Overflow:** covered in §4 — labels never truncate, the bar wraps.

**Reset:** the problemset bar's `reset` returns both toggles to on, so their
labels return to `hide difficulty` / `hide tags`. No separate copy needed.

## 9. Interaction & Motion

Click (or Enter/Space) flips the state; the label swaps in the same frame as the
fill. The existing 160ms `var(--ease)` transition on background/colour/border
stays; the text itself is **not** animated — no crossfade, no width tween. A
label that fades or slides would read as a loading state on a control that is
instant, and nothing else in this product animates text content.

Nothing else on the page moves except the row/pane the toggle governs, which
already has its own transition.

## 10. Accessibility & Responsive

- **Contrast:** unchanged — same fill/text token pairs in both themes. The on
  state is `--paper` on `--ink`; off is `--ink-70` on `--paper`. Both already ship.
- **Keyboard:** unchanged — these are real `<button>`s in normal tab order with
  the product's existing focus treatment.
- **Announcement:** the accessible name is the visible label, so a screen reader
  announces the new offer after activation — the same behaviour `CollapseButton`
  already produces via its swapped `aria-label`.
- **`aria-pressed` is deliberately not added.** With an action-phrased label,
  "pressed, hide difficulty" announces two contradictory things. The label is the
  state signal. This matches every existing toggle in the bar, none of which set it.
- **Hit targets:** unchanged padding; nothing new is hover-only.
- **Reduced motion:** no new animation introduced, so nothing new to gate.
- **Narrow viewport:** §4 — the bar wraps, labels never truncate.

## 11. Consistency Audit

Drift **resolved** by this change (3):

1. Problem table's `view tags` behaved differently from the post list's
   identically-worded `view tags`. Now identical.
2. Problem table's difficulty toggle was the only view switch in the product with
   no way back stated. Now consistent with `hide editor` / `hide tags`.
3. Workbench's `custom input` named a noun where every sibling control names an
   action. Now consistent.

Drift **introduced: none.** No new component, no new token, no second way to do
anything, no new width or spacing rule.

One thing knowingly left alone: `ToggleChip` still takes a single free content
slot, so each call site supplies its own conditional label. That is the
product's existing idiom (the post list and problem view already do exactly
this) and matching it beats introducing a second way to label a chip. It does
mean the pattern is a convention rather than something the type system enforces
— see Open Questions.

## 12. Open Questions

1. **Should `ToggleChip` own the on/off label pair** (two content slots) instead
   of each call site passing a conditional? It would make the pattern
   unforgettable, but it changes a shared primitive's contract and requires
   touching the two call sites that are already correct. **Lead's call** — this
   spec deliberately does not decide a component's API. The behavioural
   requirement in §6 holds either way.
2. Workbench's custom-input toggle both reveals a pane and switches what `run`
   executes. `hide custom input` describes the visible half. If the dual meaning
   ever confuses anyone, the fix is splitting the control, not re-wording it —
   flagged, not designed.
