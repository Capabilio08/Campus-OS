/** Logs how long a server step took ("[timing] name 123ms"), so slow pages can be traced in the Vercel logs. Never logs data. */
export async function timed<T>(name: string, work: Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await work;
  } finally {
    console.info(`[timing] ${name} ${Math.round(performance.now() - start)}ms`);
  }
}
