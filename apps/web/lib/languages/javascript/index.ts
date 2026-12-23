import { withChallenges, withCodeQuestions, type Track } from "../types";
import { extraChallenges } from "./challenges-extra";
import { codeQuestions } from "./code-questions";
import { typesDeep } from "./m3-types";
import { arraysDeep } from "./m4-arrays-deep";
import { objectsDeep } from "./m5-objects-deep";
import { collectionsText } from "./m6-collections-text";
import { iteratorsGenerators } from "./m7-iterators";
import { asyncDeep } from "./m8-async-deep";
import { nodeTooling } from "./m9-node-tooling";
import { algorithms } from "./m10-algorithms";
import { interviewJs } from "./m11-interview";
import { challenges } from "./challenges";
import { browserChallenge } from "./browser-challenge";
import { jsBasics, jsFunctions, jsData } from "./m1-basics";
import { jsModern, jsBrowser } from "./m2-async-browser";

export const javascriptTrack: Track = {
  key: "javascript",
  title: "JavaScript",
  runnerLanguage: "javascript",
  tagline: "The language of the web, and of most front-end and Node.js jobs.",
  outcome: "Write modern JavaScript with functions, arrays, objects, classes and async code, then use it in the browser to build interactive pages.",
  references: [
    { title: "MDN: JavaScript Guide", url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide" },
    { title: "javascript.info: The Modern JavaScript Tutorial", url: "https://javascript.info/" },
    { title: "MDN: JavaScript reference", url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference" },
  ],
  modules: withCodeQuestions(withChallenges([jsBasics, jsFunctions, jsData, typesDeep, jsModern, arraysDeep, objectsDeep, collectionsText, jsBrowser, iteratorsGenerators, asyncDeep, nodeTooling, algorithms, interviewJs], { ...challenges, ...extraChallenges, "js-browser": browserChallenge }), codeQuestions),
};
