/**
 * The one stylesheet. System fonts, so it needs nothing from elsewhere, and only
 * greys: links in the text are underlined, not colored, so it looks like no one's brand.
 */
export const STYLE = `:root {
  color-scheme: light dark;
  --text: light-dark(#171717, #ededed);
  --soft: light-dark(#5c5c5c, #a3a3a3);
  --line: light-dark(#e0e0e0, #2e2e2e);
  --tint: light-dark(#f5f5f5, #1a1a1a);
  --page: light-dark(#ffffff, #0d0d0d);
}
* { box-sizing: border-box; }
html { scroll-padding-top: 1rem; }
body { margin: 0; background: var(--page); color: var(--text); font: 1rem/1.6 system-ui, sans-serif; }
a { color: inherit; text-decoration-color: var(--soft); text-underline-offset: .2em; }
a:hover { text-decoration-color: currentColor; text-decoration-thickness: 2px; }
header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .25rem 1.5rem; padding: 1rem max(1.25rem, 50% - 43.75rem); border-bottom: 1px solid var(--line); }
header a { text-decoration: none; }
header > a { font-weight: 600; }
header nav { display: flex; flex-wrap: wrap; gap: .25rem 1.25rem; }
body > div { max-width: 90rem; margin: 0 auto; padding: 1rem 1.25rem 4rem; }
main { min-width: 0; max-width: 46rem; overflow-wrap: anywhere; }
h1 { font-size: 1.9rem; line-height: 1.25; margin: 1rem 0; }
h2 { font-size: 1.35rem; line-height: 1.3; margin: 3rem 0 .75rem; padding-top: 1.5rem; border-top: 1px solid var(--line); }
h2 > a { color: inherit; text-decoration: none; }
h2 > a::after { content: ' #'; color: var(--soft); opacity: 0; }
h2 > a:hover::after, h2 > a:focus-visible::after { opacity: 1; }
h3 { font-size: 1rem; margin: 1.5rem 0 .5rem; }
p { margin: .5rem 0; white-space: pre-line; }
code { font: .875em/1.5 ui-monospace, Menlo, Consolas, monospace; background: var(--tint); padding: .1em .35em; border-radius: 4px; }
figure { margin: .75rem 0; border: 1px solid var(--line); border-radius: 6px; background: var(--tint); }
figcaption { display: flex; align-items: center; justify-content: space-between; min-height: 2.5rem; padding: .25rem .375rem .25rem 1rem; border-bottom: 1px solid var(--line); color: var(--soft); font-size: .875rem; }
pre { margin: 0; padding: .875rem 1rem; overflow-x: auto; }
pre code { background: none; padding: 0; overflow-wrap: normal; }
.copy { min-width: 4.25rem; padding: .5rem .7rem; border: 1px solid var(--line); border-radius: 5px; background: var(--page); color: var(--text); font: 500 .8125rem/1 system-ui, sans-serif; cursor: pointer; }
.copy:hover { border-color: var(--soft); }
summary { cursor: pointer; }
.unseen { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
@media (pointer: coarse) { .copy { min-height: 2.75rem; } }
main ul { list-style: none; margin: .5rem 0; padding: 0; }
main li { padding: .4rem 0; }
main li > code:first-child { font-weight: 600; }
main li p { margin: .15rem 0 0; color: var(--soft); }
main li ul { margin: .35rem 0 0 .25rem; padding-left: 1rem; border-left: 2px solid var(--line); }
div > nav { margin-top: 3rem; padding-top: 1rem; border-top: 1px solid var(--line); }
nav ul { list-style: none; margin: 0; padding: 0; }
nav li a { display: block; padding: .45rem 0; text-decoration: none; }
nav ul ul { padding-left: 1rem; font-size: .9em; }
nav a { color: var(--soft); }
nav a:is(:hover, [aria-current]) { color: var(--text); }
nav [aria-current] { font-weight: 600; }
@media (min-width: 60rem) {
  header a[href="#/pages"] { display: none; }
  body > div { display: grid; grid-template-columns: 13rem minmax(0, 1fr); gap: 3rem; }
  div > nav { order: -1; margin: 0; border: 0; }
  nav li a { padding: .2rem 0; }
}
@media (min-width: 72rem) {
  main:has(.sides) { max-width: none; }
  main > :is(p, ul, figure) { max-width: 46rem; }
  .sides { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2.5rem; align-items: start; }
  .sides > :first-child { order: 1; position: sticky; top: 1rem; }
  .sides pre { max-height: 24rem; overflow-y: auto; }
}
`
