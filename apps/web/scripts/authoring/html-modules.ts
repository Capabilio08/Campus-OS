// The blueprint for the HTML & CSS modules added after the first four. Every example is a small complete page (checked for sound markup, CSS and script syntax).
// challengeBrief describes the module problem: the student writes or fixes a page and a list of requirements is checked against it. See c-modules.ts for the shape.
import type { ModuleSpec } from "./c-modules";

export const HTML_MODULES: ModuleSpec[] = [
  { key: "html-tables-media", file: "m3-tables-media", export: "tablesMedia", title: "Tables, images, audio and video", summary: "Build proper data tables and add responsive images, audio, video and embeds.",
    challengeBrief: "Complete a page for a college timetable: a table with a caption, a header row with scope on the th cells, a body with 3 rows, one cell spanning two columns (colspan), a figure with an img (alt, width and height) and a figcaption, and a video element with controls and a text fallback.",
    lessons: [
      { key: "table-structure", title: "Tables done properly", minutes: 12, brief: "table, caption, thead, tbody, tfoot, tr, th with scope, td, colspan and rowspan, when a table is right (data) and when it is wrong (layout), keeping tables readable." },
      { key: "images-responsive", title: "Images, figure and responsive images", minutes: 12, brief: "img with alt, width and height to avoid layout jump, figure and figcaption, picture with source and media, srcset and sizes in plain words, loading=lazy, image formats." },
      { key: "audio-video-embed", title: "Audio, video and embeds", minutes: 12, brief: "audio and video with controls, source elements and fallback text, poster, preload, autoplay and muted rules, track for captions, iframe with title and sandbox idea, when not to embed." },
      { key: "links-anchors-details", title: "Links, anchors and interactive elements", minutes: 12, brief: "relative and absolute URLs, target=_blank with rel=noopener, in-page links with id, mailto and tel, download, details and summary, dialog idea, descriptive link text." },
    ] },
  { key: "css-selectors-deep", file: "m4-selectors", export: "selectorsDeep", title: "Selectors, specificity and the cascade", summary: "Target exactly the elements you want and understand which rule wins.",
    challengeBrief: "Style a page of cards and a list using selectors only: descendant and child combinators, a class and an id, :hover, :first-child, :nth-child(even), an attribute selector, and ::before; one rule must win over another by specificity (not by !important).",
    lessons: [
      { key: "combinators-pseudo", title: "Combinators and pseudo-classes", minutes: 13, brief: "descendant, child >, adjacent +, general ~, :hover :focus :first-child :last-child :nth-child, :not(), attribute selectors [type=text], grouping with commas." },
      { key: "specificity-cascade", title: "Specificity and the cascade", minutes: 14, brief: "how specificity is counted (inline, id, class, element), source order, why a more specific rule wins, !important and why to avoid it, inheritance and which properties inherit, reading the DevTools Styles panel." },
      { key: "pseudo-elements-vars", title: "Pseudo-elements and CSS variables", minutes: 12, brief: "::before and ::after with content, ::first-line, ::selection, custom properties --brand on :root, var() with a fallback, changing a theme by changing one variable." },
      { key: "organising-css", title: "Organising CSS: naming and reset", minutes: 12, brief: "a small reset, box-sizing border-box, class naming such as BEM in plain words, avoiding deep selectors, one purpose per class, utility classes idea, comments and file order." },
    ] },
  { key: "css-typography-colour", file: "m5-typography-colour", export: "typographyColour", title: "Typography, colour and backgrounds", summary: "Make text readable and pages attractive with units, fonts, colour, gradients and shadows.",
    challengeBrief: "Style an article page: a rem-based font size with a system font stack, a line-height of at least 1.5, a max-width of about 65ch for the text, a heading colour from a CSS variable, a linear-gradient hero, a box-shadow and border-radius on a card.",
    lessons: [
      { key: "units-fonts", title: "Units and fonts", minutes: 12, brief: "px vs em vs rem vs % vs vw vs ch, setting a root size, font-family stacks with a generic fallback, font-weight, font-style, web fonts with @font-face idea, line-height without units, text-align and letter-spacing." },
      { key: "colour-contrast", title: "Colour, contrast and readability", minutes: 12, brief: "hex, rgb(), hsl(), alpha, named colours, contrast ratio 4.5:1 for body text in plain words, not using colour alone, dark text on light background, picking a small palette with variables." },
      { key: "backgrounds-gradients", title: "Backgrounds, gradients and images", minutes: 12, brief: "background-color, background-image, background-size cover, background-position, repeat, linear-gradient and radial-gradient, layering, object-fit for img." },
      { key: "borders-shadows", title: "Borders, shadows and rounded corners", minutes: 12, brief: "border shorthand, border-radius, circles with 50%, box-shadow with offsets blur and colour, text-shadow, outline vs border, focus outlines must stay visible, subtle effects." },
    ] },
  { key: "css-flex-grid-deep", file: "m6-flex-grid", export: "flexGridDeep", title: "Flexbox and Grid in practice", summary: "Build real layouts: navigation bars, card grids and page templates.",
    challengeBrief: "Lay out a page: a header with a flex navigation bar (space-between, align-items center, gap), a main area using CSS Grid with 3 columns (repeat) and a gap for cards, and a footer; the cards use flex column so the buttons align at the bottom.",
    lessons: [
      { key: "flex-navbar-cards", title: "Flexbox patterns: navbar and card rows", minutes: 14, brief: "display flex, flex-direction, justify-content, align-items, gap, flex-wrap, flex: 1 and flex-grow, margin-left auto trick, centring an item, a navbar and a row of cards." },
      { key: "grid-templates", title: "Grid: columns, rows and areas", minutes: 14, brief: "display grid, grid-template-columns with fr and repeat, gap, grid-column span, grid-template-areas for a page layout, auto rows, aligning items in cells." },
      { key: "auto-fit-responsive-grid", title: "Responsive grids without media queries", minutes: 13, brief: "repeat(auto-fit, minmax(220px, 1fr)), min() and clamp() for fluid sizing, aspect-ratio, when flex and when grid, flex vs grid for one dimension vs two." },
      { key: "layout-recipes", title: "Layout recipes: centring, sticky footer, sidebar", minutes: 13, brief: "centre a box both ways, a sticky footer with min-height 100vh and flex column, a sidebar plus content layout, a holy-grail layout with grid, common mistakes." },
    ] },
  { key: "css-position-responsive", file: "m7-position-responsive", export: "positionResponsive", title: "Positioning and responsive design", summary: "Place elements precisely and make a page work from phone to desktop.",
    challengeBrief: "Make a page responsive: a viewport meta tag, a mobile-first layout that becomes 2 columns at min-width 768px with a media query, images with max-width 100%, a sticky header (position sticky, top 0), and a badge positioned absolutely inside a relative card.",
    lessons: [
      { key: "position-z-index", title: "position, z-index and overflow", minutes: 13, brief: "static, relative, absolute, fixed, sticky, positioning a badge in a corner of a card, top/right/bottom/left, z-index and stacking, overflow hidden auto scroll, text-overflow ellipsis." },
      { key: "media-queries-mobile-first", title: "Media queries and mobile first", minutes: 13, brief: "the viewport meta tag, why mobile first, min-width breakpoints, stacking on small screens and columns on large, hiding and showing parts, testing with the DevTools device toolbar, prefers-reduced-motion and prefers-color-scheme as queries." },
      { key: "fluid-images-type", title: "Fluid images and fluid type", minutes: 12, brief: "max-width 100% and height auto, srcset recap, clamp() for font-size and padding, vw units with care, container max-width and margin auto, touch target size 44px." },
      { key: "responsive-checklist", title: "A responsive page checklist", minutes: 12, brief: "no horizontal scroll at 320px, readable line length, tappable buttons, navigation that collapses (with a details element or a simple pattern), test at 3 widths, common bugs such as fixed widths." },
    ] },
  { key: "css-motion-modern", file: "m8-motion-modern", export: "motionModern", title: "Transitions, animation and modern CSS", summary: "Add motion with care and use modern CSS features that remove old tricks.",
    challengeBrief: "Add polish to a page: a button with a transition on background-color and transform, a :hover and a visible :focus-visible style, a @keyframes fade-in animation on a card, a @media (prefers-reduced-motion: reduce) block that turns motion off, and a dark-mode variable set inside @media (prefers-color-scheme: dark).",
    lessons: [
      { key: "transitions-transforms", title: "Transitions and transforms", minutes: 13, brief: "transition property duration timing, hover effects, transform translate scale rotate, transform-origin, what is cheap to animate (transform, opacity), keeping effects short." },
      { key: "keyframes", title: "Keyframe animations", minutes: 13, brief: "@keyframes with from/to and percentages, animation shorthand, duration, iteration-count, animation-delay, fill-mode forwards, a loading spinner and a fade-in." },
      { key: "motion-accessibility", title: "Motion and accessibility", minutes: 12, brief: "prefers-reduced-motion, avoiding flashing, focus-visible styles, never remove outlines without a replacement, skip link idea, animation should not hide content, pause controls." },
      { key: "modern-css-features", title: "Modern CSS: variables, dark mode, :is and nesting", minutes: 13, brief: "custom properties for a theme, dark mode with prefers-color-scheme, color-scheme, :is() and :where(), CSS nesting with &, logical properties margin-inline, @supports idea." },
    ] },
  { key: "html-seo-a11y", file: "m9-seo-a11y", export: "seoA11y", title: "SEO, accessibility and quality", summary: "Make pages that search engines, screen readers and slow phones all handle well.",
    challengeBrief: "Fix an inaccessible page: a lang attribute, a title and meta description, one h1 and ordered headings, landmarks (header, nav, main, footer), a skip link, alt text on images, labels tied to inputs, a button element rather than a clickable div, and a visible :focus-visible style.",
    lessons: [
      { key: "meta-seo", title: "Metadata and SEO basics", minutes: 12, brief: "title, meta description, charset, viewport, canonical, Open Graph tags for sharing, robots, a good heading outline, semantic links, what search engines read, no keyword stuffing." },
      { key: "landmarks-headings", title: "Landmarks, headings and screen readers", minutes: 13, brief: "header nav main aside footer, one h1, no skipped heading levels, skip link, what a screen reader announces, a quick test with the keyboard and a screen reader, page title per page." },
      { key: "forms-aria", title: "Accessible forms and ARIA basics", minutes: 13, brief: "label for and id, fieldset and legend, error messages tied with aria-describedby, required, autocomplete, aria-label for icon buttons, first rule of ARIA (use a native element), role only when needed, aria-live idea." },
      { key: "performance-quality", title: "Performance and quality checks", minutes: 12, brief: "image size and lazy loading, fewer requests, minify idea, render-blocking CSS and scripts with defer, Lighthouse in DevTools, HTML validator, a checklist before publishing, Core Web Vitals in plain words." },
    ] },
  { key: "html-web-project", file: "m10-web-project", export: "webProject", title: "Build and publish a real web page", summary: "Plan, build, test and publish a complete multi-section page, the way a front-end developer works.",
    challengeBrief: "Build a one-page portfolio: header with nav links to sections (in-page anchors), a hero section with h1 and a call-to-action link, a projects section of 3 cards in a grid, a contact form with labelled inputs, a footer, a viewport meta tag and a responsive media query.",
    lessons: [
      { key: "plan-wireframe", title: "From idea to page: plan and wireframe", minutes: 12, brief: "decide the goal and sections, a text wireframe, content first, choosing a small palette and two fonts, the order to build in (structure, then layout, then style), file and folder names, a starter template." },
      { key: "build-sections", title: "Building sections: hero, cards, contact", minutes: 14, brief: "a hero with a call to action, a card component made of a class, a grid of cards, a simple contact form, consistent spacing with variables, reusing classes, testing as you go." },
      { key: "devtools-debugging", title: "Debugging with browser DevTools", minutes: 12, brief: "inspect an element, the box model view, toggling declarations, the device toolbar, finding why a style does not apply (specificity, typo, overridden), the Console for errors, the Network panel for missing files." },
      { key: "publish-git", title: "Publish it: Git and GitHub Pages", minutes: 12, brief: "what hosting means, a repository, git init add commit push in plain words, GitHub Pages or Netlify drop, relative paths that break online, a README, updating the site, sharing the link on a resume." },
    ] },
];
