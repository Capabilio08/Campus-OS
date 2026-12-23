// The blueprint for the SQL modules added after the first six. Every example is a script that builds its own small tables (SQLite engine, portable SQL) plus ONE final query.
// challengeBrief describes the module problem: a query (mode "query") or a script of changes checked by probe queries (mode "script"). See c-modules.ts for the shape.
import type { ModuleSpec } from "./c-modules";

export const SQL_MODULES: ModuleSpec[] = [
  { key: "sql-functions", file: "m4-functions", export: "functions", title: "Functions, CASE and NULL handling", summary: "Shape values with text, number and date functions, branch with CASE and handle missing data safely.",
    challengeBrief: "query: label every order as 'small' (under 500), 'medium' (500 to 1999) or 'large' (2000 or more) with CASE, and show the count of orders per label, most orders first (tables: orders(id, customer, amount, status, order_date)).",
    lessons: [
      { key: "text-functions", title: "Text functions", minutes: 12, brief: "LENGTH, UPPER, LOWER, SUBSTR, TRIM, REPLACE, || to join, INSTR, LIKE patterns, cleaning messy names." },
      { key: "number-date-functions", title: "Number and date functions", minutes: 12, brief: "ROUND, ABS, integer division and %, MIN/MAX of values, dates stored as ISO text 'YYYY-MM-DD', substr to take year or month, comparing dates as text, strftime for year and month." },
      { key: "case-expressions", title: "CASE: choosing a value per row", minutes: 12, brief: "searched CASE WHEN, simple CASE, CASE inside ORDER BY and inside aggregates (conditional counting and sums), ELSE and what happens without it." },
      { key: "null-handling", title: "NULL, COALESCE and NULLIF", minutes: 12, brief: "NULL is unknown, = NULL never works, IS NULL, NULL in arithmetic, COALESCE defaults, NULLIF to avoid divide by zero, COUNT(*) vs COUNT(col), NULLs in sorting and in NOT IN." },
    ] },
  { key: "sql-grouping-deep", file: "m5-grouping", export: "groupingDeep", title: "Grouping and aggregates in depth", summary: "Summarise data by several keys, filter groups, count distinct values and build cross-tab reports.",
    challengeBrief: "query: for every department with at least 2 employees, show the department, the number of employees, the highest salary and the average salary rounded to 0 decimals, ordered by average salary descending then department (employees(id, name, dept, salary, hire_year)).",
    lessons: [
      { key: "group-by-many", title: "GROUP BY on several columns", minutes: 12, brief: "grouping by two columns, every selected column is a group key or an aggregate, grouping by an expression such as the year, ordering grouped results." },
      { key: "having-vs-where", title: "WHERE versus HAVING", minutes: 12, brief: "WHERE filters rows before grouping, HAVING filters groups after, using aggregates only in HAVING, the order SQL runs clauses in, a rewrite that moves a condition to WHERE for speed." },
      { key: "distinct-counts", title: "DISTINCT and counting distinct values", minutes: 12, brief: "SELECT DISTINCT, COUNT(DISTINCT col), duplicates caused by joins, MIN and MAX on text, GROUP_CONCAT for a list per group." },
      { key: "pivot-conditional", title: "Pivot-style reports with conditional aggregates", minutes: 13, brief: "SUM(CASE WHEN ...) to turn rows into columns, percentage of total, counting yes/no flags per group, a monthly report with one column per status." },
    ] },
  { key: "sql-joins-deep", file: "m6-joins-deep", export: "joinsDeep", title: "Joins in depth", summary: "Join three or more tables, find rows that have no match and compare rows of the same table.",
    challengeBrief: "query: list every product that has never been ordered (products(id, name, price), order_items(order_id, product_id, qty)), showing the product name, ordered by name (anti-join with LEFT JOIN ... IS NULL or NOT EXISTS).",
    lessons: [
      { key: "inner-left-recap", title: "INNER and LEFT JOIN, done right", minutes: 12, brief: "which rows each join keeps, the ON vs WHERE trap with LEFT JOIN, join keys and aliases, why a join can multiply rows." },
      { key: "multi-table-joins", title: "Joining three or more tables", minutes: 13, brief: "customers-orders-items-products chain, one join at a time, aggregating after a join, double counting trap when joining two one-to-many tables." },
      { key: "anti-semi-joins", title: "Rows with no match: anti-joins and EXISTS", minutes: 13, brief: "LEFT JOIN ... WHERE right.id IS NULL, NOT EXISTS, EXISTS as a semi-join, NOT IN and the NULL trap, which to prefer." },
      { key: "self-cross-joins", title: "Self joins and CROSS JOIN", minutes: 13, brief: "employee and manager from one table, pairs of rows with a.id < b.id, CROSS JOIN for all combinations, a calendar or grid built with a cross join." },
    ] },
  { key: "sql-sets-ctes", file: "m7-sets-ctes", export: "setsCtes", title: "Set operations and CTEs", summary: "Combine query results and break long queries into named steps with WITH.",
    challengeBrief: "query: with a CTE, find the customers whose total paid order amount is above the average customer total, showing name and total, highest first (customers(id, name), orders(id, customer_id, amount, status)).",
    lessons: [
      { key: "union-intersect-except", title: "UNION, INTERSECT and EXCEPT", minutes: 12, brief: "stacking results with the same columns, UNION vs UNION ALL, INTERSECT for common rows, EXCEPT for rows only in the first, column count and type rules, ORDER BY at the end." },
      { key: "ctes", title: "WITH: common table expressions", minutes: 13, brief: "naming a step with WITH, several CTEs in one query, a CTE used twice, CTE vs subquery vs view, readability, a CTE is not stored." },
      { key: "recursive-ctes", title: "Recursive CTEs", minutes: 14, brief: "anchor plus recursive part, counting 1 to 10, walking an employee-manager tree to show depth, stopping condition, building a date series." },
      { key: "subquery-forms", title: "Subqueries in every position", minutes: 12, brief: "scalar subquery in SELECT, in WHERE with IN, correlated subquery, derived table in FROM, EXISTS, when a join is clearer." },
    ] },
  { key: "sql-windows-deep", file: "m8-windows-deep", export: "windowsDeep", title: "Window functions in depth", summary: "Rank rows, build running totals, compare with the previous row and pick the top rows per group.",
    challengeBrief: "query: show the top 2 highest paid employees in every department with their rank, using a window function (employees(id, name, dept, salary)); ties share a rank (use DENSE_RANK), order by department, rank, name.",
    lessons: [
      { key: "ranking-functions", title: "ROW_NUMBER, RANK and DENSE_RANK", minutes: 13, brief: "OVER (ORDER BY ...), PARTITION BY, the three ranking functions on ties, why a window result cannot be used in WHERE directly." },
      { key: "top-n-per-group", title: "Top N per group", minutes: 14, brief: "rank in a CTE or subquery and filter, the highest salary per department, second highest overall, why a plain GROUP BY cannot do it." },
      { key: "running-totals", title: "Running totals and moving averages", minutes: 14, brief: "SUM() OVER (ORDER BY ...), frames ROWS BETWEEN, running balance, 3-row moving average, difference between ROWS and the default RANGE on ties." },
      { key: "lag-lead", title: "LAG, LEAD and comparing rows", minutes: 13, brief: "previous and next row values, change since last month, first and last value per group (FIRST_VALUE), NTILE for quartiles, percent of total with SUM() OVER ()." },
    ] },
  { key: "sql-transactions-indexes", file: "m9-transactions-indexes", export: "transactionsIndexes", title: "Changing data safely, transactions and indexes", summary: "Insert, update and delete without damage, group changes in a transaction and speed up reads with indexes.",
    challengeBrief: "script: write statements that (1) add a column status TEXT DEFAULT 'active' to students, (2) set status to 'graduated' for students with year = 4 and (3) delete students with no email; probes check the remaining rows and statuses (students(id, name, year, email)).",
    lessons: [
      { key: "insert-update-delete", title: "INSERT, UPDATE and DELETE carefully", minutes: 12, brief: "multi-row INSERT, INSERT ... SELECT, UPDATE with WHERE and the missing-WHERE disaster, DELETE, checking with SELECT first, upsert idea (INSERT OR REPLACE / ON CONFLICT)." },
      { key: "transactions", title: "Transactions: all or nothing", minutes: 13, brief: "BEGIN, COMMIT, ROLLBACK, a bank transfer example, ACID in plain words, what happens on error, a rollback demo that ends with a SELECT proving nothing changed." },
      { key: "constraints", title: "Constraints that protect data", minutes: 13, brief: "PRIMARY KEY, NOT NULL, UNIQUE, CHECK, DEFAULT, FOREIGN KEY, what error a violation gives, why the database should enforce rules not only the app." },
      { key: "indexes", title: "Indexes and how queries get faster", minutes: 13, brief: "what an index is (book index), CREATE INDEX, EXPLAIN QUERY PLAN shows SEARCH vs SCAN, composite index column order, cost on writes, when not to index, UNIQUE index." },
    ] },
  { key: "sql-analytics", file: "m10-analytics", export: "analytics", title: "Analytics queries", summary: "Answer real business questions: cohorts, funnels, retention, duplicates and gaps.",
    challengeBrief: "query: for events(user_id, event, event_date) with event values 'visit', 'signup', 'purchase', show for each event the number of distinct users who did it, and the percentage of the visit users (rounded to 1 decimal) , ordered by the funnel order visit, signup, purchase.",
    lessons: [
      { key: "funnels", title: "Funnels and conversion rates", minutes: 13, brief: "count distinct users per step, conversion between steps with conditional counts, avoiding integer division (multiply by 100.0), a signup to purchase funnel." },
      { key: "dedupe-gaps", title: "Finding duplicates and gaps", minutes: 13, brief: "GROUP BY ... HAVING COUNT(*) > 1, keeping one row per key with ROW_NUMBER, deleting duplicates by rowid, missing ids in a sequence, consecutive-day streaks idea with date minus row number." },
      { key: "cohorts-retention", title: "Cohorts and retention", minutes: 14, brief: "first activity month per user in a CTE, join back to activity, count users per cohort and month offset, simple retention percent." },
      { key: "business-metrics", title: "Revenue, growth and top customers", minutes: 13, brief: "monthly revenue with strftime, month-over-month growth with LAG, average order value, top 3 customers by revenue, share of revenue by category, rounding." },
    ] },
  { key: "sql-interview", file: "m11-interview", export: "interviewSql", title: "SQL interview problems", summary: "Solve the questions asked again and again in placement and company SQL rounds.",
    challengeBrief: "query: find the second highest distinct salary overall from employees(id, name, dept, salary), printing one value named second_highest, or NULL when there is no second salary.",
    lessons: [
      { key: "nth-highest", title: "Nth highest salary and top per group", minutes: 14, brief: "second highest with a subquery, with DENSE_RANK and with LIMIT OFFSET, handling ties and fewer than N values (return NULL), highest per department with names." },
      { key: "duplicates-consecutive", title: "Duplicates, consecutive values and missing data", minutes: 14, brief: "duplicate emails, delete duplicates keeping the smallest id, three consecutive numbers with LAG or self join, customers who never ordered." },
      { key: "joins-aggregates-puzzles", title: "Join and aggregate puzzles", minutes: 14, brief: "employees earning more than their manager, departments with no employees, customers who bought every product, cumulative percent, employees with the same salary." },
      { key: "interview-method", title: "How to solve an SQL question on the spot", minutes: 12, brief: "read the tables, say the output columns first, decide grain (one row per what), build with a CTE step by step, check with a tiny example, common edge cases NULL ties empty groups, NOT IN vs NOT EXISTS." },
    ] },
];
