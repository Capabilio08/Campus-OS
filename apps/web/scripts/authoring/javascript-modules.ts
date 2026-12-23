// The blueprint for the JavaScript modules added after the first five. Programs: Node.js 20, CommonJS, one file, console.log only, standard (core) modules only, deterministic.
// See c-modules.ts for the shape.
import type { ModuleSpec } from "./c-modules";

export const JAVASCRIPT_MODULES: ModuleSpec[] = [
  { key: "js-types-deep", file: "m3-types", export: "typesDeep", title: "Types, equality and numbers", summary: "How JavaScript compares and converts values, and why some results surprise people.",
    challengeBrief: "Read a list of numbers on one line and print their sum with the decimal fixed to 2 places, then the count of values that are not valid numbers (skip those in the sum).",
    lessons: [
      { key: "equality-coercion", title: "== versus ===", minutes: 12, brief: "strict vs loose equality, type coercion in plain words, why [] == false, NaN !== NaN, Object.is, a rule: always use ===." },
      { key: "truthy-falsy", title: "Truthy, falsy, ?? and ?.", minutes: 12, brief: "the six falsy values, || vs ??, optional chaining ?. on missing properties, default values the safe way." },
      { key: "numbers-bigint", title: "Numbers, precision and BigInt", minutes: 12, brief: "every number is a double, 0.1+0.2, Number.EPSILON, parseInt vs Number, toFixed returns text, Number.MAX_SAFE_INTEGER and BigInt." },
      { key: "typeof-type-checks", title: "Checking types", minutes: 12, brief: "typeof and its null quirk, Array.isArray, instanceof, Number.isNaN vs isNaN, simple input validation helpers." },
    ] },
  { key: "js-array-methods-deep", file: "m4-arrays-deep", export: "arraysDeep", title: "Arrays in practice", summary: "Chain map, filter and reduce, sort correctly and copy arrays without surprises.",
    challengeBrief: "Read n then n lines of 'name marks'. Print the names of students with marks above the class average, sorted by marks descending then name, one per line.",
    lessons: [
      { key: "map-filter-reduce", title: "map, filter, reduce chains", minutes: 14, brief: "pure transforms, chaining, reduce with and without an initial value, building an object with reduce, not mutating the input." },
      { key: "find-some-every", title: "find, some, every, includes", minutes: 12, brief: "find vs filter, findIndex, some, every, includes with NaN, indexOf, choosing the right one." },
      { key: "sorting-arrays", title: "Sorting the right way", minutes: 12, brief: "default sort is text order ([10,9,1]), comparator (a,b)=>a-b, sorting objects by two keys, sort mutates, toSorted idea, stable sort." },
      { key: "copy-spread-flat", title: "Copying, spread, flat and splice", minutes: 12, brief: "slice vs splice, spread to copy, shallow copy trap with nested arrays, flat, flatMap, Array.from, fill traps with objects." },
    ] },
  { key: "js-objects-deep", file: "m5-objects-deep", export: "objectsDeep", title: "Objects, this and prototypes", summary: "Understand this, prototypes and copying so objects stop behaving strangely.",
    challengeBrief: "Read n lines of 'key value' and print the keys with their total value, sorted by key, as 'key total' lines (use an object or Map).",
    lessons: [
      { key: "this-rules", title: "How this gets its value", minutes: 14, brief: "this in a method, in a plain function, in an arrow function, losing this when passing a method, call, apply, bind." },
      { key: "prototypes", title: "Prototypes and inheritance", minutes: 14, brief: "the prototype chain, Object.create, class as sugar over prototypes, extends and super, hasOwnProperty, instanceof." },
      { key: "object-tools", title: "Object.keys, entries and friends", minutes: 12, brief: "Object.keys/values/entries, fromEntries, Object.assign, spread merge, freeze, property order rules, delete, in vs hasOwn." },
      { key: "copy-clone", title: "Shallow and deep copies", minutes: 12, brief: "spread copies one level, shared nested references, structuredClone, JSON clone limits (undefined, Date, functions), when to copy." },
    ] },
  { key: "js-collections-text", file: "m6-collections-text", export: "collectionsText", title: "Map, Set and text tools", summary: "Use Map and Set, and search and format text with string methods and regular expressions.",
    challengeBrief: "Read a line of text and print each distinct word (lower-case, letters only) with its count, sorted by count descending then word, one per line as 'word count'.",
    lessons: [
      { key: "map-set", title: "Map and Set", minutes: 14, brief: "Map vs plain object, set/get/has/delete, insertion order, any value as key, Set for unique values, converting between arrays and Sets." },
      { key: "string-methods-js", title: "String methods you use daily", minutes: 12, brief: "slice, substring, split/join, includes, startsWith, padStart, replaceAll, trim, localeCompare, strings are immutable." },
      { key: "regex-js", title: "Regular expressions", minutes: 14, brief: "literal /ab+/g, test, match, matchAll, replace with a callback, groups and named groups, flags g i m, greedy vs lazy." },
      { key: "dates-formatting", title: "Dates and number formatting", minutes: 12, brief: "Date from fixed values and UTC methods only, month starts at 0, toISOString, toLocaleString with fixed locale and timeZone UTC, Intl.NumberFormat en-IN." },
    ] },
  { key: "js-iterators-generators", file: "m7-iterators", export: "iteratorsGenerators", title: "Iterators, generators and modules", summary: "Loop over anything, pause functions with generators and organise code into modules.",
    challengeBrief: "Read n and print the first n Fibonacci numbers on one line separated by spaces (n up to 50), using the idea of a generator.",
    lessons: [
      { key: "iterables", title: "Iterables and for...of", minutes: 12, brief: "for...of vs for...in, what makes something iterable, Symbol.iterator, spread and destructuring use iterators, entries() on arrays." },
      { key: "generators", title: "Generator functions", minutes: 14, brief: "function*, yield, next() and done, lazy infinite sequences with take, yield*, passing a value back into next." },
      { key: "closures-patterns", title: "Closures in real code", minutes: 12, brief: "counter factory, private state, memoize, once, debounce idea without timers, the var-in-loop trap vs let." },
      { key: "modules-js", title: "Modules: import and export", minutes: 12, brief: "why modules exist, export and import, default vs named exports, CommonJS require and module.exports, module scope, circular import warning (concept shown with module.exports object)." },
    ] },
  { key: "js-async-deep", file: "m8-async-deep", export: "asyncDeep", title: "Async JavaScript in depth", summary: "Know exactly when async code runs, run tasks together and handle their failures.",
    challengeBrief: "Read n tasks as 'name delay' and print the names in the order they would finish if all started together (shortest delay first, ties by input order), one per line.",
    lessons: [
      { key: "event-loop", title: "The event loop and run order", minutes: 14, brief: "call stack, task queue, microtask queue, setTimeout 0 vs Promise.then vs sync code, predicting the print order, why timers are not exact." },
      { key: "promise-combinators", title: "Promise.all, allSettled, race, any", minutes: 14, brief: "run in parallel, what each combinator returns on success and failure, with short setTimeout delays so the output is deterministic." },
      { key: "async-await-errors", title: "async/await and error handling", minutes: 14, brief: "try/catch with await, forgetting await, sequential vs parallel awaits, unhandled rejections, finally, returning vs throwing." },
      { key: "async-patterns", title: "Async patterns: retry, timeout, queue", minutes: 14, brief: "wrap setTimeout in a promise (sleep), retry with a counter, timeout with Promise.race, run tasks one by one, limit concurrency idea." },
    ] },
  { key: "js-node-tooling", file: "m9-node-tooling", export: "nodeTooling", title: "Node.js, testing and tooling", summary: "Run JavaScript outside the browser, read input, test your code and understand packages.",
    challengeBrief: "Read n and then n integers (one line) and print the minimum, maximum and average (2 decimals) on one line separated by spaces.",
    lessons: [
      { key: "node-basics", title: "Running code with Node.js", minutes: 12, brief: "node file.js, the global object vs window, process.argv, process.env idea, reading standard input with fs.readFileSync(0), console.log vs console.error." },
      { key: "assert-testing", title: "Testing with assert", minutes: 12, brief: "the node:assert module, strictEqual, deepStrictEqual, throws, writing a tiny test function, what a test proves, testing edge cases." },
      { key: "npm-packages", title: "npm, package.json and versions", minutes: 12, brief: "what a package is, package.json fields, dependencies vs devDependencies, semver ^ ~, node_modules, lock file, scripts. Examples show JSON parsing of a sample package.json string." },
      { key: "json-files-streams", title: "JSON, files and parsing input", minutes: 12, brief: "JSON.parse and JSON.stringify with indent and a replacer, handling bad JSON with try/catch, path.join, fs ideas with an in-memory string instead of real files." },
    ] },
  { key: "js-algorithms", file: "m10-algorithms", export: "algorithms", title: "Algorithms and data structures", summary: "Write the sorts, searches and structures that interviews ask for.",
    challengeBrief: "Read n and a sorted list of n integers then q queries; for each query print the index of the first occurrence or -1, using binary search.",
    lessons: [
      { key: "complexity-js", title: "Counting work: Big-O", minutes: 12, brief: "O(1), O(n), O(n^2), O(log n), why includes in a loop is O(n^2), using a Set or Map to make it O(n), measuring with counters not time." },
      { key: "search-sort-js", title: "Binary search and merge sort", minutes: 15, brief: "binary search with lo/hi/mid, first occurrence, recursion for merge sort, merge two sorted arrays, comparing with built-in sort." },
      { key: "stack-queue-js", title: "Stacks, queues and linked lists", minutes: 15, brief: "array as stack, queue with array shift cost, a Node class and linked list, reverse a list, balanced brackets with a stack." },
      { key: "recursion-memo", title: "Recursion, memoization and dynamic programming", minutes: 15, brief: "base case, fibonacci naive vs memoized, a Map cache, climbing stairs, coin change bottom-up table, call stack depth limit." },
    ] },
  { key: "js-interview", file: "m11-interview", export: "interviewJs", title: "Interview problems in JavaScript", summary: "Solve the patterns that appear again and again in coding rounds.",
    challengeBrief: "Read a string and print the length of the longest substring without repeating characters.",
    lessons: [
      { key: "hash-two-pointers", title: "Hash maps and two pointers", minutes: 14, brief: "two-sum with a Map, anagram check, two pointers on a sorted array, remove duplicates in place, why each beats nested loops." },
      { key: "sliding-window", title: "Sliding window and prefix sums", minutes: 14, brief: "maximum sum of k items, longest substring without repeats, prefix sum array, range sum in O(1) after O(n) prep." },
      { key: "utility-functions", title: "Write it yourself: flatten, debounce idea, curry", minutes: 14, brief: "deep flatten, curry, compose, memoize, once, group by with reduce, chunk and unique helpers, each with a small deterministic demo." },
      { key: "output-questions", title: "Predict the output questions", minutes: 14, brief: "typical interview traps: var in loops with setTimeout, hoisting, this in callbacks, [] + {}, 0.1+0.2, closures, async order; each shown and explained." },
    ] },
];
