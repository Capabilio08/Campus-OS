import { withChallenges, type Track } from "../types";
import { challenges } from "./challenges";
import { extraChallenges } from "./challenges-extra";
import { tablesMedia } from "./m3-tables-media";
import { selectorsDeep } from "./m4-selectors";
import { typographyColour } from "./m5-typography-colour";
import { flexGridDeep } from "./m6-flex-grid";
import { positionResponsive } from "./m7-position-responsive";
import { motionModern } from "./m8-motion-modern";
import { seoA11y } from "./m9-seo-a11y";
import { webProject } from "./m10-web-project";
import { htmlBasics, htmlForms } from "./m1-html";
import { cssBasics, cssLayout } from "./m2-css";

export const htmlTrack: Track = {
  key: "html",
  title: "HTML & CSS",
  runnerLanguage: "html",
  tagline: "The foundation of every website: structure it with HTML, style it with CSS.",
  outcome: "Build accessible, responsive pages with semantic HTML, forms, Flexbox and Grid, ready for front-end work and for learning JavaScript.",
  references: [
    { title: "MDN: Learn web development", url: "https://developer.mozilla.org/en-US/docs/Learn_web_development" },
    { title: "MDN: HTML reference", url: "https://developer.mozilla.org/en-US/docs/Web/HTML" },
    { title: "MDN: CSS reference", url: "https://developer.mozilla.org/en-US/docs/Web/CSS" },
  ],
  modules: withChallenges([htmlBasics, htmlForms, tablesMedia, cssBasics, selectorsDeep, typographyColour, cssLayout, flexGridDeep, positionResponsive, motionModern, seoA11y, webProject], { ...challenges, ...extraChallenges }),
};
