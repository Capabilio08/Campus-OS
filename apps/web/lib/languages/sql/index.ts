import { withChallenges, type Track } from "../types";
import { challenges } from "./challenges";
import { extraChallenges } from "./challenges-extra";
import { functions } from "./m4-functions";
import { groupingDeep } from "./m5-grouping";
import { joinsDeep } from "./m6-joins-deep";
import { setsCtes } from "./m7-sets-ctes";
import { windowsDeep } from "./m8-windows-deep";
import { transactionsIndexes } from "./m9-transactions-indexes";
import { analytics } from "./m10-analytics";
import { interviewSql } from "./m11-interview";
import { queries } from "./m1-queries";
import { joins, subqueries } from "./m2-joins-subqueries";
import { windows, changing, design } from "./m3-windows-design";

export const sqlTrack: Track = {
  key: "sql",
  title: "SQL",
  runnerLanguage: "sql",
  tagline: "The language every data, backend and analytics role is tested on.",
  outcome: "Query, join, summarise and change data with confidence, use window functions and CTEs, and design tables that stay correct, ready for placement SQL rounds and real projects.",
  references: [
    { title: "PostgreSQL documentation: SQL language", url: "https://www.postgresql.org/docs/current/sql.html" },
    { title: "SQLite SQL reference", url: "https://www.sqlite.org/lang.html" },
    { title: "MySQL reference manual", url: "https://dev.mysql.com/doc/refman/8.0/en/" },
  ],
  modules: withChallenges([queries, functions, groupingDeep, joins, joinsDeep, subqueries, setsCtes, windows, windowsDeep, changing, transactionsIndexes, design, analytics, interviewSql], { ...challenges, ...extraChallenges }),
};
