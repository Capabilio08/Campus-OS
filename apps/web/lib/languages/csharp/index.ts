import { withChallenges, withCodeQuestions, type Track } from "../types";
import { challenges } from "./challenges";
import { extraChallenges } from "./challenges-extra";
import { codeQuestions } from "./code-questions";
import { controlMethods } from "./m3-control-methods";
import { stringsText } from "./m4-strings-text";
import { collectionsDeep } from "./m5-collections";
import { oopDesign } from "./m6-oop-design";
import { linqDeep } from "./m7-linq";
import { asyncTasks } from "./m8-async-tasks";
import { errorsIo } from "./m9-errors-io";
import { algorithms } from "./m10-algorithms";
import { designTesting } from "./m11-design-testing";
import { interviewCs } from "./m12-interview";
import { csBasics, csData } from "./m1-basics-data";
import { csOop, csModern } from "./m2-oop-modern";

export const csharpTrack: Track = {
  key: "csharp",
  title: "C#",
  runnerLanguage: "csharp",
  tagline: "Microsoft's language for .NET: enterprise software, APIs, cloud and Unity.",
  outcome: "Write clean C# with types, collections, LINQ, classes, async code and records, ready for .NET and ASP.NET Core roles.",
  references: [
    { title: "Microsoft Learn: C# documentation", url: "https://learn.microsoft.com/en-us/dotnet/csharp/" },
    { title: "Microsoft Learn: A tour of C#", url: "https://learn.microsoft.com/en-us/dotnet/csharp/tour-of-csharp/" },
    { title: ".NET documentation", url: "https://learn.microsoft.com/en-us/dotnet/" },
  ],
  modules: withCodeQuestions(withChallenges([csBasics, csData, controlMethods, stringsText, csOop, collectionsDeep, oopDesign, linqDeep, csModern, asyncTasks, errorsIo, algorithms, designTesting, interviewCs], { ...challenges, ...extraChallenges }), codeQuestions),
};
