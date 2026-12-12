# RivaJS (`@kingmakersas/riva`)

Lightweight, expression-oriented template engine that compiles templates into clean JavaScript functions returning a `string`. 

---

## Quick Start

```ts
import { Template } from '@kingmakersas/riva'

const view = Template.compile('<h1>Hello {$name |> trim |> toUpper}!</h1>', {
  mode: 'html' // 'html' (default, auto-escapes) or 'text'
})

const html = view.render({ name: '  Frank  ' })
// => "<h1>Hello FRANK!</h1>"
```

---

## Syntax Overview

Everything outside `{...}` tags is treated as plain text and copied as-is. Standard curly braces (like CSS `body { color: red }`) are ignored and stay untouched.

### Printing & Escaping

```riva
{$name}                     <!-- Auto-escaped in 'html' mode; shorthand for {=$name} -->
{$product.name}             <!-- Property access -->
{$Shop.Company}             <!-- Resolves longest matching key first, then walks properties -->
{=$name}                    <!-- Explicit expression print -->
{=$a + 1}                   <!-- Any expression -->
{="abc" |> toUpper}         <!-- Expression starting with a literal -->
{!$rawHtml}                 <!-- Raw output (no HTML escaping) -->
{!"abc" |> toUpper}         <!-- Raw expression print (any expression, no escaping) -->
```

* **`{$…}`** is shorthand for **`{=$…}`** (the rewrite adds `$` when needed).
* **`{=…}`** prints any expression as written (string literals, pipes, math, …) and escapes in `html` mode.
* **`{!…}`** is the raw counterpart: same expressions, no HTML escaping. Write `{!"abc"}` or `{!$html}` — **not** `{!="abc"}` / `{!=$html}` (`=` is only the escaped expression opener, not a flag after `!`).
* **`html` mode (default):** Escapes output automatically unless you use `{!...}` or pipe through `noEscape`.
* **`text` mode:** Never escapes anything.

### Variables (`let`)

```riva
{let $tax = 0.2}
{let $total = $price * (1 + $tax)}
```

Bindings behave like `const` — they are block-scoped, immutable, and don't produce any output on their own.

### Loops (`for`)

Iterates over both arrays and plain objects:

```riva
{for $product in $products}
  <div>{$product:index}. {$product:key} {$product.name}</div>
{/for}

<!-- With explicit key -->
{for $key, $product in $products}
  <div>{$key}: {$product.name}</div>
{/for}
```

**Loop metadata variables:**
* `$item:index` — 0-based iteration index
* `$item:key` — array index or object key
* `$item:isFirst` — true on the first iteration
* `$item:isLast` — true on the last iteration
* `$item:isOdd` — true when `$item:index` is odd
* `$item:isEven` — true when `$item:index` is even

**Numeric ranges (both ends inclusive):**

```riva
{for $i = 1 to 3}
  <div>{$i}.</div>
{/for}

{for $i = $start downto 1}
  <div>{$i}.</div>
{/for}
```
*(If a range runs the wrong way, e.g., `5 to 1`, it simply renders nothing.)*

### Conditions (`if`)

```riva
{if $item |> isArray}
  ...
{/if}
```

```riva
{if isArray($item)}
  ...
{elif $item <> nil}
  ...
{else}
  ...
{/if}
```
*(Note: `else if` works as an alias for `elif`.)*

### Matching (`match`)

Simple switch without fall-through. Comparison uses `==`. `{with _}` matches anything else. Without it, the result is an empty string.

```riva
{match $status}
  {with "active"}Online{/with}
  {with "banned"}Blocked{/with}
  {with _}Off{/with}
{/match}
```

### Subtemplates (`sub`)

A `sub` renders template text. `{if}`, `{for}`, and `{match}` inside it work as on the page. The result is inserted as-is, without a second escape.

```riva
{sub card($title, $price)}
  <h2>{$title}</h2>
  <p>{$price}</p>
{/sub}

{card($product.name, $product.price)}
```

### Functions (`func`)

A `func` returns a value. The body has no curly braces: `let`, then one expression. `if`, `match`, and `for` are expressions too.

```riva
{func total($price, $qty) -> $price * $qty}

{func label($price, $qty) ->
  let $x = $qty * $qty
  if $x > 10 then $price * $x else $price
}

{func name($status) ->
  match $status
  with "active" -> "Online"
  with "banned" -> "Blocked"
  with _ -> "Off"
}

{func sum($items) ->
  for $item in $items start 0 with $sum -> $sum + $item.price
}
```

`for $item in $items -> $item.name` returns an array. `start` / `with` folds one value. Call a func from `{let}`, `{if}`, or `{$total($price, $qty)}`. A pipe passes the left value as the last argument: `{$price |> total $qty}` is `total($qty, $price)`.

### Operators & Literals

* **Equality:** `==`, `<>` or `!=`
* **Relational:** `<`, `<=`, `>`, `>=`
* **Literals:** `true`, `false`, `nil` (alias `null`)

---

## Pipes & Filters

Pass values through filters using `|>`. The left-hand value is passed as the **last** argument, as in F#. That works for a built-in helper and for a `func`. Pipes work inside any expression (`print`, `let`, `if`, `for`).

```riva
{$name |> trim |> toUpper}
{$count |> sprintf "[%d items]"}
```

### Built-in Helpers

| Helper | Description |
| --- | --- |
| `escape` | HTML-escape the value |
| `noEscape` | Mark the value as raw so auto-escape is skipped |
| `trim` | Trim whitespace |
| `toUpper` | Uppercase. Optional locale comes first: `$name |> toUpper "sk"` |
| `toLower` | Lowercase. Optional locale comes first: `$name |> toLower "sk"` |
| `toSlug` | URL slug: lowercase, strip diacritics, turn other runs into `-` |
| `sprintf` | Format (`%s`, `%d`). The format is first: `$v |> sprintf "[%s]"` |
| `length` | Length of a string, array, or object keys |
| `isArray` | `Array.isArray` |
| `isObject` | Plain object check |
| `isNil` | True for `null` or `undefined` |

### Custom Helpers

Register your own functions during compilation:

```ts
const view = Template.compile('{$price |> money "EUR"}', {
  helpers: {
    money: (currency, value) => `${value.toFixed(2)} ${currency}`
  }
})
```

---


---


---

## Comments

Comments are stripped at parse time and never appear in the output. Block comments do **not** nest. `#` inside string literals is plain text, not a comment. Inside a `{…}` tag, a `#` line comment stops before the closing `}` so the tag can still end on the same line (`{=$a + 1 # note}`).

### Markup comments

Use these between template text and tags:

```riva
{#*} Hide this whole block from the template {*#}
<p>{$name}</p>
```

### Expression comments

The same comment syntax works in **any** expression (`{=…}`, `{$…}`, `{let}`, `{if}`, `{func}` bodies, pipes, …):

```riva
{=$price + 1 # one-line comment}

{=$price #* block comment *# + tax}

{func label($status) ->
  # one-line
  #*
    block comment
  *#
  match $status
  with "active" -> "Online"
  with _ -> "Off"
}
```

## Baked Static Vars

`@` marks a **static** (bake-time) var. `$` stays **runtime**. You can mix them in one expression. Filters and helpers always run when the expression is evaluated at `render` (unless the whole print was reduced to plain text).

```riva
{@Date}                          <!-- static var -->
{@Shop.Company}                  <!-- dotted static var -->
{@name |> toUpper}               <!-- bake the value; filter runs at render -->
{@abc |> sprintf $fmt}           <!-- @abc baked, $fmt runtime -->
{$abc |> sprintf @fmt}           <!-- reverse mix -->
```

`{@Date}` is shorthand for `{=@Date}`, same idea as `{$name}` → `{=$name}`.

### `Template.bakeStaticExprs`

Call this when you want static values frozen early (for example when creating a CMS article from a template). It returns a new template **source** string:

```ts
const baked = Template.bakeStaticExprs(
  'Signed {@Date}. Hello {@name |> toUpper} {$suffix}',
  { Date: '12. 4. 2026', name: 'ada' },
  { mode: 'text' },
)
// => 'Signed 12. 4. 2026. Hello {="ada" |> toUpper} {$suffix}'

Template.compile(baked, { mode: 'text' }).render({ suffix: '!' })
// => 'Signed 12. 4. 2026. Hello ADA !'
```

Rules:

* `@` paths are replaced with literals (`string` / `number` / `boolean` / `null`).
* Missing `@` vars throw.
* Pipes / helpers are **not** executed during bake; they stay in the source for `render`.
* A pure `{@Date}` print becomes plain text in the baked source (HTML-escaped in `html` mode).
* If you skip bake, `@` vars still resolve at `render` from the data you pass (same lookup as `$`).

## Editor highlighting (EasyMDE / CodeMirror 5)

The package ships a CodeMirror 5 mode and a small token theme for HTML + Riva tags (`.riva` / `.rhtml` style templates).

```ts
import CodeMirror from 'codemirror'
import 'codemirror/addon/mode/overlay.js'
import 'codemirror/mode/htmlmixed/htmlmixed.js'
import EasyMDE from 'easymde'
import { registerRivaMode } from '@kingmakersas/riva/codemirror'
import '@kingmakersas/riva/codemirror/riva.css'

registerRivaMode(CodeMirror)

const editor = new EasyMDE({
  element: document.getElementById('template'),
  spellChecker: false,
})
editor.codemirror.setOption('mode', 'riva')
```

### Checklist

1. Install peer pieces: EasyMDE + CodeMirror 5 `overlay` and `htmlmixed` (xml / javascript / css come with it).
2. Call `registerRivaMode(CodeMirror)` on the **same** CodeMirror instance EasyMDE uses.
3. After `new EasyMDE(...)`, set `editor.codemirror.setOption('mode', 'riva')` — EasyMDE defaults to `gfm`.
4. Import `@kingmakersas/riva/codemirror/riva.css` (or your own theme). Without CSS, tokens stay black even when the mode works.
5. In DevTools, `{$Date}` / `{if` should sit in spans with `cm-variable-2` / `cm-keyword` / `cm-bracket`. Missing classes → mode not active. Classes without color → missing CSS.

TextMate grammar for editors / future GitHub Linguist lives in `syntaxes/riva.tmLanguage.json`.

## Security

Templates are parsed into an AST and compiled strictly from the supported expression subset — template authors cannot inject or execute arbitrary JavaScript.